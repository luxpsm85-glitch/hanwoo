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
function fn(name) {
  return between('function ' + name + '(', '\n}\n') + '\n}';
}
function decl(name) {
  const s = html.split('\n').find((line) => line.startsWith('const ' + name + ' ='));
  assert.ok(s, name);
  return s;
}
const source = [
  between('const farmIdOk =', '// ---------- 데이터 ----------'),
  between('const ACTS =', 'function cardStatus('),
  between('function inputCow(', 'function pickCow('),
  between('function pregUpdate(', 'function setPreg('),
  between('const validDay =', '\n};') + '\n};',
  between('const validExt =', 'const extDay ='),
  ...['isNoTag', 'tagWithFour', 'cowTag', 'esc', 'fl', 'dayGap', 'compareCowRecords', 'crossesCalving', 'CALVED_GAP_DAY', 'otherSvcBefore', 'shiftDay',
    'respFee', 'respStartOf', 'isNewR', 'billable', 'remainingDue', 'due', 'SEMEN_FEE', 'farmAskOf', 'semenFee', 'extraOf', 'semenDue', 'owe', 'depOrder', 'isHerdPregPending',
    'depUnpaid', 'depTrusted', 'farmCowKey', 'extDay', 'isCho', 'allRecs', 'records', 'ownerOf', 'dist', 'validExcludedFarms', 'CHO', 'chosung', 'farmAka', 'akaFarms', 'canFirst', 'farmInputBusy'].map(decl),
  ...['cowHistoryIndex', 'cowRounds', 'currentExt', 'cardSaveProblem', 'learnFarmGeo', 'autoFarm', 'addNewFarmCows', 'respSuggest', 'respJudge', 'priceOptions', 'holdState', 'refreshBatchCows',
    'activeDraftFarmFields', 'restoreDraftFarm', 'restoreDraftPrice', 'restorePendingDraft', 'groupCowRecords', 'lastStintRows', 'farmCowInseminations', 'presumedCalved', 'heatPreg', 'heatFirst', 'presumedPrev', 'nextCowRound',
    'supersededCows', 'farmTierOf', 'pregListOf', 'pregText', 'pregSearchPool', 'cowStatusGroups',
    'farmCowPool', 'saveExtPreg', 'extLabel', 'markReplacedFarms', 'copyLocalFarmCows',
    'depAlloc', 'depFarmIds', 'depCandidateIds', 'depPlan', 'unpaidGroups', 'unpaidText',
    'parseFarmRoster', 'planFarmRoster', 'farmGroupConflict', 'namedFarm', 'planFarmGroupResp', 'writeFarmConfig', 'saveFarmSettings',
    'farmSettingsChanged', 'renderFarmRoster', 'cowFarmSelect', 'calvingInseminationDay', 'bkRead', 'noTagFixMap', 'backupSnapshot',
    'validFarmGroups', 'restoreFarmSettings', 'applyBackup', 'temporaryFarmPairs', 'temporaryFarmLinks', 'linkTemporaryFarms', 'migrateFarmSettings', 'remapFarmSettings',
    'scheduleInputFarm', 'farmScore', 'rankFarms', 'farmMatches', 'groupedFarmMatches', 'inputFarmMatches', 'lev'].map(fn),
  between("$('farmRosterApply').addEventListener('click'", '// ---------- 임신감정 ----------'),
  between("$('recentList').addEventListener('click'", '// ---------- 목록 ----------'),
].join('\n');

const day = '2026-12-10';
const cow = (n, extra = {}) => ({ mid: '002', nine: String(n).padStart(9, '0'), ...extra });
const tag = (n) => cow(n).mid + cow(n).nine;
const farm = (id, name, cows = [], owner = '') => ({ id, name, owner, cows });
const row = (id, farmId, n, date, extra = {}) => ({
  id, farmId, tag: tag(n), date, farm: { a: 'A농장', x: 'A-1', b: 'B농장' }[farmId],
  owner: farmId === 'x' ? 'A-1 농장주' : '', price: 50000, kpn: 'KPN1', ...extra,
});
function setup(data = {}, farms = [
  farm('a', 'A농장', [cow(1, { last: '2026-11-01' })]),
  farm('x', 'A-1', [cow(1, { last: '2026-12-01' }), cow(2)], 'A-1 농장주'),
  farm('b', 'B농장', [cow(3)]),
]) {
  const raw = new Map(Object.entries({ farmGroups: { x: 'a' }, ...data }).map(([k, v]) => [k, JSON.stringify(v)]));
  const dom = new Map(), handlers = new Map(), messages = [];
  const ls = { getItem: (k) => raw.get(k) ?? null, setItem: (k, v) => raw.set(k, v), removeItem: (k) => raw.delete(k) };
  const LS = { get: (k, d) => raw.has(k) ? JSON.parse(raw.get(k)) : d, set: (k, v) => (raw.set(k, JSON.stringify(v)), true) };
  const noop = () => {};
  const ctx = vm.createContext({
    st: { farm: farms[0], batch: [], priceType: '50000' }, FARMS: farms,
    localStorage: ls, LS, brokenKeys: new Set(), pendingDraft: null, restoring: false, farmRosterPreview: null, farmGroupTarget: null, sheetListsFresh: true, curTab: 'input',
    AUTO_FARM_KM: 0.3, setSheetOpen: noop, renderTab: noop,
    day, inputAmpm: '01', pos: null, RESP_FEE: 100000, OWN_TECH_NAME: '수정사 A',
    farmCowInseminationsCache: undefined, cowHistoryCache: undefined,
    $: (id) => {
      if (!dom.has(id)) dom.set(id, { value: id === 'date' ? day : '', addEventListener: (_, cb) => handlers.set(id, cb), focus: noop, classList: { contains: () => false, toggle: noop } });
      return dom.get(id);
    },
    today: () => day, daysAgo: (d) => (Date.parse(day) - Date.parse(d)) / 864e5,
    calvingOf: () => null, extPregMap: () => LS.get('extPreg', {}), extEffective: () => new Map(), otherServices: () => new Map(), otherOf: () => null, otherPendingRows: () => [], otherPending: () => false,
    document: {},
    extPregWrite: (change) => LS.set('extPreg', change(LS.get('extPreg', {}))),
    crypto: { randomUUID: () => 'test' }, askSvcDay: () => '', extPregSaved: noop,
    presumedCows: () => [], judgedRows: () => [], cowStatusRows: () => [], isPregPending: (r) => !r.preg,
    heatEnd: (r) => r.date, calvingDate: (d) => d, fmtTag: (m, n) => m + n,
    pstate: (r) => r.preg, farmCowRounds: () => new Map(),
    respNames: () => LS.get('respFarms', []), farmTierMap: () => LS.get('farmTier', {}),
    kpnName: (s) => s, won: String, normalizeAbsence: () => null,
    initDate: () => false, batchFeeLimit: () => false, saveDraft: () => true, cardPriceLabel: () => '',
    toast: (s) => messages.push(s), confirm: () => true, askInSheet: (run) => run((t) => ctx.confirm(t)), inbFor: () => null, cowChain: () => [],
    saveRecords: (rs) => LS.set('records', rs), saveMyFarm: noop,
    invalidateCowHistory: () => { ctx.farmCowInseminationsCache = ctx.cowHistoryCache = undefined; },
    selectFarm: (f) => { ctx.st.farm = f; },
    pickFarm: (f) => { ctx.st.farm = ctx.runInputFarm(f); return true; },
    pickCow: (c) => { ctx.st.batch.push(c); },
    defaultPrice: ({ current } = {}) => { Object.assign(ctx.st, { priceType: current?.v, priceFee: current?.fee }); },
    resetFarmPrice: noop, selectLastBatchCow: noop, checkDate: noop, checkDup: noop, validate: noop,
    renderFarmSelection: noop, renderCows: noop, renderList: noop, refreshLater: noop,
    renderPregTab: noop, renderUnpaid: noop, sync: noop, showSaveNotice: noop,
  });
  vm.runInContext(source, ctx);
  ctx.runInputFarm = vm.runInContext('inputFarm', ctx);
  const run = (code) => vm.runInContext(code, ctx);
  const json = (code) => JSON.parse(JSON.stringify(run(code)));
  return { ctx, run, json, LS, raw, handlers, messages };
}

test('묶음 헬퍼는 순환·사슬·깨진 값과 목록에서 사라진 대표를 방어한다', () => {
  const e = setup();
  assert.deepEqual(e.json("groupMemberIds('x')"), ['a', 'x']);
  assert.deepEqual(e.json("normalizeFarmGroups({a:'x',x:'a',u:'v',v:'w',b:'c'})"), { b: 'c' });
  assert.deepEqual(e.json("normalizeFarmGroups({a:3})"), {});
  assert.deepEqual(e.json('normalizeExcludedFarms([{}])'), []);
  e.raw.set('farmGroups', '{');
  assert.equal(e.run("groupPrimaryId('x')"), 'x');
  e.LS.set('farmGroups', { x: 'gone' });
  assert.deepEqual(e.json("groupMemberIds('x')"), ['x']);
  assert.equal(e.run("sameGroup('x','gone')"), false);
  assert.deepEqual(e.LS.get('farmGroups'), { x: 'gone' });
});

test('묶음·제외만 있어도 백업하며, 옛 백업과 깨진 키는 기존 설정을 건드리지 않는다', () => {
  const origin = setup({ excludedFarms: ['b'] }), target = setup();
  const backup = origin.json('backupSnapshot()');
  target.raw.delete('farmGroups');
  target.ctx.backup = backup;
  target.run('applyBackup(backup)');
  assert.deepEqual(target.LS.get('farmGroups'), { x: 'a' });
  assert.deepEqual(target.LS.get('excludedFarms'), ['b']);
  target.run("applyBackup({v:1}); applyBackup({farmGroups:{a:'x',x:'a'},excludedFarms:['a']})");
  assert.deepEqual(target.LS.get('farmGroups'), { x: 'a' });
  assert.deepEqual(target.LS.get('excludedFarms'), ['b']);
  target.raw.delete('farmGroups');
  target.run("applyBackup({v:1,farmGroups:{a:'x',x:'a'}})");
  assert.equal(target.raw.has('farmGroups'), false);
});

test('농가·농장주로 대표를 검색하고 중복 소는 최근 수정일의 원래 소속을 쓴다', () => {
  const e = setup();
  assert.deepEqual(e.json("inputFarmMatches('A-1농장주').map(f=>f.id)"), ['a']);
  assert.deepEqual(e.json("groupCows(FARMS[0]).map(c=>[c.nine,c._farmId,c.last])"),
    [[cow(1).nine, 'x', '2026-12-01'], [cow(2).nine, 'x', null]]);
  assert.equal(e.run("inputCow({mid:'002',nine:'000000001',manual:true}, FARMS[0])._farmId"), 'x');
  assert.equal(e.run("inputCow({mid:'002',nine:'000000009',manual:true}, FARMS[0]).chooseFarm"), true);
  assert.equal(e.run("inputCow({mid:'002',nine:'000000009',manual:true}, FARMS[0])._farmId"), 'a');
});

test('저장 단추는 수정·보류에 카드 원래 소속을 쓰고 대표 농가에 정액 사용을 기억한다', () => {
  const e = setup();
  e.ctx.st.batch = [
    cow(2, { cid: 'i', kpn: 'KPN1', _farmId: 'x', _farmName: 'A-1', _owner: 'A-1 농장주' }),
    cow(9, { cid: 'h', act: 'hold', note: '보류', manual: true, _farmId: 'x', _farmName: 'A-1', _owner: 'A-1 농장주' }),
  ];
  e.handlers.get('saveBtn')();
  assert.deepEqual(e.messages, []);
  for (const key of ['records', 'holds']) {
    const [r] = e.LS.get(key);
    assert.deepEqual([r.farmId, r.farm, r.owner], ['x', 'A-1', 'A-1 농장주']);
  }
  assert.deepEqual(e.LS.get('recentFarms'), ['a']);
  assert.deepEqual(e.LS.get('farmKpn'), { a: { KPN1: 1 } });
  assert.deepEqual(e.json('FARMS[1].cows[0]'), cow(9, { local: true }));
  assert.deepEqual(e.json("(() => { const h = LS.get('holds', []); return mergeHolds(h,[{...h[0],farmId:'a',farm:'A농장',note:'갱신'}]).next.map(r=>[r.farmId,r.farm,r.note]); })()"), [['x', 'A-1', '갱신']]);
});

test('묶음 안 다른 명의의 감정과 저장된 카드의 메모·충돌 판정은 원래 명의를 보존한다', () => {
  const e = setup({ records: [row('r-c', 'x', 1, day)] });
  e.ctx.card = cow(1, { cid: 'c', kpn: 'KPN1', memo: '메모', _farmId: 'a' });
  assert.equal(e.run("pregCardState(card.mid+card.nine,'a',day,records(),'Y').rec.farmId"), 'x');
  assert.equal(e.run("cardConflict([card],records(),'a',day)"), null);
  assert.equal(e.run("planMemoUpdates([card],records(),'a',day).get('r-c').farmId"), 'x');
  e.LS.set('farmGroups', {});
  assert.ok(e.run("cardConflict([card],records(),'a',day)"));
  assert.match(e.run("pregCardState(card.mid+card.nine,'a',day,records(),'Y').reason"), /다른 농가/);
});

test('거래중단 농가 초안을 복구하고 목록을 새로 읽어도 카드의 원래 소속을 유지한다', () => {
  const e = setup({ excludedFarms: ['x'] });
  e.ctx.draft = { date: day, batch: [cow(1), cow(2, { _farmId: 'x', _farmName: 'A-1', _owner: 'A-1 농장주' })] };
  e.run('restoreDraftFarm(draft,FARMS[1])');
  assert.equal(e.ctx.st.farm.id, 'a');
  assert.deepEqual(e.json('st.batch.map(c=>c._farmId)'), ['x', 'x']);
  e.run("FARMS[1].cows=[]; refreshBatchCows(FARMS[0])");
  assert.deepEqual(e.json('st.batch.map(c=>[c._farmName,c.missing])'), [['A-1', true], ['A-1', true]]);
});

test('대표·하위 어디서 조회해도 감정·미수가 합쳐지고 일부 입금 배분과 옛 trusted를 유지한다', () => {
  const e = setup({ records: [row('later', 'a', 1, '2026-11-15'), row('earlier', 'x', 2, '2026-11-01')] });
  assert.deepEqual(e.json("pregSearchPool('x').map(r=>r.farmId).sort()"), ['a', 'x']);
  assert.match(e.run("pregText('x')"), /\[A농장\][\s\S]*2두[\s\S]*A-1/);
  assert.match(e.run("unpaidText('x')"), /A농장[\s\S]*A-1[\s\S]*2건 100000원/);
  assert.deepEqual(e.json("depUnpaid('x').map(r=>r.id)"), ['earlier', 'later']);
  assert.deepEqual(e.json("depFarmIds('A-1 농장주')"), ['a']);
  assert.deepEqual(e.json("depCandidateIds({farm:'B농장',payer:'A-1 농장주'})"), ['b']);
  assert.deepEqual(e.json("depCandidateIds({farm:'미확인',payer:'A-1 농장주'})"), ['a']);
  assert.equal(e.run("depTrusted('x','a')"), true);
  assert.deepEqual(e.json("depPlan({farmId:'x',sel:['later'],amount:50000}).alloc.items.map(x=>x.id)"), ['later']);
  e.LS.set('farmGroups', {});
  assert.deepEqual(e.json("depUnpaid('x').map(r=>r.id)"), ['earlier']);
  assert.equal(e.run("depTrusted('x','a')"), false);
  assert.match(e.run("pregText('x')"), /1두/);
});

test('대표 농가의 검색에서 타수정사 감정을 넣어도 소의 원래 농가를 저장한다', () => {
  const e = setup();
  e.ctx.tag = tag(2);
  assert.equal(e.run("farmCowPool('a').find(r=>r.tag===tag).farmId"), 'x');
  assert.equal(e.run("saveExtPreg(farmCowPool('a').find(r=>r.tag===tag).farmId,tag,'Y')"), true);
  const saved = e.LS.get('extPreg')['x-test'];
  assert.deepEqual([saved.farmId, saved.farm, saved.owner], ['x', 'A-1', 'A-1 농장주']);
  assert.deepEqual(e.json("cowStatusGroups([{farm:FARMS[0]},{farm:FARMS[1]}]).map(g=>[g.id,g.rows.length])"), [['a', 2]]);
});

test('같은 묶음의 명의 변경은 성적에서 이동이 아니며 대표 농가 유형을 쓴다', () => {
  const records = [row('1', 'a', 1, '2026-01-01'), row('2', 'x', 1, '2026-05-01'), row('3', 'a', 1, '2026-06-01')];
  const e = setup({ records, farmTier: { a: 'heavy' } });
  assert.equal(e.run("farmTierOf('x')"), 'heavy');
  assert.equal(e.run('laterOtherFarm(records()[0],records())'), false);
  assert.equal(e.run('lastStintRows(records()).length'), 3);
  assert.deepEqual(e.json("farmCowInseminations().find(x=>x.cow.tag===records()[0].tag).services.map(s=>s.farmId)"), ['a', 'a', 'a']);
  e.LS.set('farmGroups', {}); e.ctx.invalidateCowHistory();
  assert.equal(e.run('laterOtherFarm(records()[0],records())'), true);
  assert.equal(e.run('lastStintRows(records()).length'), 2);
});

test('하위 명의의 책임수정 금액과 청구 규칙은 대표 단가 및 묶음 해제와 독립적으로 보존된다', () => {
  const e = setup({ farmGroups: {}, respFarms: ['A농장'], respFees: { A농장: 120000 }, respStart: { A농장: '2026-01-01' } });
  assert.equal(e.run("saveFarmSettings({x:'a'})"), true);
  assert.deepEqual(e.LS.get('respFarms'), ['A농장', 'A-1']);
  assert.equal(e.LS.get('respFees')['A-1'], 120000);
  assert.equal(e.LS.get('respStart')['A-1'], day);
  assert.ok(e.LS.get('respSetAt')['A-1']);
  e.ctx.st.priceType = 'RF'; e.ctx.st.priceFee = 120000;
  e.ctx.st.batch = [cow(2, { cid: 'i', kpn: 'KPN1', _farmId: 'x', _farmName: 'A-1' })];
  e.ctx.st.cow = e.ctx.st.batch[0];
  e.handlers.get('saveBtn')();
  assert.equal(e.run('records()[0].respMode'), 'new');
  assert.equal(e.run('due(records()[0])'), 120000);
  e.LS.set('farmGroups', {});
  assert.equal(e.run("due(pregUpdate(records()[0],'N','t'))"), 120000);
  assert.deepEqual(e.json(`[records()[0], {...records()[0], respMode: undefined}].map(r => [
    due(r), isNewR(r), ...['Y','N'].map(v => { const p = pregUpdate(r,v,'t'); return [p.price,due(p)]; }),
  ])`), [[120000, true, [120000, 120000], [120000, 120000]], [120000, true, [120000, 120000], [120000, 120000]]]);
  assert.deepEqual(e.json(`['new', undefined].map(respMode => {
    const r = { ...records()[0], price: 0, respMode };
    return [due(r), isNewR(r), pregUpdate(r,'Y','t').price, pregUpdate(r,'N','t').price];
  })`), [[0, true, 0, 0], [0, true, 0, 0]]);
  assert.equal(e.run('canFirst(records()[0])'), false);
  e.LS.set('respFees', { 'A-1': 150000 }); e.LS.set('respStart', { 'A-1': '2026-01-01' });
  e.run("st.batch=[{mid:'002',nine:'000000009',cid:'old',kpn:'KPN1',_farmId:'x',_farmName:'A-1'}]; st.priceType='R';");
  e.LS.set('farmGroups', { x: 'a' });
  e.handlers.get('saveBtn')();
  assert.match(e.messages.at(-1), /A-1.*책임수정/);
  assert.equal(e.run("records().some(r=>r.id==='r-old')"), false);
  e.LS.set('respFees', {});
  e.handlers.get('saveBtn')();
  assert.equal(e.run("records().find(r=>r.id==='r-old').respMode"), undefined);
  assert.equal(e.run("isNewR(records().find(r=>r.id==='r-old'))"), false);
  assert.equal(e.run("due(pregUpdate(records().find(r=>r.id==='r-old'),'Y','t'))"), 100000);
  assert.equal(e.run("due(pregUpdate(records().find(r=>r.id==='r-old'),'N','t'))"), 0);
});

test('입력 제외와 명단 미리보기는 과거 미수, 중복 이름 및 기존 묶음을 보존한다', () => {
  const e = setup({ excludedFarms: ['b'], records: [row('b', 'b', 3, '2026-11-01')] });
  assert.equal(e.run("inputFarmMatches('B농장').length"), 0);
  assert.equal(e.run("inputFarm(scheduleInputFarm('B농장 일정'))"), null);
  assert.equal(e.run("depUnpaid('b').length"), 1);
  e.run("FARMS.push({id:'y',name:'A-1',owner:'',cows:[]})");
  e.ctx.text = 'A-1, B농장, 미발견\n제외: A 농장';
  const p = e.json('parseFarmRoster(text)');
  assert.equal(p[0].names[0].candidates.length, 2);
  assert.equal(p[0].names[2].candidates.length, 0);
  const plan = e.json("planFarmRoster(parseFarmRoster(text),farmGroups(),excludedFarmIds())");
  assert.deepEqual(plan.groups, { x: 'a' });
  assert.deepEqual(plan.excluded, ['b', 'a']);
  assert.ok(plan.conflicts.length);
  assert.deepEqual(e.LS.get('farmGroups'), { x: 'a' });
  const picked = e.json("planFarmRoster(parseFarmRoster(text),{},[])");
  assert.deepEqual(picked.groups, { y: 'x', b: 'x' });
  assert.deepEqual(e.json("(() => { const p = parseFarmRoster(text); p[0].names[0].candidates[0].on = false; return planFarmRoster(p,{},[]).groups; })()"), { b: 'y' });
});

test('임시 농가 ID는 새 이름 목록과 이전·이후 기록이 일치할 때만 설정을 옮긴다', () => {
  const e = setup();
  const old = { id: 'n1', name: 'A-1', isNew: true };
  const before = [row('old', 'n1', 1, day, { farm: 'A-1', synced: true })];
  Object.assign(e.ctx, { old, before, after: [{ ...before[0], farmId: 'x' }] });
  assert.deepEqual(e.json('temporaryFarmPairs([old],before,after,FARMS)'), [['n1', 'x']]);
  assert.deepEqual(e.json("remapFarmSettings({n1:'a'}, ['n1'], [['n1','x']]).groups"), { x: 'a' });
  assert.deepEqual(e.json("remapFarmSettings({n1:'a'}, ['n1'], [['n1','x']]).excluded"), ['x']);
  assert.deepEqual(e.json("temporaryFarmPairs([old],before,after,[...FARMS,{id:'z',name:'A-1'}])"), []);
  assert.deepEqual(e.json("remapFarmSettings({n1:'a',x:'b'}, [], [['n1','x']]).groups"), { n1: 'a', x: 'b' });
  e.ctx.FARMS.push({ ...old, cows: [cow(8)] });
  e.LS.set('myFarms', [old]); e.LS.set('excludedFarms', ['x']);
  e.run("markReplacedFarms(new Map([['n1','x']]))");
  assert.equal(e.run("inputFarm(farmById('n1'))"), null);
  assert.equal(e.run("farmById('x').cows.at(-1).nine"), cow(8).nine);
  assert.equal(e.LS.get('myFarms')[0].replacedBy, 'x');
});

test('설정 복사 동의 전후에 과거 청구가 유지되고 시작일은 대표와 오늘 중 늦은 날이다', () => {
  const previous = row('old', 'x', 2, '2026-12-09', { resp: true, preg: 'Y', price: 100000, received: 20000 });
  const e = setup({ farmGroups: {}, respFarms: ['A농장'], respFees: { A농장: 120000 },
    respStart: { A농장: '2026-12-15' }, respSetAt: { A농장: '2026-12-01T00:00:00.000Z' }, records: [previous] });
  const before = e.json("records().map(r=>[r,due(r),isNewR(r),canFirst(r),pregUpdate(r,'N','t')])");
  e.ctx.confirm = () => false;
  assert.equal(e.run("saveFarmSettings({x:'a'})"), false);
  assert.deepEqual(e.LS.get('respFarms'), ['A농장']);
  assert.deepEqual(e.LS.get('farmGroups'), {});
  e.ctx.confirm = () => true;
  assert.equal(e.run("saveFarmSettings({x:'a'})"), true);
  assert.equal(e.LS.get('respStart')['A-1'], '2026-12-15');
  assert.equal(e.LS.get('respSetAt').A농장, '2026-12-01T00:00:00.000Z');
  assert.deepEqual(e.json("records().map(r=>[r,due(r),isNewR(r),canFirst(r),pregUpdate(r,'N','t')])"), before);
});

test('옛 규칙 대표는 명단만 복사하며 차이가 있는 대표 변경과 묶음을 막는다', () => {
  const e = setup({ farmGroups: {}, respFarms: ['A농장'] });
  assert.equal(e.run("saveFarmSettings({x:'a'})"), true);
  assert.deepEqual(e.LS.get('respFarms'), ['A농장', 'A-1']);
  for (const key of ['respFees', 'respStart', 'respSetAt']) assert.equal(e.raw.has(key), false);
  e.LS.set('respFarms', ['A-1']);
  assert.equal(e.run("saveFarmSettings({a:'x',b:'x'})"), true);
  assert.deepEqual(e.LS.get('respFarms'), ['A-1', 'A농장', 'B농장']);
  e.LS.set('respFees', { A농장: 120000, 'A-1': 150000 });
  assert.equal(e.run("saveFarmSettings({x:'a',b:'a'})"), false);
  assert.match(e.messages.at(-1), /A-1.*책임수정 설정을 같게 맞춘 뒤 묶으세요/);
  assert.deepEqual(e.LS.get('farmGroups'), { a: 'x', b: 'x' });
  e.LS.set('respFarms', ['A농장']);
  assert.equal(e.run("saveFarmSettings({a:'b'})"), false);
  assert.match(e.messages.at(-1), /A농장.*책임수정 설정을 같게 맞춘 뒤 묶으세요/);
});

test('시작일 당일의 기존 옛 책임수정이 재분류되는 묶음을 막는다', () => {
  const e = setup({ farmGroups: {}, respFarms: ['A농장'], respFees: { A농장: 120000 },
    records: [row('old', 'x', 2, day, { resp: true, preg: 'Y', price: 100000 })] });
  assert.equal(e.run("saveFarmSettings({x:'a'})"), false);
  assert.match(e.messages.at(-1), /A-1.*기존 책임수정 기록의 청구/);
  assert.deepEqual(e.json('records().map(r=>[isNewR(r),due(r)])'), [[false, 100000]]);
});

test('설정 쓰기 실패 시 묶음과 책임수정 설정을 함께 되돌린다', () => {
  const e = setup({ farmGroups: {}, respFarms: ['A농장'], respFees: { A농장: 120000 } });
  const set = e.LS.set;
  e.LS.set = (key, value) => key !== 'farmGroups' && set(key, value);
  assert.equal(e.run("saveFarmSettings({x:'a'})"), false);
  assert.deepEqual(e.LS.get('farmGroups'), {});
  assert.deepEqual(e.LS.get('respFarms'), ['A농장']);
  assert.deepEqual(e.LS.get('respFees'), { A농장: 120000 });
  assert.equal(e.raw.has('respStart'), false);
  assert.equal(e.raw.has('respSetAt'), false);
});

test('명단 적용에서 설정이 다른 묶음 전체는 이유와 함께 남기고 다른 묶음은 적용한다', () => {
  const e = setup({ farmGroups: {}, respFarms: ['A-1'] });
  e.ctx.FARMS.push(farm('y', 'A-2'), farm('z', 'B-1'));
  e.ctx.roster = 'A농장, A-1, A-2\nB농장, B-1';
  e.run('farmRosterPreview = parseFarmRoster(roster)');
  e.handlers.get('farmRosterApply')();
  assert.deepEqual(e.LS.get('farmGroups'), { z: 'b' });
  assert.equal(e.run("$('farmRoster').value"), 'A농장, A-1, A-2');
  assert.match(e.run("$('farmRosterPreview').innerHTML"), /A-1.*책임수정 설정을 같게 맞춘 뒤 묶으세요/);
});

test('카드 저장은 소속 시작일 전이거나 확인 중 설정이 달라지면 중단한다', () => {
  const e = setup({ respFarms: ['A농장', 'A-1'], respFees: { A농장: 120000, 'A-1': 120000 },
    respStart: { A농장: '2026-12-01', 'A-1': '2026-12-15' } });
  const c = cow(2, { cid: 'i', kpn: 'KPN1', _farmId: 'x', _farmName: 'A-1' });
  Object.assign(e.ctx.st, { batch: [c], cow: c, priceType: 'RF', priceFee: 120000 });
  e.handlers.get('saveBtn')();
  assert.match(e.messages.at(-1), /A-1.*시작일/);
  assert.equal(e.raw.has('records'), false);
  e.LS.set('respStart', { A농장: '2026-12-01', 'A-1': day });
  e.ctx.confirm = () => { e.LS.set('respFarms', ['A농장']); return true; };
  e.handlers.get('saveBtn')();
  assert.match(e.messages.at(-1), /A-1.*책임수정/);
  assert.equal(e.raw.has('records'), false);
  // 시작일이 없는 옛 단가 설정의 묶음 없는 농가는 기존 방식으로 저장한다.
  e.LS.set('farmGroups', {});
  e.LS.set('respStart', {});
  e.ctx.confirm = () => true;
  e.ctx.st.batch = [{ ...c, _farmId: 'a', _farmName: 'A농장' }];
  e.handlers.get('saveBtn')();
  assert.equal(e.LS.get('records')[0].price, 120000);
});

test('일정은 농가명과 농장주가 겹치면 농가명을 우선하고 농장주는 한 묶음일 때만 고른다', () => {
  const e = setup({}, [farm('b', 'B농장', [], 'A농장'), farm('a', 'A농장', [], '농장주 A'), farm('x', 'A-1', [], '농장주 A')]);
  assert.equal(e.run("scheduleInputFarm('A농장 방문').id"), 'a');
  assert.equal(e.run("inputFarm(scheduleInputFarm('농장주 A 방문')).id"), 'a');
  e.LS.set('farmGroups', {});
  assert.equal(e.run("scheduleInputFarm('A농장 방문').id"), 'a');
  assert.equal(e.run("scheduleInputFarm('농장주 A 방문')"), undefined);
});

test('GPS는 저장 카드의 원래 소속을 배우고 여러 소속이면 건너뛰며 하위 위치에서 대표를 고른다', () => {
  const root = { lat: 0, lng: 0, n: 1 };
  const e = setup({ farmGeo: { a: root } });
  const make = (i, id) => cow(i, { cid: String(i), kpn: 'KPN1', _farmId: id });
  e.ctx.pos = { lat: 0.02, lng: 0, acc: 5 };
  e.ctx.st.batch = [make(2, 'x')];
  e.handlers.get('saveBtn')();
  const geo = e.LS.get('farmGeo');
  assert.deepEqual(geo, { a: root, x: { lat: 0.02, lng: 0, n: 1 } });
  e.ctx.st.batch = [make(3, 'x'), make(4, 'a')];
  e.handlers.get('saveBtn')();
  assert.deepEqual(e.LS.get('farmGeo'), geo);
  e.ctx.st.farm = null;
  e.run('autoFarm()');
  assert.equal(e.ctx.st.farm.id, 'a');
  assert.match(e.run("$('farmHint').textContent"), /GPS 자동 선택/);
});

test('최근 개체와 대표 초안에 남은 임시 하위 번호를 정식 명의로 변환해 저장한다', () => {
  const e = setup({ recentCows: [{ farmId: 'n1', farm: 'A-임시', tag: tag(2), ...cow(2) }] });
  e.ctx.FARMS.push({ ...farm('n1', 'A-임시', [], '농장주 A'), isNew: true, replacedBy: 'x' });
  e.handlers.get('recentList')({ target: { closest: () => ({ dataset: { ri: '0' } }) } });
  assert.deepEqual(e.json('st.batch.map(c=>[c._farmId,c._farmName,c._owner])'), [['x', 'A-1', 'A-1 농장주']]);
  e.ctx.pendingDraft = { farmId: 'a', date: day, batch: [
    cow(8, { cid: 'i', kpn: 'KPN1', manual: true, _farmId: 'n1', _farmName: 'A-임시', _owner: '농장주 A' }),
    cow(9, { cid: 'h', act: 'hold', note: '보류', manual: true, _farmId: 'n1', _farmName: 'A-임시', _owner: '농장주 A' }),
  ] };
  e.ctx.st.farm = null;
  assert.equal(e.run('restorePendingDraft()'), true);
  assert.deepEqual(e.json('st.batch.map(c=>c._farmId)'), ['x', 'x']);
  e.ctx.st.priceType = '50000';
  e.handlers.get('saveBtn')();
  for (const k of ['records', 'holds']) {
    const [r] = e.LS.get(k);
    assert.deepEqual([r.farmId, r.farm, r.owner], ['x', 'A-1', 'A-1 농장주']);
  }
  assert.deepEqual(e.json("farmById('x').cows.slice(0,2).map(c=>c.nine)"), [cow(9).nine, cow(8).nine]);
  assert.deepEqual(e.json("farmById('n1').cows"), []);
});

test('대표 pendingDraft에 있는 임시 하위와 치환 후 저장 직전에 남은 ID를 고친다', () => {
  const e = setup({ myFarms: [{ id: 'n1', name: 'A-임시', isNew: true }] });
  e.ctx.FARMS.push({ ...farm('n1', 'A-임시'), isNew: true });
  e.ctx.pendingDraft = { farmId: 'a', batch: [cow(1, { _farmId: 'n1', _farmName: 'A-임시' })] };
  e.run("markReplacedFarms(new Map([['n1','x']]))");
  assert.deepEqual(e.json('pendingDraft.batch.map(c=>[c._farmId,c._farmName,c._owner])'), [['x', 'A-1', 'A-1 농장주']]);
  e.ctx.pendingDraft = null;
  e.ctx.st.batch = [cow(9, { cid: 'i', kpn: 'KPN1', manual: true, _farmId: 'n1', _farmName: 'A-임시' })];
  e.handlers.get('saveBtn')();
  assert.deepEqual(e.json('records().map(r=>[r.farmId,r.farm,r.owner])'), [['x', 'A-1', 'A-1 농장주']]);
});

test('백업 복구는 선택 농가를 정리하고 제외로 숨긴 초안을 보존한다', () => {
  const e = setup();
  e.raw.delete('farmGroups');
  e.ctx.st.farm = e.ctx.FARMS[1];
  assert.equal(e.run("applyBackup({farmGroups:{x:'a'}}).restoredGroups"), true);
  assert.equal(e.ctx.st.farm.id, 'a');
  e.ctx.st.batch = [cow(1, { kpn: 'KPN1' })];
  assert.equal(e.run("applyBackup({farmGroups:{x:'a'},excludedFarms:['a']}).groupsInUse"), false);
  assert.equal(e.ctx.st.farm, null);
  assert.equal(e.ctx.pendingDraft.batch.length, 1);
  assert.deepEqual(e.LS.get('excludedFarms'), ['a']);
  assert.equal(e.run("saveFarmSettings(farmGroups(),[])"), true);
  assert.equal(e.ctx.st.farm.id, 'a');
  assert.equal(e.ctx.st.batch.length, 1);
  e.raw.delete('farmGroups');
  assert.equal(e.run("applyBackup({farmGroups:{x:'a'}}).groupsInUse"), true);
  assert.equal(e.raw.has('farmGroups'), false);
});

test('깨진 농가 설정은 백업을 막고 제외 목록은 입력에만 적용한다', () => {
  const e = setup({ excludedFarms: ['x'] });
  assert.deepEqual(e.json("groupCows(FARMS[0],inputFarmIds('a')).map(c=>[c.nine,c._farmId])"), [[cow(1).nine, 'a']]);
  assert.deepEqual(e.json("groupCows(FARMS[0]).map(c=>[c.nine,c._farmId])"), [[cow(1).nine, 'x'], [cow(2).nine, 'x']]);
  assert.doesNotMatch(e.run("cowFarmSelect({_farmId:'x'},0)"), /A-1|value="x"/);
  e.LS.set('excludedFarms', ['a']);
  assert.equal(e.run("groupCows(FARMS[0],inputFarmIds('a')).length"), 0);
  for (const [key, value] of [['farmGroups', { a: 'x', x: 'a' }], ['farmGroups', { x: 1 }], ['excludedFarms', [1]]]) {
    const old = e.LS.get(key);
    e.LS.set(key, value);
    assert.equal(e.run('backupSnapshot()'), null);
    e.LS.set(key, old);
  }
  e.ctx.inseminationsBeforeCalving = () => ({});
  e.ctx.FARMS[1].cows[1].last = '2026-11-10';
  assert.equal(e.run("calvingInseminationDay({actual:true,lastRec:{preg:'N'},farm:FARMS[0],tag:cowTag(FARMS[1].cows[1]),base:day})"), '2026-11-10');
});

test('묶음 없는 농가의 입금에서 시트 농가명이 겹치는 농장주·입금자보다 우선한다', () => {
  const e = setup({ farmGroups: {}, records: [row('a', 'a', 1, day), row('b', 'b', 2, day, { owner: 'A농장' })] });
  e.ctx.FARMS[2].owner = 'A농장';
  assert.deepEqual(e.json("depCandidateIds({farm:'A농장',payer:'B농장'})"), ['a']);
  assert.deepEqual(e.json("depPlan({farm:'A농장',payer:'B농장',amount:50000}).alloc.items.map(x=>x.id)"), ['a']);
});

const temp = (id, name, cows = []) => ({ id, name, owner: '', cows, kpns: [], isNew: true });
function setupTemp(local, data = {}, farms) {
  const e = setup({ farmGroups: {}, myFarms: local, ...data }, farms);
  e.ctx.FARMS.push(...local.map((f) => ({ ...f, cows: f.cows.slice() })));
  return e;
}
test('신규(임시) 농가: 기록이 이미 정식 번호여도 소 번호가 맞으면 정식 농가로 합치고 기록·금액은 그대로 둔다', () => {
  for (const farmId of ['b']) {
    const records = [row('r', farmId, 3, day, { farm: 'B농장', price: 50000, received: 10000, synced: true })];
    const e = setupTemp([temp('n1', 'B 농장', [cow(3), ...(farmId === 'n1' ? [] : [cow(4)]), cow(77)])], { records }, [farm('a', 'A농장'), farm('b', 'B농장', [cow(3), cow(4)])]);
    e.run('linkTemporaryFarms()');
    assert.equal(e.LS.get('myFarms')[0].replacedBy, 'b');
    assert.deepEqual(e.LS.get('records'), records);
    assert.equal(e.json("inputFarmMatches('B농장').map(f=>f.id)")[0], 'b');
    assert.ok(!e.json("inputFarmMatches('B농장').map(f=>f.id)").includes('n1'));
    assert.equal(e.run("sameGroup('n1','b')"), true);
    assert.ok(e.run("farmById('b').cows.some(c=>c.nine==='" + cow(77).nine + "')"), '목록에 없던 소도 이어진다');
    assert.match(e.messages.at(-1), /합쳤습니다/);
    const n = e.messages.length;
    e.run('linkTemporaryFarms()');
    assert.equal(e.messages.length, n, '두 번 합치지 않는다');
  }
});
test('신규(임시) 농가: 이름만 같거나 소가 다른 농가에 있거나 같은 이름이 둘이면 자동으로 합치지 않는다', () => {
  const twins = [farm('b', 'B농장', [cow(3)]), farm('c', 'B농장', [cow(4)])];
  for (const [cows, farms] of [[[], undefined], [[cow(77)], undefined], [[cow(1)], undefined], [[cow(3), cow(2)], undefined], [[cow(3)], twins], [[cow(3), cow(77)], undefined], [[cow(3)], [farm('b', 'B농장', [cow(3, { h: { s: '판매', d: '' } })])]], [[cow(3)], [farm('b', 'B농장', [cow(3)]), farm('a', 'A농장', [cow(3)])]]]) {
    const e = setupTemp([temp('n1', 'B농장', cows)], {}, farms);
    e.run('linkTemporaryFarms()');
    assert.equal(e.LS.get('myFarms')[0].replacedBy, undefined);
  }
});
test('신규(임시) 농가: 농장주 이름으로 넣은 곳도 합치되 책임수정 이름이 걸리면 멈춘다', () => {
  const local = [temp('n1', 'A-1 농장주', [cow(2)])];
  const ok = setupTemp(local);
  ok.run('linkTemporaryFarms()');
  assert.equal(ok.LS.get('myFarms')[0].replacedBy, 'x');
  const spaced = setupTemp([temp('n1', 'B 농장', [cow(3)])], { respFarms: ['B농장'], respFees: { B농장: 120000 } });
  spaced.run('linkTemporaryFarms()');
  assert.equal(spaced.LS.get('myFarms')[0].replacedBy, undefined, '띄어쓰기만 달라도 단가가 바뀌므로 멈춘다');
  for (const name of ['A-1', 'A-1 농장주']) {
    const e = setupTemp(local, { respFarms: [name] });
    e.run('linkTemporaryFarms()');
    assert.equal(e.LS.get('myFarms')[0].replacedBy, undefined);
  }
});
test('신규(임시) 농가: 이미 둘 다 묶여 있으면 그대로 두고, 임시만 묶였으면 묶음을 정식 번호로 옮긴다', () => {
  const both = setupTemp([temp('n1', 'B농장', [cow(3)])], { farmGroups: { n1: 'b' } });
  both.run('linkTemporaryFarms()');
  assert.deepEqual(both.LS.get('farmGroups'), { n1: 'b' });
  assert.deepEqual(both.messages, []);
  const one = setupTemp([temp('n1', 'B농장', [cow(3)])], { farmGroups: { n1: 'a' } });
  one.run('linkTemporaryFarms()');
  assert.deepEqual(one.LS.get('farmGroups'), { b: 'a' });
});
test('신규(임시) 농가: 입력 중이거나 거래중단이 다르면 미루고, 입력을 비우면 합친다', () => {
  const e = setupTemp([temp('n1', 'B농장', [cow(3)])]);
  e.ctx.st.batch = [cow(3, { cid: 'i' })];
  assert.equal(e.run('linkTemporaryFarms()'), false);
  assert.equal(e.ctx.st.batch.length, 1);
  e.ctx.st.batch = [];
  assert.equal(e.run("linkTemporaryFarms('다른번호')"), false);
  assert.equal(e.run("linkTemporaryFarms('n1')"), true);
  for (const id of ['n1', 'b']) {
    const x = setupTemp([temp('n1', 'B농장', [cow(3)])], { excludedFarms: [id] });
    x.run('linkTemporaryFarms()');
    assert.deepEqual([x.LS.get('excludedFarms'), x.LS.get('myFarms')[0].replacedBy], [[id], undefined]);
  }
});
test('신규(임시) 농가: 앞서 합친 임시 농가에서 옮겨 온 소는 다음 합치기의 근거가 아니다', () => {
  const e = setupTemp([temp('n1', 'B농장', [cow(3)]), temp('n2', 'B농장', [cow(77)])]);
  e.run("copyLocalFarmCows({cows:[{mid:'002',nine:'" + cow(77).nine + "'}]}, farmById('b'))");
  e.run('linkTemporaryFarms()'); e.run('linkTemporaryFarms()');
  assert.deepEqual(e.LS.get('myFarms').map((f) => f.replacedBy), ['b', undefined]);
});
test('신규(임시) 농가: 저장이 하나라도 실패하면 묶음과 임시 농가가 모두 그대로다', () => {
  const e = setupTemp([temp('n1', 'B농장', [cow(3)])], { farmGroups: { n1: 'a' } });
  const set = e.LS.set;
  e.LS.set = (k, v) => k === 'myFarms' ? false : set(k, v);
  e.ctx.farmGroupTarget = 'n1';
  assert.equal(e.run('linkTemporaryFarms()'), false);
  assert.deepEqual(e.LS.get('farmGroups'), { n1: 'a' });
  assert.equal(e.LS.get('myFarms')[0].replacedBy, undefined);
  assert.match(e.messages.at(-1), /옮기지 못했습니다/);
  let writes = 0;
  e.LS.set = (k, v) => { if (k === 'myFarms') writes++; return set(k, v); };
  assert.equal(e.run('linkTemporaryFarms()'), true);
  assert.equal(writes, 1, '임시 농가 저장은 한 번만');
  assert.equal(e.ctx.farmGroupTarget, 'a', '고르던 대표도 옛 임시 번호로 남지 않는다');
});
test('신규(임시) 농가 합치기는 초안을 되살린 뒤, 시트에서 방금 받은 목록으로만 한다', () => {
  const e = setupTemp([temp('n1', 'B농장', [cow(3)])]);
  e.ctx.sheetListsFresh = false;
  assert.equal(e.run('linkTemporaryFarms()'), false);
  assert.equal(e.LS.get('myFarms')[0].replacedBy, undefined);
  assert.ok(html.indexOf('  try { linkTemporaryFarms()') > html.indexOf('restoreDraft(); // 화면이'));
});
test('신규(임시) 농가: 합칠 때 정식 목록에서 다른 농가에 있는 소는 옮기지 않는다', () => {
  const e = setupTemp([temp('n1', 'B농장', [cow(3), cow(4), cow(1)])], {}, [farm('a', 'A농장', [cow(1)]), farm('b', 'B농장', [cow(3), cow(4)])]);
  assert.equal(e.run('linkTemporaryFarms()'), true);
  assert.deepEqual(e.json("farmById('b').cows.map(c=>c.nine)"), [cow(3).nine, cow(4).nine]);
});

test('함께 찾을 이름으로도 농가가 나오고, 농가 이름·농장주는 그대로다', () => {
  const e = setup({}, [{ ...farm('a', '나나나', [], '나나나'), grade: { g: 'red', aka: ['홍길동', 3] } }, farm('b', 'B농장'), { ...farm('x', 'A-1'), grade: { aka: '깨진값' } }]);
  for (const q of ['홍길동', '길동', 'ㅎㄱㄷ']) assert.deepEqual(e.json(`inputFarmMatches('${q}').map(f=>[f.id,f.name,f.owner])`), [['a', '나나나', '나나나']]);
  assert.deepEqual(e.json("[akaFarms('홍 길동').length, akaFarms('길동').length, akaFarms('나나나').length]"), [1, 0, 0]); // 온 이름이 맞을 때만 새 농가 단추를 감춘다
  assert.deepEqual(e.json("rankFarms('홍길동', [{id:'a',name:'나나나',owner:''}]).map(f=>f.id)"), ['a']); // 미수·감정대기처럼 이름만 있는 목록
});
