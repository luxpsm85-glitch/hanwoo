// 저장 전 경고와 과거 기록 카드 (insem-v73). 모두 가상 자료
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const fn = (n) => cut(`function ${n}(`, '\n}\n') + '\n}';
const decl = (n) => cut(`const ${n} =`, '\n');
const day = '2040-12-30', A = '002000000001', B = '002000000002', C = '002000000003';
const cow = (tag, o = {}) => ({ mid: tag.slice(0, 3), nine: tag.slice(3), ...o });
const rec = (id, date, o = {}) => ({ id, tag: A, date, farmId: 'F1', farm: '가상1', kpn: 'KPN1', preg: null, ...o });
function make({ recs = [], calvings = {}, ext = {}, other, confirm = () => true } = {}) {
  const store = { records: recs, calvings, extPreg: ext }, asked = [];
  const ctx = vm.createContext({
    FARMS: [{ id: 'F1', name: '가상1', cows: [cow(A)], techs: ['<나>'] }, { id: 'F2', name: '<가상2>', cows: [cow(B)] }, { id: 'F3', name: '새 농가', cows: [] }],
    LS: { get: (k, d) => store[k] ?? d }, localStorage: { getItem: (k) => JSON.stringify(store[k] ?? null) },
    LATER: new Map(), BYTAG: new Map(), CALV: {}, openGens: new Set(), today: () => day, localDay: (s) => s.slice(0, 10),
    sameGroup: (a, b) => a === b, farmCowInseminations: () => [], otherServices: () => new Map(other ? [[A, { d: other }]] : []),
    recordFarm: () => null, editPedigree: () => ({}), inbFor: () => null, cowChain: () => [], otherSvcBefore: () => undefined, respreadPays: (r) => r,
    crypto: { randomUUID: () => 'new' }, confirm: (t) => { asked.push(t); return confirm(t); }, saveAll: (v) => { store.records = v; return true; },
  });
  vm.runInContext([cut('const validDay =', '\n};') + '\n};', cut('const validExt =', 'const extDay ='), cut('function refreshLater(', '\n'),
    ...['esc', 'allRecs', 'records', 'cowTag', 'isNoTag', 'ymd', 'kpnName', 'kpnMark', 'dayGap', 'compareCowRecords', 'crossesCalving', 'CALVED_GAP_DAY', 'PRESUMED_PREG_DAYS', 'BREED_WAIT_DAY', 'PREG_FROM', 'PLABEL',
      'calvDay', 'heatStart', 'heatEnd', 'calvedLater', 'pstate', 'extDay', 'extPregMap', 'EARLY_PREG_DAY', 'earlyPregWarning', 'editLockedMsg', 'editKeysLocked', 'markRecordDeleted', 'depDupText'].map(decl),
    ...['extPregRead', 'calvingOf', 'currentExt', 'heatPreg', 'heatFirst', 'presumedCalved', 'nextCowRound', 'cowRounds', 'tagWarning', 'insemWarnings', 'pastCard', 'saveRecordEdit'].map(fn),
    'refreshLater(records()); this.api = { insemWarnings, tagWarning, earlyPregWarning, pastCard, saveRecordEdit, depDupText };'].join('\n'), ctx);
  const warn = (d, id) => [...ctx.api.insemWarnings(A, d, recs.filter((r) => r.tag === A), id)];
  return { ...ctx.api, warn, asked, store, openGens: ctx.openGens, farms: ctx.FARMS };
}

test('임신으로 적힌 소를 다시 수정하면 알리고, 공태·300일 뒤·분만 뒤에는 알리지 않는다', () => {
  assert.match(make({ recs: [rec('a', '2040-10-01', { preg: 'Y' })] }).warn('2040-12-30')[0], /이미 임신.*90일 전/);
  assert.deepEqual(make({ recs: [rec('a', '2040-10-01', { preg: 'N' })] }).warn('2040-12-30'), []);
  assert.deepEqual(make({ recs: [rec('a', '2040-10-01')] }).warn('2040-12-30'), []);
  assert.deepEqual(make({ recs: [rec('a', '2040-03-05', { preg: 'Y' })] }).warn('2040-12-30'), []); // 300일
  assert.equal(make({ recs: [rec('a', '2040-03-06', { preg: 'Y' })] }).warn('2040-12-30').length, 1); // 299일
  assert.deepEqual(make({ recs: [rec('a', '2040-03-06', { preg: 'Y' })], calvings: { [A]: '2040-12-01' } }).warn('2040-12-30'), []);
  assert.equal(make({ recs: [rec('a', '2040-10-01', { preg: 'Y' }), rec('b', '2040-10-02')] }).warn('2040-12-30').length, 1); // 연수정 앞 기록의 임신
});
test('다른 수정사 감정이 더 늦으면 그것을 따른다', () => {
  const e = (result, svc, at) => ({ x: { farmId: 'F1', tag: A, result, svc, at: at + 'T01:00:00Z' } });
  assert.equal(make({ ext: e('Y', '2040-10-01', '2040-11-20') }).warn('2040-12-30').length, 1);
  assert.deepEqual(make({ recs: [rec('a', '2040-08-01', { preg: 'Y' })], ext: e('N', '2040-10-01', '2040-11-20') }).warn('2040-12-30'), []);
});
test('같은 날 중복과 분만일보다 앞선 수정을 알리고, 자기 기록과는 견주지 않는다', () => {
  const m = make({ recs: [rec('a', '2040-12-30')], calvings: {} });
  assert.match(m.warn('2040-12-30')[0], /같은 날/); assert.deepEqual(m.warn('2040-12-30', 'a'), []);
  assert.match(make({ calvings: { [A]: '2040-12-20' } }).warn('2040-12-10')[0], /분만일\(40\.12\.20\)보다 앞선/);
  assert.deepEqual([...m.insemWarnings('002000000000', '2040-12-30', [rec('z', '2040-12-30')])], []); // 번호 없는 옛 기록은 섞여 있다
});
test('번호가 농가 목록에 없거나 다른 농가 것이면 알린다', () => {
  const m = make();
  assert.equal(m.tagWarning(A, 'F1'), ''); assert.match(m.tagWarning(B, 'F1'), /다른 농가\(<가상2>\)/); assert.match(m.tagWarning(C, 'F1'), /없는 번호/);
  assert.equal(m.tagWarning(C, 'F3'), ''); // 소 목록이 빈 새 농가는 소마다 묻지 않는다
  assert.equal(m.tagWarning('999123450001', 'F1'), ''); // 이표없음
});
test('이른 임신 감정은 25일 미만만', () => {
  const m = make();
  assert.match(m.earlyPregWarning('2040-12-06'), /24일째/); assert.equal(m.earlyPregWarning('2040-12-05'), ''); assert.equal(m.earlyPregWarning(''), '');
});
test('기록 고치기: 0만 있는 번호는 막고, 의심스러운 번호는 한 번에 묻는다', () => {
  const edit = { kpn: 'KPN1', semenBy: 'tech', memo: '' }, recs = [rec('a', '2040-12-01'), rec('b', '2040-12-01', { tag: B })];
  const m = make({ recs });
  assert.match(m.saveRecordEdit('a', { ...edit, tag: '002000000000' }), /0만 있는/); assert.equal(m.asked.length, 0);
  assert.equal(m.saveRecordEdit('a', { ...edit, tag: B }), true);
  assert.equal(m.asked.length, 1); assert.match(m.asked[0], /같은 날/); assert.match(m.asked[0], /다른 농가/); assert.equal(m.store.records.length, 3);
  const no = make({ recs, confirm: () => false });
  assert.equal(no.saveRecordEdit('a', { ...edit, tag: C }), false); assert.equal(no.store.records.length, 2);
  const kpn = make({ recs }); kpn.saveRecordEdit('a', { ...edit, tag: A, kpn: 'KPN2' }); assert.doesNotMatch(kpn.asked[0], /⚠/); // 정액만 바꿀 때
});
test('과거 기록 카드: 최근 것부터, 회차·감정·분만·다른 수정사, 접힌 채로', () => {
  const recs = [rec('a', '2039-11-01', { preg: 'Y' }), rec('b', '2040-10-10', { memo: '<메모>' }), rec('c', '2040-11-01', { farmId: 'F2', farm: '<가상2>' })];
  const m = make({ recs, calvings: { [A]: '2040-08-12' }, ext: { x: { farmId: 'F1', tag: A, result: 'N', svc: '2040-09-15', at: '2040-10-05T01:00:00Z' } } });
  const h = m.pastCard(A, recs, {}, m.farms[0]);
  const at = ['40.11.1<', '40.10.10<', '40.9.15<', '40.8.12<', '39.11.1<'].map((d) => h.lastIndexOf(d));
  assert.ok(at.every((x, i) => x > 0 && (!i || x > at[i - 1])), String(at));
  assert.match(h, /수정 4건/); assert.match(h, /2회차 · <b>감정대기/); assert.match(h, /1회차 · <b>임신/); assert.match(h, /<b>분만/); assert.match(h, /앞 수정 22일 뒤/);
  assert.match(h, /&lt;메모/); assert.match(h, /&lt;가상2/); assert.doesNotMatch(h, /<details[^>]* open/);
  m.openGens.add('past:' + A); assert.match(m.pastCard(A, recs, {}, m.farms[0]), /<details[^>]* open/);
});
test('농가 목록의 최근 수정은 앱 기록과 하루 넘게 다를 때만 더하고, 기록이 없으면 카드도 없다', () => {
  const recs = [rec('a', '2040-10-10')], m = make({ recs });
  assert.match(m.pastCard(A, recs, { ld: '2040-11-20', lt: 0 }, m.farms[0]), /수정 2건[\s\S]*수정사 &lt;나&gt;/);
  assert.match(m.pastCard(A, recs, { ld: '2040-10-11', lt: 0 }, m.farms[0]), /수정 1건/);
  assert.equal(m.pastCard(C, [], {}, m.farms[0]), ''); assert.equal(m.pastCard('002000000000', recs, {}, m.farms[0]), '');
});
test('두 농가에 걸린 이름은 중복 의심과 다르게 적는다', () => {
  const m = make();
  assert.match(m.depDupText({ farm: '확인필요(동명 2곳)', dup: true }), /두 농가에 있는 이름/); assert.equal(m.depDupText({ farm: '가상1', dup: true }), '중복 의심'); assert.equal(m.depDupText({ farm: '가상1' }), '');
});
test('지난 날짜로 넣어도 그날까지의 임신과 같은 날 타사 수정을 알린다', () => {
  const ext = { x: { farmId: 'F1', tag: A, result: 'Y', svc: '2040-10-01', at: '2040-11-05T01:00:00Z' } };
  const m = make({ recs: [rec('a', '2040-12-20')], ext });
  assert.match(m.warn('2040-11-10')[0], /이미 임신.*40일 전/); assert.match(m.warn('2040-10-01')[0], /같은 날 다른 수정사/);
  assert.match(make({ other: '2040-12-10' }).warn('2040-12-10')[0], /같은 날 다른 수정사/);
  assert.match(make({ recs: [rec('a', '2040-12-20', { otherSvc: '2040-12-01' })] }).warn('2040-12-01')[0], /같은 날 다른 수정사/);
  assert.deepEqual(make({ recs: [rec('a', '2040-08-01', { preg: 'Y' })], other: '2040-11-01' }).warn('2040-12-30'), []); // 뒤에 타사가 다시 수정
});
test('과거 기록 상태: 분만한 수정은 추정임신이 아니고, 연수정은 마지막 날 기준, 적어 둔 타사 수정일도 보인다', () => {
  const show = (o, now) => { const m = make(o); return m.pastCard(A, o.recs, {}, m.farms[0], now); };
  assert.doesNotMatch(show({ recs: [rec('a', '2040-02-01')], calvings: { [A]: '2040-11-12' } }), /추정임신|지남/);
  const two = { recs: [rec('a', '2040-09-01'), rec('b', '2040-09-02')] }; // 120일·119일 전
  assert.equal(show(two).match(/감정대기/g).length, 2); assert.match(show({ recs: [rec('a', '2040-02-01')] }), /분만예정 지남/);
  assert.match(show({ recs: [rec('a', '2040-12-01', { otherSvc: '2040-10-20' })] }), /수정 2건[\s\S]*40\.10\.20[\s\S]*다른 수정사 수정/);
});
test('뒤에 타사 감정이 있으면 앞 수정은 상태를 비우고, 같은 타사 수정의 감정 두 번은 한 건이다', () => {
  const e = (result, at) => ({ farmId: 'F1', tag: A, result, svc: '2040-10-01', at: at + 'T01:00:00Z' });
  const recs = [rec('a', '2040-07-01')], m = make({ recs, ext: { x: e('Y', '2040-11-01'), y: e('N', '2040-11-20') } }), h = m.pastCard(A, recs, {}, m.farms[0]);
  assert.doesNotMatch(h, /추정임신|<b>임신/); assert.match(h, /수정 2건/); assert.match(h, /<b>공태/);
});
test('수정일을 모르는 타사 감정이 바로 다음 날이어도 앞 수정을 추정임신으로 두지 않는다', () => {
  const recs = [rec('a', '2040-06-01')], m = make({ recs, ext: { x: { farmId: 'F1', tag: A, result: 'Y', svc: '', at: '2040-06-02T01:00:00Z' } } });
  assert.doesNotMatch(m.pastCard(A, recs, {}, m.farms[0]), /추정임신|지남/);
});
