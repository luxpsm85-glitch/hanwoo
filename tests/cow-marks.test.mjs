import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
function between(start, end) {
  const a = html.indexOf(start), b = html.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  return html.slice(a, b);
}
const fn = (name) => between('function ' + name + '(', '\n}\n') + '\n}';
const decl = (name) => between('const ' + name + ' =', '\n');
const day = '2026-12-24', markedDay = '2026-12-20';
const tag = (n) => String(n).padStart(12, '0');
const row = (n, status, last = '') => [tag(n), last, '', '', null, status];
const hidden = 'H:판매:' + markedDay;
const remark = 'R:거래농가이동:' + markedDay;
const farm = (cows, id = 'f') => ({ id, name: '시험 농가 ' + id, cows });
const rec = (n, extra = {}) => ({
  id: 'rec-' + n, farmId: 'f', farm: farm([]).name, tag: tag(n), date: '2026-12-01',
  price: 60000, kpn: 'KPN1', ...extra,
});

const source = [
  between('const farmIdOk =', '// ---------- 데이터 ----------'),
  between('let listsFromCache =', '// ---------- 근친계수 ----------'),
  between('const validDay =', '\n};') + '\n};',
  between('const validExt =', 'const extDay ='),
  between('const cowTag =', 'function refreshBatchCows('),
  between('function renderCows(', 'function selectLastBatchCow('),
  between('const paysOf =', '// 이력에서 합계'),
  between('const revenueEntry =', 'const revenueMonthLabel ='),
  between('const editLockedMsg =', "$('recordEditCancel').addEventListener"),
  ...['esc', 'fl', 'ownerOf', 'fmtTag', 'monthDay', 'ymd', 'ACTS', 'cardAct', 'insCards', 'newCid', 'MANUAL_CHIP',
    'allRecs', 'records', 'respFee', 'respStartOf', 'isNewR', 'billable', 'remainingDue', 'due', 'depOrder', 'depUnpaid',
    'extDay', 'extPregMap', 'PREG_FROM', 'dayGap', 'crossesCalving', 'calvDay', 'heatStart', 'heatEnd', 'pstate', 'compareCowRecords',
    'shiftDay', 'expectedCalvingDay', 'PRESUMED_PREG_DAYS', 'BREED_WAIT_DAY', 'farmCowKey', 'isPregPending', 'isHerdPregPending',
    'laterOtherFarm', 'pregLocked', 'judgedInfo'].map(decl),
  ...['copyLocalFarmCows', 'useLists', 'invalidateCowHistory', 'cowHistoryIndex', 'cowHistory', 'cowRounds', 'farmCowRounds', 'lastStintRows',
    'farmCowInseminations', 'groupCowRecords', 'calvingOf', 'inseminationsBeforeCalving', 'nextCowRound',
    'extPregRead', 'extEffective', 'extFarm', 'cowStatusRows', 'cowStatusTagHtml', 'presumedCows', 'pregListOf',
    'pregSearchPool', 'judgedRows', 'farmCowPool', 'pregText', 'calvingDate', 'unpaidGroups', 'renderRecent', 'bkRead', 'validFarmGroups',
    'backupSnapshot', 'applyBackup', 'normalizeAbsence'].map(fn),
  decl('validExcludedFarms'),
  html.split('\n').find((line) => line.startsWith('function refreshLater(')),
].join('\n');

function setup(data = {}) {
  const raw = new Map(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)]));
  const dom = new Map(), noop = () => {};
  const $ = (id) => {
    if (!dom.has(id)) dom.set(id, {
      value: '', options: [{ value: '000' }], children: [], focus: noop, addEventListener: noop, querySelector: () => null,
      classList: { add: noop, remove: noop }, showModal() { this.open = true; },
    });
    return dom.get(id);
  };
  const ctx = vm.createContext({
    $, FARMS: [], SEMEN: [], st: { farm: null, batch: [], kpn: 'KPN1' },
    cowHistoryCache: undefined, farmCowInseminationsCache: undefined, farmCowRoundsCache: undefined,
    LATER: new Map(), BYTAG: new Map(), CALV: {}, brokenKeys: new Set(),
    localStorage: { getItem: (k) => raw.get(k) ?? null },
    LS: { get: (k, d) => raw.has(k) ? JSON.parse(raw.get(k)) : d, set: (k, v) => (raw.set(k, JSON.stringify(v)), true) },
    navigator: { onLine: false }, fetch: () => assert.fail('오프라인 시험에서 요청을 보냄'),
    today: () => day, daysAgo: (d) => (Date.parse(day) - Date.parse(d)) / 864e5, localDay: (d) => d.slice(0, 10),
    kpnName: String, cowLastInsemText: () => '', holdState: () => ({ valid: [] }),
    closeKpn: noop, respSingleOnly: () => false, addRecentCow: noop, selectLastBatchCow: noop, validate: noop,
    toast: (message) => assert.fail(message),
  });
  vm.runInContext(source, ctx);
  const run = (code) => vm.runInContext(code, ctx);
  const json = (code) => JSON.parse(JSON.stringify(run(code)));
  function load(farms) {
    ctx.LS.set('lists', { farms, semen: [] });
    return run('loadLists().then(({ farms, semen }) => useLists(farms, semen))');
  }
  return { $, run, json, load };
}

test('6번째 칸의 숨김·리마크만 파싱하며 옛 배열·객체와 빈 선택 칸을 읽는다', async () => {
  const e = setup({ myFarms: [farm([{ mid: '000', nine: '000000099' }], 'n-local')] });
  const rows = [
    row(1, hidden), [tag(2), '', 'KPN1|KPN2', '2026-12-01', 0, remark],
    [tag(3), '', '', null, ''], [tag(4), '', ''],
    ...['X:판매:2026-12-20', 'H: :2026-12-20', 'R:판매:2026-02-30', 'H:판매:2026-12-20:추가', 1]
      .map((mark, i) => row(i + 5, mark)),
  ];
  await e.load([farm(rows)]);
  const [h, r, ...rest] = e.json('FARMS[0].cows');
  assert.deepEqual(h, { mid: '000', nine: tag(1).slice(3), last: '', h: { s: '판매', d: markedDay } });
  assert.deepEqual(r, { mid: '000', nine: tag(2).slice(3), last: '', a: ['KPN1', 'KPN2'], ld: '2026-12-01', lt: 0, r: { s: '거래농가이동', d: markedDay } });
  for (const c of rest) for (const k of ['h', 'r', 'ld', 'lt']) assert.equal(Object.hasOwn(c, k), false);
  assert.equal(e.run('activeCows(FARMS[1]).length'), 1);
  assert.match(e.$('dataInfo').textContent, /소 9두/);
  await e.load([farm([[tag(1), '', '']])]);
  assert.equal(e.run(`isHiddenCow('f', '${tag(1)}')`), false);
  assert.equal(e.run('groupCows(FARMS[0]).length'), 1);
});

test('농가 묶음과 개체 선택에 숨김은 빠지고 리마크는 남으며 숨김 번호를 직접 담을 수 있다', async () => {
  const e = setup({
    farmGroups: { x: 'f' },
    recentCows: [11231, 11232].map((n) => ({ farmId: 'f', tag: tag(n), mid: '000', nine: tag(n).slice(3), at: day })),
  });
  await e.load([farm([row(11231, hidden), row(11232, remark), row(11233, hidden)]), farm([row(11233)], 'x')]);
  e.run('st.farm = FARMS[0]');
  assert.deepEqual(e.json('groupCows(st.farm).map(cowTag)'), [tag(11232), tag(11233)]);
  assert.match(e.run('groupSize(st.farm)'), /소 2두/);
  e.$('cowQ').value = '1123';
  e.run('renderCows()');
  assert.equal((e.$('cowChips').innerHTML.match(/data-i=/g) || []).length, 2);
  assert.match(e.$('cowChips').innerHTML, /거래농가이동\(2026-12-20\)·정산 남음/);
  e.run('renderRecent()');
  assert.equal((e.$('recentList').innerHTML.match(/data-ri=/g) || []).length, 1);
  assert.match(e.$('recentList').innerHTML, /정산 남음/);
  e.$('cowMid').value = tag(11231).slice(0, 3);
  e.$('cowNine').value = tag(11231).slice(3);
  e.run('manualCow()');
  assert.deepEqual(e.json('st.batch.map(cowTag)'), [tag(11231)]);
  assert.equal(e.run('st.batch[0].manual'), undefined);
  assert.match(e.run('cowMarkBadge(st.batch[0]._farmId, cowTag(st.batch[0]))'), /숨김: 판매 \(2026-12-20\)/);
});

test('수정 기록·시트 목록·다른 수정사 감정에서 들어온 숨김 소를 사육 목록과 감정 검색에서 뺀다', async () => {
  const e = setup({
    records: [rec(1), rec(2, { preg: 'Y' }), rec(3, { preg: 'N' }), rec(4), rec(8, { preg: 'N' })],
    extPreg: { external: { farmId: 'f', tag: tag(5), result: 'Y', svc: '2026-12-05', at: '2026-12-20T12:00:00Z' } },
  });
  await e.load([farm([row(1, hidden), row(2, hidden), row(3, hidden), row(4, remark), row(5, hidden),
    row(6, hidden, '2026-01-01'), row(7, remark, '2026-07-01'), row(8, remark)])]);
  assert.deepEqual(e.json("cowStatusRows('pregnant').map(r => r.tag)"), [tag(7)]);
  assert.deepEqual(e.json("cowStatusRows('breed-wait').map(r => r.tag)"), [tag(8)]);
  assert.deepEqual(e.json("pregSearchPool('f').map(r => r.tag).sort()"), [tag(4), tag(7)]);
  assert.match(e.run("pregText('f')"), /기준 · 1두/);
  assert.deepEqual(e.json("farmCowPool('f').map(r => r.tag).sort()"), [tag(4), tag(7), tag(8)]);
  assert.match(e.run(`cowStatusTagHtml('${tag(7)}', 'f')`), /정산 남음/);
});

test('숨김·리마크 전후 수정 기록·책임수정 청구·미수·매출 집계가 같다', async () => {
  const e = setup({ records: [
    rec(1, { received: 10000, discount: 5000, paidAt: '2026-12-10' }),
    rec(2, { resp: true, preg: 'Y', price: 100000 }),
    rec(3, { resp: true, respMode: 'new', price: 120000 }),
  ] });
  const snapshot = () => e.json(`({
    records: records(), due: records().map(due), grouped: unpaidGroups(depUnpaid('f')),
    revenue: revenueStats(records().map(revenueEntry), '${day}')
  })`);
  await e.load([farm([row(1), row(2), row(3)])]);
  const before = snapshot();
  assert.deepEqual(before.due, [45000, 100000, 120000]);
  await e.load([farm([row(1, hidden), row(2, hidden), row(3, remark)])]);
  assert.deepEqual(snapshot(), before);
  e.run("openRecordEdit('rec-1')");
  assert.equal(e.$('recordEdit').open, true);
  assert.equal(e.$('recordEditMark').textContent, '숨김: 판매 (2026-12-20)');
  assert.equal(e.$('recordEditNine').disabled, true); // 수금 기록의 기존 잠금 규칙
});

test('옛 백업을 복원해도 캐시의 숨김 표시와 기존 로컬 농가를 읽는다', async () => {
  const e = setup({ myFarms: [farm([{ mid: '000', nine: '000000099' }], 'n-local')] });
  e.run("applyBackup({ v: 1, farmGeo: { f: { lat: 0, lng: 0 } }, farmPrice: { f: '50000' } })");
  await e.load([farm([row(1, hidden), [tag(2), '', '']])]);
  assert.equal(e.run('FARMS[0].lat'), 0);
  assert.deepEqual(e.json('FARMS.map(f => activeCows(f).map(cowTag))'), [[tag(2)], [tag(99)]]);
  assert.equal(e.run("backupSnapshot().farmPrice.f"), '50000');
  assert.equal(e.run("Object.hasOwn(backupSnapshot(), 'farms')"), false);
});
