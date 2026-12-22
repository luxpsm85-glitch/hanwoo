// index.html의 실제 기록 필터, 청구·수금 규칙과 매출 집계를 함께 시험한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const lines = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').split(/\r?\n/);

function grab(name) {
  const start = lines.findIndex((line) => line.startsWith(`const ${name} =`));
  assert.ok(start >= 0, `index.html에서 ${name} 선언을 찾지 못함`);
  if (/;\s*(\/\/.*)?$/.test(lines[start])) return lines[start];
  const end = lines.findIndex((line, i) => i > start && /^\}\)?;\s*$/.test(line));
  assert.ok(end > start, `${name} 선언의 끝을 찾지 못함`);
  return lines.slice(start, end + 1).join('\n');
}

const source = [
  'allRecs', 'records', 'respFee', 'respStartOf', 'isNewR', 'billable', 'remainingDue', 'due', 'paysOf',
  'revenueEntry', 'revenuePayDay', 'revenueStats',
].map(grab).join('\n');

const record = (data = {}) => ({ farmId: 'a', farm: 'A', date: '2026-12-03', price: 50000, ...data });
function calculate(records, date = '2026-12-10', settings = {}) {
  const store = { ...settings, records };
  const ctx = { FARMS: [], localStorage: { getItem: () => null }, LS: { get: (key, fallback) => store[key] ?? fallback }, date };
  const html = lines.join('\n');
  const groupSrc = html.slice(html.indexOf('const farmIdOk ='), html.indexOf('// ---------- 데이터 ----------'));
  const stats = vm.runInNewContext(groupSrc + '\n' + source + '\nrevenueStats(records().map(revenueEntry), date);', ctx);
  return JSON.parse(JSON.stringify(stats));
}

test('일반·농가 정액·신구 책임수정의 건수와 할인 전 청구액, 청구 건 평균을 계산한다', () => {
  const records = [
    record({ price: '60000', semenBy: 'tech', discount: '5000', received: 10000 }),
    record({ price: 40000, semenBy: 'farm', discount: 10000 }),
    record({ price: 0 }),
    record({ price: 100000, resp: true, preg: 'N', semenBy: 'farm' }),
    record({ price: 100000, resp: true, preg: 'Y' }),
    record({ price: 120000, resp: true, farm: 'B', farmId: 'b', preg: null }),
    record({ price: 0, resp: true, farm: 'B', farmId: 'b', preg: 'Y' }),
  ];
  const before = structuredClone(records);
  const stats = calculate(records, '2026-12-10', { respFees: { B: 120000 }, respStart: { B: '2026-12-01' } });
  const [month] = stats.months;
  assert.deepEqual(month.types, {
    regular: { amount: 60000, count: 2 },
    farm: { amount: 40000, count: 1 },
    responsible: { amount: 220000, count: 4 },
  });
  assert.equal(month.amount, 320000);
  assert.equal(month.count, 7);
  assert.equal(month.discount, 15000);
  assert.equal(month.averagePrice, 80000);
  assert.equal(stats.dailyCount, 0.7);
  assert.deepEqual(records, before);
});

test('수정한 달과 무관하게 현금·입금의 로컬 수금일로만 받은 돈을 집계한다', () => {
  const priorTZ = process.env.TZ;
  process.env.TZ = 'Asia/Seoul';
  try {
    const stats = calculate([
      record({ date: '2024-01-01', paidAt: '2026-11-30T15:00:00.000Z', received: 20000, paid: true }),
      record({ pays: [
        { at: Date.parse('2026-11-30T14:59:59.999Z'), kind: 'cash', amt: 9000 },
        { at: Date.parse('2026-11-30T15:00:00.000Z'), kind: 'cash', amt: 12000, via: 'bank' },
        { at: '2026-12-01T02:00:00.000Z', kind: 'discount', amt: 11000 },
        { at: '2026-12-04', kind: 'cash', amt: 5000 },
        { at: '2026-12-10T15:00:00.000Z', kind: 'cash', amt: 8000 },
        { at: 'invalid', kind: 'cash', amt: 4000 },
      ] }),
      record({ date: '2026-11-30', pays: [{ kind: 'cash', amt: 3000 }] }),
      record({ pays: [{ kind: 'cash', amt: 7000 }], paidAt: '2026-11-20' }),
      record({ received: 1000 }),
    ]);
    // 받은 날을 아는 돈만 (20000 + 12000 + 5000). 날짜 없는/잘못된 수금은 수정일로 넘겨짚지 않고 '받은 날 모름'으로 따로 (검수 v41 1·2번)
    assert.equal(stats.received, 37000);
    assert.equal(stats.receivedUnknown, 4000 + 7000 + 1000); // 이번 달 수정 기록의 날짜 모름 수금만, 11/30 기록의 3000은 제외
  } finally {
    if (priorTZ === undefined) delete process.env.TZ;
    else process.env.TZ = priorTZ;
  }
});

test('지운 기록은 매출·할인·수금·미수 어느 합계에도 들어가지 않는다', () => {
  const stats = calculate([
    record(),
    record({ farmId: 'b', farm: 'B', deleted: true, price: 90000, discount: 5000, received: 10000 }),
  ]);
  assert.equal(stats.months[0].amount, 50000);
  assert.equal(stats.months[0].count, 1);
  assert.equal(stats.months[0].farms.length, 1);
  assert.equal(stats.yearDiscount, 0);
  assert.equal(stats.received, 0);
  assert.equal(stats.unpaidTotal, 50000);
  assert.equal(stats.unpaidFarmCount, 1);
});

test('지난달 같은 날짜까지 비교하고 올해 누계와 월말 예상치를 계산한다', () => {
  const stats = calculate([
    record({ price: 60000, discount: 4000 }),
    record({ date: '2026-12-10', price: 10001 }),
    record({ date: '2026-12-11', price: 75000, discount: 5000 }),
    record({ date: '2026-11-10', price: 50000 }),
    record({ date: '2026-11-11', price: 100000, discount: 2000 }),
    record({ date: '2026-01-20', price: 20000, discount: 1000 }),
    record({ date: '2025-12-20', price: 30000 }),
  ]);
  assert.equal(stats.months[0].amount, 70001);
  assert.equal(stats.months[1].amount, 150000);
  assert.equal(stats.previousAmount, 50000);
  assert.ok(Math.abs(stats.changePercent - 40.002) < 1e-9);
  assert.equal(stats.yearAmount, 240001);
  assert.equal(stats.yearDiscount, 7000);
  assert.equal(stats.forecast, 217003);
});

test('월초에는 예상치를 비워 두고, 지난달 청구액이 0이면 증감률을 비워 둔다', () => {
  const stats = calculate([record({ date: '2027-01-01', price: 30000 })], '2027-01-01');
  assert.equal(stats.forecast, null);
  assert.equal(stats.previousAmount, 0);
  assert.equal(stats.changePercent, null);
  assert.equal(stats.dailyCount, 1);
});

test('윤년 2월의 예상치와 직전 2월이 더 짧은 3월의 증감률을 계산한다', () => {
  assert.equal(calculate([record({ date: '2028-02-05', price: 10000 })], '2028-02-05').forecast, 58000);
  const stats = calculate([
    record({ date: '2028-03-31', price: 10000 }),
    record({ date: '2028-02-29', price: 20000 }),
  ], '2028-03-31');
  assert.equal(stats.previousAmount, 20000);
  assert.equal(stats.changePercent, -50);
});

test('연도를 건너는 최근 12달과 빈 달을 표시하고 미수는 그보다 이전 기록도 센다', () => {
  const stats = calculate([
    record({ date: '2026-03-01', price: 100000 }),
    record({ date: '2025-04-01', price: 30000 }),
    record({ date: '2025-03-31', price: 20000, farmId: 'b' }),
  ], '2026-03-01');
  assert.deepEqual(stats.months.map((m) => m.key), [
    '2026-03', '2026-02', '2026-01', '2025-12', '2025-11', '2025-10',
    '2025-09', '2025-08', '2025-07', '2025-06', '2025-05', '2025-04',
  ]);
  assert.equal(stats.months[1].amount, 0);
  assert.equal(stats.months.at(-1).amount, 30000);
  assert.equal(stats.yearAmount, 100000);
  assert.equal(stats.unpaidTotal, 150000);
  assert.equal(stats.unpaidFarmCount, 2);
});

test('같은 이름의 농가를 ID로 구분해 매출순으로 정렬하고 선택 달 미수와 상위 5곳 비중을 보여 준다', () => {
  const stats = calculate([
    ...[10000, 60000, 30000, 50000, 20000, 40000].map((price, i) => record({ farmId: String(i), price })),
    record({ farmId: '1', price: 5000, discount: 1000, received: 4000, paid: true }),
    record({ farmId: '1', date: '2026-11-03', price: 15000 }),
  ]);
  const [current, previous] = stats.months;
  assert.deepEqual(current.farms.map((f) => f.id), ['1', '3', '5', '2', '4', '0']);
  assert.deepEqual(current.farms[0], { id: '1', name: 'A', amount: 65000, count: 2, unpaid: 60000 });
  assert.equal(previous.farms[0].unpaid, 15000);
  assert.equal(current.topFivePercent, 205000 / 215000 * 100);
  assert.equal(stats.unpaidFarmCount, 6);
});
