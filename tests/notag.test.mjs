// insem-v67: 이표없음(특별관리)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const fn = (n) => cut(`function ${n}(`, '\n}\n') + '\n}';
const decl = (n) => cut(`const ${n} =`, '\n');
const source = [...['isNoTag', 'fmtTag', 'tagWithFour', 'cowTag', 'markRecordDeleted', 'AI_ON', 'baseId', 'idStep', 'numberMoved', 'validDay'].map((n) => n === 'validDay' ? cut('const validDay =', '\n};') + '\n};' : decl(n)),
  ...['newNoTagCow', 'noTagFixMap', 'specialKind', 'specialRows', 'saveNoTagNumber', 'carryNoTagFix', 'renderNoTagNotice', 'pickNoTag'].map(fn)].join('\n');

function setup(records, more = {}, day = '2027-02-01') {
  const store = { records, ...more }, dom = {}, asked = []; let n = 0;
  const LS = { get: (k, d) => (k in store ? structuredClone(store[k]) : d), set: (k, v) => { if (LS.fail === k) return false; store[k] = JSON.parse(JSON.stringify(v)); return true; } };
  const ctx = vm.createContext({
    LS, st: { batch: [], farm: { id: 'a' } }, FARMS: [{ id: 'a', cows: [] }, { id: 'b', cows: [{ mid: '002', nine: '777777777' }] }], crypto: { randomUUID: () => `new${++n}` },
    allRecs: () => LS.get('records', []), records: () => LS.get('records', []).filter((r) => !r.deleted), saveAll: (r) => LS.set('records', r),
    sameGroup: (a, b) => a === b, holdState: () => { const list = LS.get('holds', []); return { list, valid: list, broken: false }; },
    extPregMap: () => LS.get('extPreg', {}), extPregRead: () => ({ map: LS.get('extPreg', {}), broken: false }),
    editPedigree: () => ({ cow: null, sireIn: null }), recordFarm: () => null, inbFor: () => null, otherSvcBefore: () => undefined, cowChain: () => [],
    confirm: (m) => { asked.push(m); return true; }, today: () => day, daysAgo: (d) => (Date.parse(day) - Date.parse(d)) / 864e5, localDay: (s) => s.slice(0, 10),
    pickCow: (c) => { ctx.picked = c; return true; },
    $: (id) => (dom[id] ??= { classList: { on: {}, toggle(k, v) { this.on[k] = v; } } }),
  });
  vm.runInContext(source, ctx);
  return { store, LS, ctx, asked, dom, run: (c) => vm.runInContext(c, ctx) };
}
const rec = (id, tag, x = {}) => ({ id, tag, farmId: 'a', farm: '가농장', date: '2026-12-24', kpn: 'KPN1', price: 50000, paid: false, received: 0, preg: null, synced: true, ...x });
const T1 = '999000000001', REAL = '002123456789';

test('이표없음 번호 판별과 표시, 진짜 번호는 그대로', () => {
  const e = setup([]);
  assert.deepEqual(['999000000001', '002000000000', '002123456789', '002000000001', '', null].map((t) => { e.ctx.t = t; return e.run('isNoTag(t)'); }), [true, true, false, false, false, false]);
  assert.equal(e.run("fmtTag('999','123450002')"), '이표없음 2번');
  assert.equal(e.run("fmtTag('002','000000000')"), '이표없음');
  assert.equal(e.run("fmtTag('002','123456789')"), '002 1234 5678 9');
  assert.equal(e.run("tagWithFour('002123456789')"), '5678 (002 1234 5678 9)');
  assert.equal(e.run("tagWithFour('999000000003')"), '이표없음 3번');
});

test('새 이표없음은 지운 기록·보류·타사 감정·입력 중인 소와도 겹치지 않는 번호를 받는다', () => {
  const e = setup([rec('1', T1), rec('2', '999000000004', { deleted: true })], { holds: [{ tag: '999000000006' }], extPreg: { x: { tag: '999000000005' } } });
  assert.match(e.run('cowTag(newNoTagCow())'), /^999[1-9]\d{4}0007$/);
  e.ctx.st.batch = [{ mid: '999', nine: '000000007' }];
  assert.match(e.run('cowTag(newNoTagCow())'), /^999[1-9]\d{4}0008$/);
  assert.ok(new Set(Array.from({ length: 20 }, () => e.run('cowTag(newNoTagCow())'))).size > 15); // 다른 폰이 같은 순번을 써도 번호는 다르다
  e.run("pickNoTag('1')");
  assert.equal(e.ctx.picked.mid + e.ctx.picked.nine, T1);
});

test('수금·감정이 끝난 기록도 번호를 넣으면 돈과 감정이 그대로 옮겨 간다', () => {
  const e = setup([rec('1', T1, { paid: true, received: 50000, pays: [{ kind: 'cash', amt: 50000 }], paidAt: 'p', preg: 'Y', pregAt: 'q', respMode: 'new', aiState: '기한지남', created: 'c' }), rec('2', T1, { date: '2027-01-15' }), rec('3', T1, { farmId: 'b' }), rec('4', '999000000002')]);
  e.ctx.tag = REAL;
  assert.equal(e.run("saveNoTagNumber('1', tag)"), true);
  const live = e.store.records.filter((r) => !r.deleted), moved = live.filter((r) => r.tag === REAL);
  assert.equal(moved.length, 2);
  const a = moved.find((r) => r.replaces === '1');
  assert.deepEqual([a.paid, a.received, a.pays, a.preg, a.pregAt, a.respMode, a.created, a.synced], [true, 50000, [{ kind: 'cash', amt: 50000 }], 'Y', 'q', 'new', 'c', false]);
  assert.equal('aiState' in a, false);
  const old = e.store.records.find((r) => r.id === '1');
  assert.deepEqual([old.deleted, old.replacedBy, old.synced], [true, a.id, false]);
  assert.deepEqual(live.filter((r) => r.tag !== REAL).map((r) => r.id), ['3', '4']);
  assert.equal(live.reduce((s, r) => s + r.received, 0), 50000);
});

test('0만 적은 옛 기록은 누른 기록만 바꾼다', () => {
  const Z = '002000000000', e = setup([rec('1', Z), rec('2', Z, { date: '2027-01-20' })], { calvings: { [Z]: '2027-01-01' } });
  assert.equal(e.run(`saveNoTagNumber('1', '${REAL}')`), true);
  assert.equal(e.store.records.find((r) => r.id === '2').deleted, undefined);
  assert.deepEqual(e.store.calvings, { [Z]: '2027-01-01' });
});

test('분만일·타사 감정·보류도 새 번호로 옮기고, 저장이 실패하면 모두 되돌린다', () => {
  const more = () => ({ calvings: { [T1]: '2027-01-10' }, extPreg: { x: { tag: T1, result: 'Y' }, y: { tag: '002999999999' } }, holds: [{ id: 'h', tag: T1 }], recentCows: [{ tag: T1 }] });
  const e = setup([rec('1', T1)], more());
  assert.equal(e.run(`saveNoTagNumber('1', '${REAL}')`), true);
  assert.deepEqual([e.store.calvings, e.store.extPreg.x.tag, e.store.extPreg.y.tag, e.store.holds[0].tag, e.store.recentCows], [{ [REAL]: '2027-01-10' }, REAL, '002999999999', REAL, []]);
  for (const fail of ['records', 'holds']) {
    const b = setup([rec('1', T1)], more()); b.LS.fail = fail;
    assert.equal(b.run(`saveNoTagNumber('1', '${REAL}')`), '저장 안 됨');
    assert.deepEqual([b.store.records, b.store.calvings, b.store.extPreg, b.store.holds, b.store.noTagFix ?? {}], [[rec('1', T1)], more().calvings, more().extPreg, more().holds, {}]);
  }
});

test('틀린 번호·입력 중인 소·보통 기록은 막고, 다른 농가 소와 같은 날 기록은 물어본다', () => {
  const e = setup([rec('1', T1), rec('2', REAL)]);
  for (const bad of ['12345', '999000000009', '002000000000', '9'.repeat(12)]) assert.match(e.run(`saveNoTagNumber('1','${bad}')`), /9자리 또는 12자리/);
  assert.match(e.run("saveNoTagNumber('2','002111111111')"), /찾을 수 없습니다/);
  e.ctx.confirm = (m) => { e.asked.push(m); return false; };
  assert.equal(e.run(`saveNoTagNumber('1','${REAL}')`), false);
  assert.match(e.asked[0], /같은 날/);
  e.run("saveNoTagNumber('1','002777777777')");
  assert.match(e.asked[1], /다른 농가/);
  assert.equal(e.store.records.length, 2);
  e.ctx.st.batch = [{ mid: '999', nine: '000000001' }];
  assert.match(e.run(`saveNoTagNumber('1','${REAL}')`), /입력 화면/);
});

test('번호를 넣은 뒤: 3일 지난 것만 농협 할 일, 한우AI에 올라갔거나 끝냈으면 빠진다', () => {
  const fix = { a: { at: '2027-01-05' }, b: { at: '2027-01-05' }, c: { at: '2027-01-05', done: 'x' }, d: { at: '2027-02-01' } };
  const e = setup([rec('w', T1), rec('a', REAL), rec('b', REAL, { aiState: '등록완료' }), rec('c', REAL), rec('d', REAL, { date: '2027-01-30' }), rec('n', REAL)], { noTagFix: fix });
  assert.deepEqual(JSON.parse(e.run('JSON.stringify([specialRows().wait.map((r) => r.id), specialRows().todo.map((r) => r.id)])')), [['w'], ['a']]);
});

test('잘못 넣은 번호를 다시 고치고, 정액을 고쳐 id가 바뀌어도 농협 할 일이 남는다', () => {
  const e = setup([rec('1', T1)]);
  e.run(`saveNoTagNumber('1','${REAL}')`);
  assert.equal(e.run("saveNoTagNumber('1~1','002555555555')"), true);
  assert.deepEqual(Object.keys(e.store.noTagFix), ['1~2']);
  assert.equal(e.store.noTagFix['1~2'].from, T1);
  e.store.records.push(rec('new3', '002555555555', { replaces: '1~2' }));
  e.run("carryNoTagFix('1~2')");
  assert.deepEqual(Object.keys(e.store.noTagFix), ['new3']);
});

test('알림은 달이 바뀐 뒤 한 번, 특별관리를 열어 본 달에는 뜨지 않는다', () => {
  const hidden = (e) => { e.run('renderNoTagNotice()'); return e.dom.noTagNotice.classList.on.hide; };
  assert.equal(hidden(setup([rec('1', T1)], {}, '2026-12-31')), true);
  assert.equal(hidden(setup([rec('1', T1)], { noTagSeen: '2026-12' }, '2027-01-01')), false);
  assert.equal(hidden(setup([rec('1', T1)], { noTagSeen: '2027-01' }, '2027-01-31')), true);
  assert.equal(hidden(setup([rec('1', T1)], { noTagSeen: '2027-01' }, '2027-02-01')), false);
  assert.equal(hidden(setup([rec('1', REAL)])), true);
});

test('다른 폰·새 폰(replacedBy 없음)에서도 번호를 옮긴 옛 기록은 되살릴 수 없다', () => {
  const e = setup([rec('1', T1), rec('2', '999000000002', { deleted: true })]);
  e.run(`saveNoTagNumber('1','${REAL}')`);
  for (const r of e.store.records) delete r.replacedBy; // 시트에서 다시 받은 모양
  assert.equal(e.run("numberMoved(allRecs().find((r) => r.id === '1'))"), true);
  e.store.records.find((r) => r.id === '1~1').deleted = true; // 옮긴 기록까지 지워도 마지막 것만 되살린다
  assert.deepEqual(['1', '1~1'].map((id) => e.run(`numberMoved(allRecs().find((r) => r.id === '${id}'))`)), [true, false]);
  assert.equal(e.run("numberMoved(allRecs().find((r) => r.id === '2'))"), false); // 그냥 지운 기록은 되살릴 수 있다
});

test('두 소에 같은 번호를 잘못 넣어도 한 소만 다시 고치고, 분만일·감정·보류를 되가져온다', () => {
  const T2 = '999000000002', WRONG = '002555555555';
  const e = setup([rec('1', T1), rec('2', T2, { date: '2027-01-05' }), rec('9', WRONG, { date: '2026-01-01' })],
    { calvings: { [T2]: '2027-01-20', [WRONG]: '2026-10-10' }, extPreg: { x: { tag: T2 }, own: { tag: WRONG } }, holds: [{ id: 'h', tag: T2 }, { id: 'k', tag: WRONG }] });
  e.run(`saveNoTagNumber('1','${WRONG}')`); e.run(`saveNoTagNumber('2','${WRONG}')`);
  assert.deepEqual(e.store.calvings, { [WRONG]: '2027-01-20' });
  assert.equal(e.run(`saveNoTagNumber('2~1','${REAL}')`), true);
  assert.deepEqual(e.store.records.filter((r) => !r.deleted).map((r) => [r.id, r.tag]), [['9', WRONG], ['1~1', WRONG], ['2~2', REAL]]);
  assert.deepEqual(e.store.calvings, { [WRONG]: '2026-10-10', [REAL]: '2027-01-20' });
  assert.deepEqual([e.store.extPreg.x.tag, e.store.extPreg.own.tag, e.store.holds.map((h) => h.tag)], [REAL, WRONG, [REAL, WRONG]]);
});

test('분만일은 잘못 넣은 번호에 더 늦은 날이 있어도, 두 소를 어떤 차례로 고쳐도 제자리로 간다', () => {
  const T2 = '999000000002', WRONG = '002555555555', R2 = '002666666666';
  const late = setup([rec('1', T1)], { calvings: { [T1]: '2026-08-01', [WRONG]: '2026-10-10' } });
  late.run(`saveNoTagNumber('1','${WRONG}')`); late.run(`saveNoTagNumber('1~1','${REAL}')`);
  assert.deepEqual(late.store.calvings, { [WRONG]: '2026-10-10', [REAL]: '2026-08-01' });
  for (const own of [undefined, '2025-10-10']) for (const order of [['1', '2'], ['2', '1']]) for (const [d1, d2] of [['2027-01-10', '2027-01-20'], ['2027-01-20', '2027-01-10'], ['2027-01-10', '2027-01-10']]) {
    const e = setup([rec('1', T1), rec('2', T2)], { calvings: { [T1]: d1, [T2]: d2, ...(own ? { [WRONG]: own } : {}) } });
    e.run(`saveNoTagNumber('1','${WRONG}')`); e.run(`saveNoTagNumber('2','${WRONG}')`);
    const first = order[0], stay = order[1] === '1' ? d1 : d2; // 한 소만 고치면 남은 소의 분만일이 그 번호에 남는다
    const half = setup(structuredClone(e.store.records), structuredClone({ calvings: e.store.calvings, noTagFix: e.store.noTagFix }));
    half.store.records.find((r) => r.id === `${order[1]}~1`).deleted = true; // 남은 소를 지웠다 되살려도 같다
    half.run(`saveNoTagNumber('${first}~1','002777777770')`);
    assert.equal(half.store.calvings[WRONG], stay, [own, order, d1, d2].join());
    for (const id of order) assert.equal(e.run(`saveNoTagNumber('${id}~1','${id === '1' ? REAL : R2}')`), true);
    assert.deepEqual(e.store.calvings, { ...(own ? { [WRONG]: own } : {}), [REAL]: d1, [R2]: d2 }, [own, order, d1, d2].join());
  }
});
