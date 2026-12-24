import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const names = ['useLists', 'gradeBadgeHtml', 'gradeReason', 'rateBadgeHtml', 'cowLastInsemText',
  'groupCowRecords', 'calvingOf', 'estimateAppFarmRates', 'farmAppEstimatedRates'];
const declarations = ['esc', 'RATE_GOOD', 'dayGap', 'shiftDay', 'compareCowRecords', 'crossesCalving', 'validDay', 'validExt'].map((name) => {
  const start = html.indexOf(`const ${name} = `);
  assert.ok(start >= 0, name);
  const end = html.indexOf(name === 'validDay' ? '\n};\n' : ';\n', start);
  assert.ok(end > start, name);
  return html.slice(start, end + (name === 'validDay' ? 3 : 1));
});
const functions = names.map((name) => {
  const start = html.indexOf(`function ${name}(`);
  const end = html.indexOf('\n}\n', start);
  assert.ok(start >= 0 && end > start, name);
  return html.slice(start, end + 2);
});
function makeApp({ records = [], extPreg = {}, calvings = {}, day = '2026-12-21' } = {}) {
  return vm.runInNewContext(
    ['let FARMS, SEMEN, cowHistoryCache, farmCowInseminationsCache, farmCowRoundsCache;', html.slice(html.indexOf('const farmIdOk ='), html.indexOf('// ---------- 데이터 ----------')), html.slice(html.indexOf('function invalidateCowHistory('), html.indexOf('const saveAll =')), html.slice(html.indexOf('const cowTag = '), html.indexOf('function refreshBatchCows(')), ...declarations, ...functions, `({ ${names.join(', ')} })`].join('\n'),
    {
      OWN_TECH_NAME: '수정사갑', localStorage: { getItem: () => null }, LS: { get: (k, fallback) => ({ calvings })[k] ?? fallback },
      records: () => records.filter((r) => !r.deleted), extPregMap: () => extPreg, today: () => day,
      $: () => ({}),
    },
  );
}
const { useLists, gradeBadgeHtml, gradeReason, rateBadgeHtml, cowLastInsemText } = makeApp();

for (const [g, label] of Object.entries({
  green: '🟢 안정', yellow: '🟡 주의', red: '🔴 위험', black: '⚫ 이탈', sub: '🔵 서브',
})) {
  test(`관리등급 ${g}는 신호와 글자를 함께 표시한다`, () => {
    assert.ok(gradeBadgeHtml({ grade: { g } }).includes(label));
  });
}

test('gray는 우리와 다른 수정 건수를 표시한다', () => {
  assert.equal(gradeBadgeHtml({ grade: { g: 'gray', our: 3, oth: 0 } }),
    '<span class="farm-grade">우리 3·다른 0</span> ');
});

test('농가 등급 이유는 0건을 보존하고 본사·타사·대타 형식으로 표시한다', () => {
  assert.equal(gradeReason({ grade: { our: 26, oth: 3, othMonths: 3, sub: 2, ourPct: 89.7, asOf: '2026-12-21' } }),
    '12개월 본사26회 타사3회 대타2회 본사89.7%');
  assert.equal(gradeReason({ grade: { our: 0, oth: 0, ourPct: null } }), '12개월 본사0회 타사0회');
  assert.equal(gradeReason({ grade: { ourPct: 90, asOf: '<기준>' } }), '본사90.0%');
});

test('추정수태율의 70% 이상과 55% 미만에만 표시한다', () => {
  const badge = (rate) => rateBadgeHtml({ grade: { rate } });
  assert.match(badge(70), /good">👍수태 좋음 70%/);
  assert.match(badge(54.9), /low">⚠수태 낮음 54\.9%/);
  for (const rate of [69.9, 55, 65, null, undefined]) assert.equal(badge(rate), '');
  assert.match(badge(0), /low">⚠수태 낮음 0%/);
});

test('선택 필드가 없으면 추가 표시가 비어 있다', () => {
  const farm = { name: '갑농장' };
  assert.equal(gradeBadgeHtml(farm), '');
  assert.equal(gradeReason(farm), '');
  assert.equal(rateBadgeHtml(farm), '');
  assert.equal(cowLastInsemText(farm, {}), '');
});

test('최근 수정사 이름을 이스케이프하고 다른 수정사를 표시한다', () => {
  const farm = { techs: ['수정사갑', '수정사을 <&"\'>'] };
  const ld = '2026-11-03';
  assert.equal(cowLastInsemText(farm, { ld, lt: 0 }), `최근 수정 ${ld} · 수정사 수정사갑`);
  assert.equal(cowLastInsemText(farm, { ld, lt: 1 }),
    `최근 수정 ${ld} · 수정사 수정사을 &lt;&amp;&quot;&#39;&gt; <small>다른 수정사</small>`);
});

test('수정사 목록이나 유효한 인덱스가 없으면 최근 수정일만 표시한다', () => {
  const ld = '2026-11-03';
  const farm = { techs: ['수정사갑'] };
  for (const lt of [undefined, null, -1, 1, '0']) {
    assert.equal(cowLastInsemText(farm, { ld, lt }), `최근 수정 ${ld}`);
  }
  assert.equal(cowLastInsemText({}, { ld, lt: 0 }), `최근 수정 ${ld}`);
});

test('시트 압축 배열의 최근 수정일과 수정사 인덱스를 복원해 표시한다', () => {
  const farm = { id: '가상농가', techs: ['수정사갑', '미등록'], cows: [
    ['000000000001', '2026-11-02', 'KPN1|KPN2', '2026-11-03', 0],
    ['000000000002', '2026-11-04', '', '2026-11-05', 1],
    ['000000000003', '', ''],
    ['000000000004', '', '', '2026-11-06'],
  ] };
  useLists([farm], []);
  const [own, unregistered, legacy, dateOnly] = farm.cows;
  assert.equal(own.mid + own.nine, '000000000001');
  assert.equal(own.last, '2026-11-02');
  assert.deepEqual([...own.a], ['KPN1', 'KPN2']);
  assert.equal(cowLastInsemText(farm, own), '최근 수정 2026-11-03 · 수정사 수정사갑');
  assert.equal(cowLastInsemText(farm, unregistered), '최근 수정 2026-11-05 · 수정사 미등록(농협 경로)');
  assert.equal(legacy.last, '');
  assert.equal(legacy.a, undefined);
  assert.equal(cowLastInsemText(farm, legacy), '');
  assert.equal(cowLastInsemText(farm, dateOnly), '최근 수정 2026-11-06');
});

const estimateFarm = { id: '가상농가', grade: { rate: 40, rateN: 12 } };
const tag = (n) => String(n).padStart(12, '0');
const ownService = (n, date = '2026-10-02', farmId = estimateFarm.id) => ({ tag: tag(n), date, farmId });
const externalService = (n, svc) => ({ tag: tag(n), svc, farmId: estimateFarm.id, result: 'N', at: '2026-12-21T12:00:00Z' });

test('앱 판정 대상 10건이면 같은 소의 80일 이내 재수정을 반영한 앱 값이 우선한다', () => {
  const records = Array.from({ length: 10 }, (_, i) => ownService(i));
  records[5].date = '2026-10-01';
  records[9].date = '2024-12-21'; // 24개월 경계 포함
  records.push(ownService(0, '2026-12-21', '다른 가상농가')); // 같은 소의 80일째 재수정
  records.push(ownService(4, '2026-12-22')); // 조회일 이후
  const extPreg = {
    x: externalService(1, '2026-10-20'),
    y: externalService(2, '2026-11-01'),
    z: externalService(3, '2026-10-20'), // 분만 이후 다른 산차
    w: externalService(5, '2026-12-21'), // 81일째 재수정
    malformed: null,
  };
  const app = makeApp({ records, extPreg, calvings: { [tag(3)]: '2026-10-19' } });
  assert.match(app.rateBadgeHtml(estimateFarm), /good">👍수태 좋음 70%/);
});

test('앱 판정 대상이 9건이면 한우AI 값을 쓰고 한우AI 표본도 부족하면 숨긴다', () => {
  const records = Array.from({ length: 9 }, (_, i) => ownService(i));
  records.push(ownService(9, '2024-12-20'), ownService(10, '2026-10-03'));
  records.push({ ...ownService(11), deleted: true });
  records.push(ownService(12, '2026-01-01', '다른 가상농가'));
  const app = makeApp({ records, extPreg: { x: externalService(13, '2026-10-02') } });
  assert.match(app.rateBadgeHtml(estimateFarm), /low">⚠수태 낮음 40%/);
  assert.equal(app.rateBadgeHtml({ ...estimateFarm, grade: { rate: 40, rateN: 9 } }), '');
  assert.equal(app.rateBadgeHtml({ ...estimateFarm, grade: { rate: null } }), '');
});

test('앱 판정값이 보통 범위면 한우AI 배지로 바꾸지 않는다', () => {
  const records = Array.from({ length: 10 }, (_, i) => ownService(i));
  const extPreg = Object.fromEntries(Array.from({ length: 4 }, (_, i) => [i, externalService(i, '2026-10-20')]));
  assert.equal(makeApp({ records, extPreg }).rateBadgeHtml(estimateFarm), '');
});

test('앱 판정값이 0%여도 한우AI 값에 우선한다', () => {
  const records = Array.from({ length: 10 }, (_, i) => ownService(i));
  const extPreg = Object.fromEntries(records.map((_, i) => [i, externalService(i, '2026-10-20')]));
  assert.match(makeApp({ records, extPreg }).rateBadgeHtml(estimateFarm), /low">⚠수태 낮음 0%/);
});

test('이틀 간격으로 이어진 수정은 다른 수정사 기록까지 같은 발정 1건으로 센다', () => {
  const separate = Array.from({ length: 8 }, (_, i) => ownService(i));
  const records = [...separate, ownService(20, '2026-04-05'), ownService(20, '2026-04-01')];
  const extPreg = { x: externalService(20, '2026-04-03') };
  assert.equal(makeApp({ records, extPreg }).farmAppEstimatedRates().has(estimateFarm.id), false);
  assert.equal(makeApp({ records }).farmAppEstimatedRates().get(estimateFarm.id), 90);
});

test('24개월 경계에 걸친 발정은 묶음의 마지막 날과 우리 수정 기록을 기준으로 센다', () => {
  const records = [...Array.from({ length: 9 }, (_, i) => ownService(i)), ownService(20, '2024-12-19')];
  const rate = (svc) => makeApp({ records, extPreg: { x: externalService(20, svc) } })
    .farmAppEstimatedRates().get(estimateFarm.id);
  assert.equal(rate('2024-12-21'), 100);
  assert.equal(rate('2024-12-20'), undefined);
});

test('80일은 발정의 마지막 수정일부터 세고 다음 발정의 첫 수정일과 비교한다', () => {
  const records = [...Array.from({ length: 9 }, (_, i) => ownService(i)), ownService(20, '2026-10-01'), ownService(20, '2026-10-02')];
  const rate = (svc) => makeApp({ records, extPreg: { x: externalService(20, svc) }, day: '2026-12-22' })
    .farmAppEstimatedRates().get(estimateFarm.id);
  assert.equal(rate('2026-12-21'), 90); // 마지막 수정 뒤 80일
  assert.equal(rate('2026-12-22'), 100); // 마지막 수정 뒤 81일
});

test('이틀 간격이어도 중간에 분만하면 다른 산차로 센다', () => {
  const records = [...Array.from({ length: 8 }, (_, i) => ownService(i)), ownService(20, '2026-04-01'), ownService(20, '2026-04-03')];
  const app = makeApp({ records, calvings: { [tag(20)]: '2026-04-02' } });
  assert.equal(app.farmAppEstimatedRates().get(estimateFarm.id), 100);
});

test('마지막 수정 뒤 250~320일 분만이면 80일 안 다른 수정 기록이 있어도 성공으로 센다', () => {
  const records = [...Array.from({ length: 9 }, (_, i) => ownService(i)), ownService(20, '2026-04-01'), ownService(20, '2026-04-03')];
  const extPreg = { x: externalService(20, '2026-06-20') };
  for (const [calving, expected] of [['2026-12-07', 90], ['2026-12-08', 90], ['2026-12-09', 100], ['2027-02-17', 100], ['2027-02-18', 90]]) {
    const app = makeApp({ records, extPreg, calvings: { [tag(20)]: calving }, day: '2027-03-01' });
    assert.equal(app.farmAppEstimatedRates().get(estimateFarm.id), expected, calving);
  }
});

test('분만일에 맞는 발정이 여럿이면 가장 최근 발정만 분만 성공으로 센다', () => {
  const records = [...Array.from({ length: 8 }, (_, i) => ownService(i)), ownService(20, '2026-04-01'), ownService(20, '2026-05-01')];
  const calvings = { [tag(20)]: '2027-01-20' };
  const extPreg = { x: externalService(20, '2026-06-15') }; // 두 번째 우리 수정 뒤 80일 이내지만 분만과는 250일 미만
  const rate = (day) => makeApp({ records, extPreg, calvings, day }).farmAppEstimatedRates().get(estimateFarm.id);
  assert.equal(rate('2027-01-19'), 80); // 아직 미래의 분만은 반영하지 않는다.
  assert.equal(rate('2027-01-20'), 90);
});

test('21일 뒤 다른 수정사의 발정에 맞는 분만은 앞선 우리 발정에 귀속하지 않는다', () => {
  const records = [...Array.from({ length: 9 }, (_, i) => ownService(i)), ownService(20, '2026-04-01')];
  const extPreg = { x: externalService(20, '2026-04-22') };
  const app = makeApp({ records, extPreg, calvings: { [tag(20)]: '2027-01-20' }, day: '2027-02-01' });
  assert.equal(app.farmAppEstimatedRates().get(estimateFarm.id), 90);
});
