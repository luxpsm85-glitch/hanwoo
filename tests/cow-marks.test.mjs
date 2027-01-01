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
  between('const saveAll =', 'function recordsChanged('),
  ...['esc', 'fl', 'ownerOf', 'fmtTag', 'monthDay', 'ymd', 'ACTS', 'cardAct', 'insCards', 'newCid', 'MANUAL_CHIP', 'won', 'RESP_FEE',
    'allRecs', 'records', 'saveRecords', 'isCowStatusTab', 'respFee', 'respStartOf', 'isNewR', 'billable', 'remainingDue', 'due', 'SEMEN_FEE', 'farmAskOf', 'semenFee', 'extraOf', 'semenDue', 'owe', 'depOrder', 'depUnpaid',
    'extDay', 'extPregMap', 'PREG_FROM', 'dayGap', 'crossesCalving', 'calvDay', 'heatStart', 'heatEnd', 'calvedLater', 'CALVED_GAP_DAY', 'pstate', 'compareCowRecords',
    'shiftDay', 'expectedCalvingDay', 'PRESUMED_PREG_DAYS', 'BREED_WAIT_DAY', 'farmCowKey', 'isPregPending', 'isHerdPregPending',
    'laterOtherFarm', 'pregLocked', 'pregSig', 'judgedInfo', 'OWN_TECH_NAME', 'UNCHECKED_TECHS', 'EARLY_PREG_DAY', 'earlyPregWarning', 'otherPending', 'othersText', 'isNoTag', 'tagWithFour'].map(decl),
  ...['copyLocalFarmCows', 'useLists', 'invalidateCowHistory', 'cowHistoryIndex', 'cowHistory', 'cowRounds', 'farmCowRounds', 'lastStintRows',
    'farmCowInseminations', 'groupCowRecords', 'calvingOf', 'inseminationsBeforeCalving', 'presumedCalved', 'nextCowRound',
    'extPregRead', 'extEffective', 'extFarm', 'cowStatusRows', 'cowStatusTagHtml', 'presumedCows', 'pregListOf',
    'pregSearchPool', 'judgedRows', 'farmCowPool', 'pregText', 'calvingDate', 'unpaidGroups', 'renderRecent', 'bkRead', 'validFarmGroups',
    'renderPregTab', 'pregQueueRows', 'pregGroupLabel', 'pregTechLabel', 'heatGroup', 'heatAnchor', 'pregUpdate', 'setPreg', 'recordsChanged',
    'noTagFixMap', 'backupSnapshot', 'applyBackup', 'normalizeAbsence', 'otherServices', 'latestExt', 'currentExt', 'judgesOther', 'ownLastDay', 'otherOf', 'otherStatusText', 'otherPendingRows', 'otherQueueRows',
    'extStatusRowHtml', 'pregCardState', 'planPregCards'].map(fn),
  decl('validExcludedFarms'),
  html.split('\n').find((line) => line.startsWith('function refreshLater(')),
].join('\n');

function setup(data = {}) {
  const raw = new Map(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)]));
  const dom = new Map(), noop = () => {};
  const $ = (id) => {
    if (!dom.has(id)) dom.set(id, {
      value: '', options: [{ value: '000' }], children: [], focus: noop, addEventListener: noop, querySelector: () => null,
      classList: { add: noop, remove: noop, toggle: noop }, showModal() { this.open = true; },
    });
    return dom.get(id);
  };
  const ctx = vm.createContext({
    $, FARMS: [], SEMEN: [], st: { farm: null, batch: [], kpn: 'KPN1' },
    cowHistoryCache: undefined, farmCowInseminationsCache: undefined, farmCowRoundsCache: undefined, otherServicesCache: undefined,
    LATER: new Map(), BYTAG: new Map(), CALV: {}, brokenKeys: new Set(),
    localStorage: { getItem: (k) => raw.get(k) ?? null },
    LS: { get: (k, d) => raw.has(k) ? JSON.parse(raw.get(k)) : d, set: (k, v) => (raw.set(k, JSON.stringify(v)), true) },
    navigator: { onLine: false }, fetch: () => assert.fail('오프라인 시험에서 요청을 보냄'),
    today: () => day, daysAgo: (d) => (Date.parse(day) - Date.parse(d)) / 864e5, localDay: (d) => d.slice(0, 10),
    kpnName: String, cowLastInsemText: () => '', holdState: () => ({ valid: [] }),
    pregFarm: null, statusFarmPickers: { preg: { update: noop } }, respNames: () => [],
    curTab: 'preg', renderPresumedSearch: noop, confirm: () => true, renderList: noop, renderUnpaid: noop, sync: noop,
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

test('다른 농가의 수정 기록은 숨김을 유지하고 같은 묶음의 새 기록은 숨김을 푼다', async () => {
  const records = [
    rec(1, { id: 'before-move', date: markedDay }),
    rec(1, { id: 'after-move', farmId: 'y', date: day }),
    rec(2, { farmId: 'y', date: day }),
  ];
  const e = setup({ farmGroups: { x: 'f' }, records });
  await e.load([farm([row(1, 'H:거래농가이동:' + markedDay), row(2, 'H:판매:')]), farm([], 'x'), farm([], 'y')]);
  assert.deepEqual(e.json('groupCows(FARMS[0]).map(cowTag)'), []);
  assert.match(e.run('groupSize(FARMS[0])'), /소 0두/);

  records.push(rec(1, { farmId: 'x', date: '2026-12-21' }));
  e.run(`saveRecords(${JSON.stringify(records)})`);
  assert.deepEqual(e.json('groupCows(FARMS[0]).map(cowTag)'), [tag(1)]);
  assert.match(e.run('groupSize(FARMS[0])'), /소 1두/);
});

test('숨긴 날 뒤 수정한 소는 감정대기와 공유문구에 나오고 임신 확인 시 책임수정 미수가 생긴다', async () => {
  const after = '2026-12-21';
  const e = setup({ records: [
    rec(1, { id: 'prior', date: markedDay, kpn: 'KPN2' }),
    rec(1, { date: after, resp: true, price: 0 }),
    rec(2, { date: markedDay }),
    rec(2, { id: 'deleted', date: after, deleted: true }),
    rec(3, { date: after, preg: 'N' }),
    rec(4, { date: '2026-07-01' }),
  ] });
  await e.load([farm([row(1, hidden), row(2, hidden), row(3, hidden), row(4, 'H:판매:2026-06-01')])]);
  assert.deepEqual(e.json('activeCows(FARMS[0]).map(cowTag)'), [tag(1), tag(3), tag(4)]);
  e.run("pregFarm = 'f'; renderPregTab()");
  assert.match(e.$('pregTotal').textContent, /감정 대기 1두 \(책임수정 1두\)/);
  assert.match(e.$('pregList').innerHTML, /data-preg="Y" data-id="rec-1"/);
  assert.deepEqual(e.json("pregSearchPool('f').map(r => [r.id, r.kind])"), [['rec-1', '감정대기'], ['rec-4', '추정임신']]);
  assert.match(e.run("pregText('f')"), /KPN1\+KPN2 · 2026-12-21 수정/);
  assert.deepEqual(e.json("cowStatusRows('breed-wait').map(r => r.tag)"), [tag(3)]);
  assert.equal(e.run("setPreg('rec-1', 'Y')"), true);
  assert.equal(e.run("due(records().find(r => r.id === 'rec-1'))"), 100000);
  assert.equal(e.run("cowStatusRows('pregnant').find(r => r.lastRec?.id === 'rec-1').confirmed"), true);
  assert.equal(e.run("judgedRows('f').find(r => r.id === 'rec-1').kind"), '임신 확인');
});

test('날짜 없는 숨김·리마크의 꼬리표를 표시하고 앱 기록이 있는 소는 숨김을 푼다', async () => {
  const e = setup({ records: [rec(2)] });
  await e.load([farm([row(1, 'H:판매:', '2026-12-22'), row(2, 'H:판매:'), row(3, 'R:거래농가이동:')])]);
  assert.deepEqual(e.json('FARMS[0].cows.map(c => c.h || c.r)'), [
    { s: '판매', d: '' }, { s: '판매', d: '' }, { s: '거래농가이동', d: '' },
  ]);
  assert.equal(e.run('cowMarkText(FARMS[0].cows[0])'), '숨김: 판매');
  assert.equal(e.run('cowMarkText(FARMS[0].cows[2])'), '거래농가이동·정산 남음');
  assert.deepEqual(e.json('activeCows(FARMS[0]).map(cowTag)'), [tag(2), tag(3)]);
  assert.deepEqual(e.json("pregSearchPool('f').map(r => r.tag)"), [tag(2)]);
  e.run('saveRecords([])');
  assert.deepEqual(e.json('activeCows(FARMS[0]).map(cowTag)'), [tag(3)]);
});

test('farmCowInseminations는 숨김 소의 시트 날짜를 제외하고 묶음 농가와 타사 감정을 유지한다', async () => {
  const e = setup({
    farmGroups: { x: 'f' },
    extPreg: { external: { farmId: 'x', tag: tag(1), result: 'Y', svc: '2026-08-01', at: '2026-12-20T12:00:00Z' } },
  });
  await e.load([
    farm([row(1, hidden, '2026-12-22'), row(2, hidden, '2026-07-01')]),
    farm([row(1, '', '2026-07-01')], 'x'),
  ]);
  assert.deepEqual(e.json('farmCowInseminations().map(({ cow }) => [cow.tag, cow.sourceId, cow.lastDate])'), [
    [tag(1), 'x', '2026-07-01'],
  ]);
  assert.equal(e.run('extEffective().size'), 1);
  assert.deepEqual(e.json("cowStatusRows('pregnant').map(r => [r.tag, r.ext?.result])"), [[tag(1), 'Y']]);
  e.run(`saveRecords([${JSON.stringify(rec(1, { date: '2026-12-21' }))}])`);
  assert.deepEqual(e.json('farmCowInseminations().map(({ cow }) => [cow.tag, cow.lastDate])'), [[tag(1), '2026-12-21']]);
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

// ---------- insem-v65: 타사 수정 포함·개월령·정액번호 강조 ----------
const TECHS = ['박상민', '다른수정사', '미등록', '이름 미상 타수정사'];
const svc = (n, ld, lt, last = '') => [tag(n), last, '', ld, lt];
const techFarm = (cows, id = 'f') => ({ ...farm(cows, id), techs: TECHS });

test('타사 수정: 120일 미만은 감정대기, 120일부터 추정임신, 285일부터 수정대기', async () => {
  const e = setup();
  await e.load([techFarm([svc(1, '2026-11-20', 1), svc(2, '2026-07-01', 1), svc(3, '2026-02-01', 1), svc(4, '2026-11-20', 0), svc(5, '2026-11-20', 2), svc(6, '2026-11-20', 3)])]);
  assert.deepEqual(e.json('[...otherServices().keys()]'), [tag(1), tag(2), tag(3)]); // 본사·미등록·이름 미상은 빠진다
  assert.deepEqual(e.json('otherPendingRows(records(), extEffective()).map(o => o.tag)'), [tag(1)]);
  assert.deepEqual(e.json("cowStatusRows('pregnant').map(r => [r.tag, r.confirmed])"), [[tag(2), false]]);
  assert.deepEqual(e.json("cowStatusRows('breed-wait').map(r => r.tag)"), [tag(3)]);
  e.run('renderPregTab()');
  assert.match(e.$('pregFarms').innerHTML, /다른 수정사/);
  assert.match(e.$('pregTotal').textContent, /감정 대기 1두 .*타사 1/);
  assert.match(e.run("pregText('f')"), /1두[\s\S]*다른 수정사 · 2026-11-20/);
  assert.equal(e.json('records().length'), 0); // 수정 기록을 만들지 않는다 (미수·매출·수태율 그대로)
});

test('타사 수정이 우리 수정보다 늦을 때만 따르고, 같은 발정·뒤의 감정은 우리 기록을 따른다', async () => {
  const e = setup({ records: [
    rec(1, { date: '2026-10-01' }), rec(2, { date: '2026-11-20' }), rec(3, { date: '2026-10-01', preg: 'Y', pregAt: '2026-12-10' }),
    rec(4, { date: '2026-10-01', preg: 'Y', pregAt: '2026-11-01' }), rec(5, { date: '2026-12-01' }),
  ] });
  await e.load([techFarm([1, 2, 3, 4, 5].map((n) => svc(n, '2026-11-21', 1)))]);
  assert.deepEqual(e.json('[...otherServices().keys()]'), [tag(1), tag(4)]);
  assert.deepEqual(e.json("pregSearchPool('f').filter(x => x.tech).map(x => x.tag)"), [tag(1), tag(4)]);
  assert.equal(e.json('otherPendingRows(records(), extEffective())').find((o) => o.tag === tag(1)).own.id, 'rec-1');
  assert.equal(e.run("setPreg('rec-1', 'Y')"), true); // 우리 수정의 임신으로 판정하면 우리 기록을 따른다
  assert.deepEqual(e.json('[...extEffective().keys()]'), [tag(4)]);
});

test('타사 수정 뒤의 다른 수정사 감정·분만을 따른다', async () => {
  const x = (n, result, at) => ({ farmId: 'f', farm: '', tag: tag(n), result, at, svc: '2026-11-20' });
  const e = setup({ extPreg: { a: x(1, 'Y', '2026-12-20'), b: { ...x(2, 'N', '2026-11-01'), svc: '2026-10-01' } }, calvings: { [tag(3)]: '2026-12-10' } });
  await e.load([techFarm([1, 2, 3].map((n) => svc(n, '2026-11-20', 1)))]);
  assert.equal(e.json("extEffective().get('" + tag(1) + "')").result, 'Y');
  assert.equal(e.json("extEffective().get('" + tag(2) + "')").tech, true);
  assert.equal(e.run("otherOf('" + tag(1) + "')"), null);
  assert.equal(e.run("otherOf('" + tag(3) + "')"), null);
  assert.deepEqual(e.json("cowStatusRows('breed-wait').map(r => [r.tag, r.actual])"), [[tag(3), true]]);
});

test('입력 카드의 임신·공태: 타사 수정이 최근이면 우리 기록에 붙이지 않는다', async () => {
  const e = setup({ records: [rec(1, { date: '2026-10-01' }), rec(2, { date: '2026-10-01' })] });
  await e.load([techFarm([svc(1, '2026-11-20', 1), svc(2, '2026-09-01', 1)])]);
  const plan = e.json("planPregCards([1, 2].map((n) => ({ mid: '000', nine: String(n).padStart(9, '0'), act: 'preg', cid: 'c' + n })), 'f', '" + day + "', records())");
  assert.deepEqual(plan.exts.map((x) => [x.tag, x.want, x.other.d]), [[tag(1), 'Y', '2026-11-20']]);
  assert.deepEqual(plan.items.map((x) => x.rec.id), ['rec-2']);
  assert.equal(plan.problems.length, 0);
});

test('타사 감정이 더 최근이면 입력 카드의 임신을 우리 옛 기록(책임수정 청구)에 붙이지 않는다', async () => {
  const x = { farmId: 'f', farm: '', tag: tag(1), result: 'N', at: '2026-12-20', svc: '2026-11-20' };
  const e = setup({ records: [rec(1, { date: '2026-10-01', resp: true })], extPreg: { a: x } });
  await e.load([techFarm([svc(1, '2026-11-20', 1)])]);
  const plan = (cid) => e.json("planPregCards([{ mid: '000', nine: '000000001', act: 'preg', cid: '" + cid + "' }], 'f', '" + day + "', records())");
  const p = plan('c1');
  assert.equal(p.items.length + p.exts.length, 0);
  assert.match(p.problems[0].reason, /다른 수정사 감정/);
  // 저장이 중간에 실패해 타사 감정만 남은 카드는 다시 저장해도 같은 대상
  e.run("LS.set('extPreg', { 'x-c1': " + JSON.stringify(x) + " })");
  assert.deepEqual(plan('c1').exts.map((y) => y.other.d), ['2026-11-20']);
  assert.equal(plan('c1').items.length, 0);
});

test('더 앞 수정일로 뒤늦게 남긴 감정은 최신 타사 수정을 가리지 않는다', async () => {
  const x = (n, result, svcDay) => ({ farmId: 'f', farm: '', tag: tag(n), result, at: '2026-12-20', svc: svcDay });
  const e = setup({ records: [rec(2, { date: '2026-11-15' })], extPreg: { a: x(1, 'N', '2026-10-01'), b: x(2, 'Y', '2026-10-01'), c: x(3, 'Y', '2026-10-01'), d: x(4, 'N', '') } });
  await e.load([techFarm([1, 2, 3, 4].map((n) => svc(n, '2026-12-01', 1)))]);
  assert.deepEqual([1, 2, 3, 4].map((n) => !!e.json("extEffective().get('" + tag(n) + "') || {}").tech), [true, true, false, false]);
  assert.deepEqual([1, 2, 3, 4].map((n) => e.run("!!otherOf('" + tag(n) + "')")), [true, true, false, false]);
});

test('다른 농가에서 받은 타사 수정은 이 농가의 감정 대상으로 쓰지 않는다', async () => {
  const e = setup({ records: [rec(1, { date: '2026-10-01', resp: true })] });
  await e.load([farm([row(1)]), techFarm([svc(1, '2026-11-20', 1)], 'x')]);
  const p = e.json("planPregCards([{ mid: '000', nine: '000000001', act: 'preg', cid: 'c1' }], 'f', '" + day + "', records())");
  assert.match(p.problems[0].reason, /다른 농가에 더 늦은 타사 수정/);
  const own = e.json("farmCowPool('f').find((c) => c.tag === '" + tag(1) + "')");
  assert.equal(own.kind, '기록 없음');
  assert.match(own.info, /다른 농가에서 타사수정 2026-11-20/);
  assert.equal(own.elsewhere, true);
  assert.equal(e.json('otherPendingRows(records(), extEffective())')[0].own, undefined); // 옛 농가의 책임수정 임신 단추를 띄우지 않음
  assert.throws(() => e.run("setPreg('rec-1', 'Y')"), /다른 농가에 더 늦은 타사 수정/);
  assert.equal(e.json('records()')[0].preg ?? null, null);
});

test('타사 수정이 방문일보다 뒤이거나 그 뒤 분만했으면 우리 옛 기록에 감정을 붙이지 않는다', async () => {
  const e = setup({ records: [1, 2].map((n) => rec(n, { date: '2026-10-01', resp: true })), calvings: { [tag(2)]: '2026-12-10' } });
  await e.load([techFarm([1, 2].map((n) => svc(n, '2026-11-20', 1)))]);
  const why = (n, d) => e.json("planPregCards([{ mid: '000', nine: '00000000" + n + "', act: 'preg', cid: 'c' }], 'f', '" + d + "', records())").problems[0].reason;
  assert.match(why(1, '2026-11-18'), /방문일보다 뒤/);
  assert.match(why(2, day), /분만한 소/);
});

test('일부만 저장된 카드는 농가·날짜가 달라지면 덮어쓰지 않고 멈춘다', async () => {
  const x = { farmId: 'x', farm: '', tag: tag(1), result: 'Y', at: '2026-12-20', svc: '2026-11-20' };
  const e = setup({ extPreg: { 'x-c1': x } });
  await e.load([farm([row(1)]), techFarm([svc(1, '2026-11-20', 1)], 'x')]);
  const plan = (f, d) => e.json("planPregCards([{ mid: '000', nine: '000000001', act: 'preg', cid: 'c1' }], '" + f + "', '" + d + "', records())");
  assert.equal(plan('x', day).exts.length, 1);
  assert.match(plan('f', day).problems[0].reason, /일부만 저장/);
  assert.match(plan('x', '2026-11-18').problems[0].reason, /일부만 저장/);
});

test('옛 수정의 공태를 뒤늦게 적어도 뒤 수정의 감정·상태가 바뀌지 않는다', async () => {
  const x = (n, at, svcDay) => ({ farmId: 'f', farm: '', tag: tag(n), result: 'N', at, svc: svcDay });
  const e = setup({ records: [rec(2, { date: '2026-10-01', preg: 'N', pregAt: '2026-11-25' })], extPreg: { a: x(1, '2026-12-10', '2026-11-20'), b: x(1, '2026-12-21', '2026-10-01') } });
  await e.load([techFarm([1, 2].map((n) => svc(n, '2026-11-20', 1)))]);
  assert.equal(e.json("extEffective().get('" + tag(1) + "')").id, 'a');
  assert.equal(e.run("otherOf('" + tag(1) + "')"), null);
  assert.equal(e.json("extEffective().get('" + tag(2) + "')").tech, true); // 우리 옛 수정의 공태 뒤 타사 수정은 감정대기 그대로
});

test('옛 농가 책임수정: 다른 농가 타사 수정 뒤 감정·분만까지 있어도 임신으로 바꿔 청구하지 않는다', async () => {
  const e = setup({ records: [rec(1, { date: '2026-02-01', resp: true, preg: 'N', pregAt: '2026-03-20' })],
    extPreg: { a: { farmId: 'x', farm: '', tag: tag(1), result: 'N', at: '2026-04-20', svc: '2026-03-10' } }, calvings: { [tag(1)]: '2026-12-10' } });
  await e.load([farm([row(1)]), techFarm([svc(1, '2026-03-10', 1)], 'x')]);
  assert.equal(e.run("extEffective().has('" + tag(1) + "')"), false); // 화면 상태에서는 빠진 경우
  assert.throws(() => e.run("setPreg('rec-1', 'Y')"), /다른 농가에 더 늦은 타사 수정/);
  assert.equal(e.json('records()')[0].preg, 'N');
});

test('개월령: 생년월일 칸을 읽어 번호 옆에 붙이고, 모르거나 틀린 값은 붙이지 않는다', async () => {
  const e = setup();
  await e.load([farm([[tag(1), '', 'KPN1|||||G|251224'], [tag(2), '', '||||||251225'], [tag(3), '', '||||||259999'], [tag(4), '', '||||||270101'], [tag(5), '', 'KPN1|||||G']])]);
  const text = (n) => e.run("regBadges('" + tag(n) + "')").replace(/<[^>]*>/g, '').trim().replace(/\s+/g, ' ');
  assert.deepEqual([1, 2, 3, 4, 5].map(text), ['12개월 고등', '11개월', '', '', '고등']);
});

test('정액번호만 강조한다', () => {
  const e = setup();
  assert.equal(e.run("kpnMark('26.11.9 · KPN1741 · 3회차')"), '26.11.9 · <span class="kpn-hl">KPN1741</span> · 3회차');
  assert.equal(e.run("kpnMark('2026-11-09 3회차')"), '2026-11-09 3회차');
});

test('일정: 날짜 단추 순서와 입력 카드 자리', () => {
  const nav = between('<div class="schedule-nav">', '</div>');
  assert.deepEqual([...nav.matchAll(/id="(schedule(?:Pick|Todo|Tomorrow|Today))"/g)].map((m) => m[1]), ['schedulePick', 'scheduleTodo', 'scheduleTomorrow', 'scheduleToday']);
  const shift = vm.runInNewContext('(' + fn('scheduleFormShift') + ')');
  assert.equal(shift(300, 900, 60, 500), 240); // 카드가 화면보다 크면 맨 위를 헤더 아래에
  assert.equal(shift(300, 700, 60, 500), 200); // 들어가면 저장 단추를 키보드 바로 위에
});
