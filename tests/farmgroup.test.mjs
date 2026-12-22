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
  ...['cowTag', 'esc', 'fl', 'dayGap', 'compareCowRecords', 'crossesCalving', 'shiftDay',
    'respFee', 'respStartOf', 'isNewR', 'billable', 'remainingDue', 'due', 'depOrder',
    'depUnpaid', 'depTrusted', 'farmCowKey', 'isCho', 'allRecs', 'records', 'ownerOf'].map(decl),
  ...['cardRespMode', 'addNewFarmCows', 'respSuggest', 'priceOptions', 'holdState', 'refreshBatchCows',
    'restoreDraftFarm', 'groupCowRecords', 'lastStintRows', 'farmCowInseminations', 'nextCowRound',
    'supersededCows', 'farmTierOf', 'pregListOf', 'pregText', 'pregSearchPool', 'cowStatusGroups',
    'farmCowPool', 'saveExtPreg', 'extLabel', 'markReplacedFarms', 'copyLocalFarmCows',
    'depAlloc', 'depFarmIds', 'depCandidateIds', 'depPlan', 'unpaidGroups', 'unpaidText',
    'parseFarmRoster', 'planFarmRoster', 'farmGroupConflict', 'bkRead', 'backupSnapshot',
    'restoreFarmSettings', 'applyBackup', 'temporaryFarmPairs', 'remapFarmSettings',
    'scheduleInputFarm', 'farmScore', 'rankFarms', 'farmMatches', 'groupedFarmMatches', 'inputFarmMatches', 'lev'].map(fn),
  between("$('saveBtn').addEventListener('click'", '// ---------- 목록 ----------'),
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
  const ls = { getItem: (k) => raw.get(k) ?? null };
  const LS = { get: (k, d) => raw.has(k) ? JSON.parse(raw.get(k)) : d, set: (k, v) => (raw.set(k, JSON.stringify(v)), true) };
  const noop = () => {};
  const ctx = vm.createContext({
    st: { farm: farms[0], batch: [], priceType: '50000' }, FARMS: farms,
    localStorage: ls, LS, brokenKeys: new Set(), pendingDraft: null,
    day, inputAmpm: '01', pos: null, RESP_FEE: 100000, OWN_TECH_NAME: '수정사 A',
    farmCowInseminationsCache: undefined,
    $: (id) => {
      if (!dom.has(id)) dom.set(id, { value: id === 'date' ? day : '', addEventListener: (_, cb) => handlers.set(id, cb), focus: noop });
      return dom.get(id);
    },
    today: () => day, daysAgo: (d) => (Date.parse(day) - Date.parse(d)) / 864e5,
    calvingOf: () => null, extPregMap: () => LS.get('extPreg', {}), extEffective: () => new Map(),
    extPregWrite: (change) => LS.set('extPreg', change(LS.get('extPreg', {}))),
    crypto: { randomUUID: () => 'test' }, askSvcDay: () => '', extPregSaved: noop,
    presumedCows: () => [], judgedRows: () => [], cowStatusRows: () => [], isPregPending: (r) => !r.preg,
    heatEnd: (r) => r.date, calvingDate: (d) => d, fmtTag: (m, n) => m + n,
    pstate: (r) => r.preg, farmCowRounds: () => new Map(),
    respNames: () => LS.get('respFarms', []), farmTierMap: () => LS.get('farmTier', {}),
    kpnName: (s) => s, won: String, normalizeAbsence: () => null,
    initDate: () => false, batchFeeLimit: () => false, saveDraft: () => true, cardPriceLabel: () => '',
    toast: (s) => messages.push(s), confirm: () => true, inbFor: () => null, cowChain: () => [],
    saveRecords: (rs) => LS.set('records', rs), saveMyFarm: noop,
    invalidateCowHistory: () => { ctx.farmCowInseminationsCache = undefined; },
    selectFarm: (f) => { ctx.st.farm = f; },
    resetFarmPrice: noop, selectLastBatchCow: noop, checkDate: noop, checkDup: noop, validate: noop,
    renderFarmSelection: noop, renderCows: noop, renderList: noop, refreshLater: noop,
    renderPregTab: noop, renderUnpaid: noop, sync: noop, showSaveNotice: noop,
  });
  vm.runInContext(source, ctx);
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
  assert.deepEqual(e.json('FARMS[1].cows[0]'), cow(9));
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
  assert.deepEqual(e.json("depCandidateIds({farm:'B농장',payer:'A-1 농장주'})"), ['b', 'a']);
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
  const e = setup({ respFarms: ['A농장'], respFees: { A농장: 120000 }, respStart: { A농장: '2026-01-01' } });
  e.ctx.st.priceType = 'RF'; e.ctx.st.priceFee = 120000;
  e.ctx.st.batch = [cow(2, { cid: 'i', kpn: 'KPN1', _farmId: 'x', _farmName: 'A-1' })];
  e.ctx.st.cow = e.ctx.st.batch[0];
  e.handlers.get('saveBtn')();
  assert.equal(e.run('records()[0].respMode'), 'new');
  assert.equal(e.run('due(records()[0])'), 120000);
  e.LS.set('farmGroups', {});
  assert.equal(e.run("due(pregUpdate(records()[0],'N','t'))"), 120000);
  e.LS.set('respFees', { 'A-1': 150000 }); e.LS.set('respStart', { 'A-1': '2026-01-01' });
  e.run("st.batch=[{mid:'002',nine:'000000009',cid:'old',kpn:'KPN1',_farmId:'x',_farmName:'A-1'}]; st.priceType='R';");
  e.LS.set('farmGroups', { x: 'a' });
  e.handlers.get('saveBtn')();
  assert.equal(e.run("records().find(r=>r.id==='r-old').respMode"), 'old');
  assert.equal(e.run("due(pregUpdate(records().find(r=>r.id==='r-old'),'Y','t'))"), 100000);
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
