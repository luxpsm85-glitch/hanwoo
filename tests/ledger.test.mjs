// 수금 장부(받을 돈 6만/5만, 현금·계좌, 입금 문자 짝 맞추기) 자동 시험: node --test tests/ledger.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (from, to) => { const i = html.indexOf(from), j = html.indexOf(to, i); assert.ok(i >= 0 && j > i, from); return html.slice(i, j); };
const line = (name) => { const m = html.split('\n').filter((l) => l.startsWith(`const ${name} =`)); assert.equal(m.length, 1, name); return m[0]; };
const fn = (name) => cut(`function ${name}(`, '\n}\n') + '\n}\n';
function env(recs = [], store = {}) {
  let rows = recs;
  const ctx = { console, records: () => rows, saveRecords: (n) => { rows = n; return true; }, today: () => '2026-12-26', OWN_TECH_NAME: '시험',
    LS: { get: (k, d) => (k in store ? store[k] : d), set: (k, v) => { store[k] = v; return true; } },
    billable: (r) => !r.resp, groupPrimaryId: (id) => id, sameGroup: (a, b) => a === b, groupFarm: (id, name, owner) => ({ id, name, owner }), ownerOf: () => '김시험', isNoTag: (t) => t === '002000000000',
    priceLabel: () => '', won: (n) => (Number(n) || 0).toLocaleString('ko-KR'), localDay: (iso) => new Date(new Date(iso).getTime() + 9 * 36e5).toISOString().slice(0, 10) };
  vm.createContext(ctx);
  vm.runInContext([cut('const remainingDue =', '// ---------- 매출 (설정) ----------'), cut('const depReady =', 'let depPairs ='), fn('depLink'), fn('depStrip'), line('depKeyOf'), cut('const depApplied =', '\n'), line('payFarmFix'), line('cowLabel'), line('mdOf'),
    fn('nextPayNo'), fn('slipsOf'), line('viaName'),  line('monthName'), line('farmCall'), line('farmOwe'), fn('receiptText'), fn('statementText')].join('\n')
    + '\nthis.api = { owe, due, semenFee, payLines, withPays, respreadPays, paysOf, paysMatch, oldFee, dropPays, mergePays, extraOf, depPressed, depMatch, depLink, depStrip, payFarmFix, nextPayNo, slipsOf, receiptText, statementText };', ctx);
  return { ...ctx.api, rows: () => rows, store };
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const R = (o = {}) => ({ id: 'a', farmId: 'F1', farm: '시험농장', tag: '002100012345', date: '2026-12-10', kpn: 'KPN1', price: 50000, semenBy: 'tech', received: 0, discount: 0, paid: false, paidAt: null, ...o });
const at = '2026-12-20T03:00:00.000Z';

test('받을 돈: 수정사 정액 6만, 농가 정액 5만, 옛 6만·책임수정·11/30 전 기록은 그대로', () => {
  const e = env();
  assert.equal(e.owe(R()), 60000);
  assert.equal(e.owe(R({ semenBy: 'farm' })), 50000);
  assert.equal(e.owe(R({ semenBy: undefined })), 50000);
  assert.equal(e.owe(R({ price: 60000 })), 60000);
  assert.equal(e.owe(R({ date: '2026-11-29' })), 50000);
  assert.equal(e.semenFee(R({ resp: true, price: 120000 })), 0);
  assert.equal(e.owe(R({ paid: true, received: 50000 })), 0, '이미 받은 옛 기록에 미수를 새로 만들지 않음');
});
test('농가 예외: 늘 6만 / 늘 5만', () => {
  assert.equal(env([], { farmAsk: { F1: 10000 } }).owe(R({ semenBy: 'farm' })), 60000);
  assert.equal(env([], { farmAsk: { F1: 0 } }).owe(R()), 50000);
  assert.equal(env([], { farmAsk: { F1: 'x' } }).owe(R()), 60000);
});
test('6만 원을 받으면 매출은 5만, 정액값 1만은 따로 적힌다', () => {
  const e = env(), r = e.withPays(R(), e.payLines(R(), 60000, 0, { at, via: 'cash' }));
  assert.equal(r.received, 50000); assert.equal(r.discount, 0); assert.equal(r.paid, true); assert.equal(e.owe(r), 0);
  assert.deepEqual(plain(r.pays), [{ at, via: 'cash', amt: 50000, extra: 10000, kind: 'cash' }]);
  assert.equal(e.paysMatch(r), true);
});
test('어떻게 나눠 받아도 남은 돈이 맞고, 남은 돈이 있으면 미수로 남는다', () => {
  const e = env();
  for (let c = 0; c <= 60000; c += 5000) for (let d = 0; c + d <= 60000; d += 5000) {
    if (!c && !d) continue;
    const r = e.withPays(R(), e.payLines(R(), c, d, { at }));
    assert.equal(e.owe(r), 60000 - c - d, `${c}/${d}`); assert.equal(r.paid, c + d === 60000, `${c}/${d}`);
    assert.ok(r.pays.every((p) => p.amt >= 0 && p.amt + (p.extra || 0) > 0));
    const rest = 60000 - c - d;
    if (rest) { const r2 = e.withPays(r, [...r.pays, ...e.payLines(r, rest, 0, { at })]); assert.equal(r2.paid, true); assert.equal(r2.received + r2.discount, 50000); }
  }
});
test('5만 원만 들어왔을 때만 "농가 정액이었음"을 고를 수 있다', () => {
  const e = env();
  assert.equal(e.payFarmFix([R(), R({ id: 'b' })], 20000, 0), true);
  assert.equal(e.payFarmFix([R(), R({ id: 'b' })], 10000, 0), false);
  assert.equal(e.payFarmFix([R(), R({ id: 'b', semenBy: 'farm' })], 10000, 0), false);
  assert.equal(e.payFarmFix([R()], 10000, 5000), false);
  assert.equal(env([], { farmAsk: { F1: 10000 } }).payFarmFix([R()], 10000, 0), false);
});
test('일부 받은 뒤 정액 구분을 고치면 다시 나눈다', () => {
  const e = env(), part = e.withPays(R(), e.payLines(R(), 50000, 0, { at }));
  assert.equal(e.owe(part), 10000);
  const f = e.respreadPays({ ...part, semenBy: 'farm' });
  assert.equal(f.paid, true); assert.equal(f.received, 50000); assert.equal(e.owe(f), 0);
  const back = e.respreadPays({ ...e.withPays(R({ semenBy: 'farm' }), [{ at, amt: 30000, kind: 'cash' }]), semenBy: 'tech' });
  assert.equal(back.received, 20000); assert.equal(e.owe(back), 30000);
  const paid = R({ paid: true, received: 50000, paidAt: at }); assert.equal(e.respreadPays(paid), paid);
});
const pressed = (id, time, extra = {}) => R({ id, paid: true, received: 50000, paidAt: time, pays: [{ at: time, amt: 50000, kind: 'cash' }], ...extra });
test('따로 누른 수금 세 건도 입금 한 건과 짝이 맞는다 (정액값 포함)', () => {
  const rows = [R({ id: 'h', date: '2026-11-26', price: 60000, semenBy: undefined, paid: true, received: 60000, paidAt: '2026-12-08T10:53:26.000Z', pays: [{ at: '2026-12-08T10:53:26.000Z', amt: 60000, kind: 'cash' }] }), pressed('x', '2026-12-08T10:53:29.000Z'), pressed('y', '2026-12-08T10:53:31.000Z'), pressed('z', '2026-12-15T10:00:00.000Z')];
  const e = env(rows), m = e.depMatch(180000, '2026-12-08', e.depPressed('F1'));
  assert.deepEqual(plain(m.items.map((x) => x.id)), ['h', 'x', 'y']); assert.equal(m.by, 'full');
  assert.equal(e.depLink({ id: 'D1' }, m), true);
  const y = e.rows().find((r) => r.id === 'y');
  assert.equal(y.received, 50000); assert.equal(y.paid, true); assert.equal(y.pays[0].extra, 10000); assert.equal(y.pays[0].dep, 'D1');
  assert.equal(e.depPressed('F1').length, 1, '짝이 된 줄은 다시 쓰지 않음');
  assert.deepEqual(plain(e.rows().map((r) => e.depStrip(r, 'D1'))), plain(rows), '짝을 풀면 처음과 똑같음');
});
test('짝 맞추기: 5만 원짜리, 먼 날짜, 현금이라고 적은 것', () => {
  const e = env([pressed('x', '2026-12-08T10:00:00.000Z')]);
  assert.equal(e.depMatch(50000, '2026-12-08', e.depPressed('F1')).by, 'nominal');
  assert.equal(e.depMatch(60000, '2026-12-08', e.depPressed('F1')).by, 'full');
  assert.equal(e.depMatch(70000, '2026-12-08', e.depPressed('F1')), null);
  assert.equal(e.depMatch(60000, '2026-11-20', e.depPressed('F1')), null);
  const c = env([pressed('x', '2026-12-08T10:00:00.000Z', { pays: [{ at: '2026-12-08T10:00:00.000Z', amt: 50000, extra: 10000, kind: 'cash', via: 'cash' }] })]);
  assert.equal(c.depPressed('F1').length, 0);
});
test('이력 없는 옛 수금도 짝을 붙이고 풀 수 있다', () => {
  const old = R({ paid: true, received: 50000, paidAt: '2026-12-08T10:00:00.000Z' }), e = env([old]);
  e.depLink({ id: 'D' }, e.depMatch(60000, '2026-12-08', e.depPressed('F1')));
  assert.equal(e.rows()[0].pays[0].dep, 'D'); const back = e.depStrip(e.rows()[0], 'D');
  assert.equal(back.received, 50000); assert.deepEqual(plain(back.pays), [{ at: old.paidAt, amt: 50000, kind: 'cash' }]);
});
test('입금 문자로 새로 넣은 수금을 풀면 다시 못 받은 돈이 된다', () => {
  const e = env(), r = e.withPays(R(), e.payLines(R(), 60000, 0, { at, via: 'bank', dep: 'D' })), b = e.depStrip(r, 'D');
  assert.equal(b.paid, false); assert.equal(e.owe(b), 60000); assert.equal(b.synced, false);
});
test('영수번호는 그날 순번이고 취소해도 다시 쓰지 않는다', () => {
  const e = env();
  assert.equal(e.nextPayNo(at, []), '1220-01'); assert.equal(e.nextPayNo(at, []), '1220-02');
  assert.equal(e.nextPayNo('2026-12-21T03:00:00.000Z', []), '1221-01');
  assert.equal(env().nextPayNo(at, [R({ pays: [{ at, no: '1220-07', amt: 1, kind: 'cash' }] })]), '1220-08');
});
test('장부: 한 번에 누른 것은 한 줄, 영수 문자에 소마다 받은 돈과 남은 돈', () => {
  const e = env(), a = e.withPays(R(), e.payLines(R(), 60000, 0, { at, via: 'cash', no: '1220-01' })), b0 = R({ id: 'b', tag: '002000000000', date: '2026-12-11' });
  const b = e.withPays(b0, e.payLines(b0, 40000, 0, { at, via: 'cash', no: '1220-01' })), g = env([a, b]), s = g.slipsOf();
  assert.equal(s.length, 1); assert.equal(s[0].cash, 100000); assert.equal(s[0].rows.length, 2);
  const t = g.receiptText(s[0]);
  assert.match(t, /12\/20 현금 100,000원/); assert.match(t, /12345번 60,000원/); assert.match(t, /이표 없는 소 40,000원/); assert.match(t, /남은 금액 20,000원/); assert.match(t, /1220-01/);
});
test('월 명세서: 합계 = 받은 돈 + 남은 돈, 옛 기록은 적힌 금액 그대로', () => {
  const e = env(), n = R({ id: 'n', date: '2026-12-02' }), part = e.withPays(R({ id: 'p', date: '2026-12-03' }), e.payLines(R(), 20000, 0, { at, via: 'bank' }));
  const g = env([R({ id: 'o', date: '2026-11-20', price: 60000 }), pressed('x', '2026-12-08T10:00:00.000Z', { date: '2026-12-01' }), n, part, R({ id: 'z', farmId: 'F2' })]);
  const t = g.statementText('F1', '2026-12');
  assert.match(t, /\(3두\) 170,000원/); assert.match(t, /받은 돈 70,000원/); assert.match(t, /남은 돈 100,000원/); assert.match(t, /앞 달까지 남은 돈 60,000원/); assert.match(t, /20,000원 받음\(12\/20 계좌\), 40,000원 남음/);
  assert.equal(g.statementText('F1', '2026-10'), '');
});
test('나눠 받은 뒤 어느 한 번을 취소해도 남은 돈이 맞는다', () => {
  const e = env();
  for (const first of [5000, 10000, 20000, 50000]) {
    const a = e.withPays(R(), e.payLines(R(), first, 0, { at: '2026-12-20T01:00:00.000Z', via: 'cash' }));
    const b = e.withPays(a, [...a.pays, ...e.payLines(a, 60000 - first, 0, { at, via: 'bank' })]);
    assert.equal(b.paid, true);
    assert.equal(e.owe(e.dropPays(b, b.pays.filter((p) => p.at === at))), first, '첫 수금 취소');
    assert.equal(e.owe(e.dropPays(b, b.pays.filter((p) => p.at !== at))), 60000 - first, '뒤 수금 취소');
    assert.equal(e.owe(e.dropPays(b, [])), 60000);
  }
});
test('일부 받은 뒤 농가 금액을 늘 5만으로 바꾸면 받은 돈만큼 정확히 준다', () => {
  const a = env().withPays(R(), env().payLines(R(), 10000, 0, { at })), g = env([], { farmAsk: { F1: 0 } });
  assert.equal(g.owe(g.respreadPays(a)), 40000);
  const b = env().withPays(R(), env().payLines(R(), 50000, 0, { at })), r = g.respreadPays(b); assert.equal(r.paid, true); assert.equal(g.owe(r), 0);
});
test('다른 폰 수금이 시트로 오면: 더 받은 것은 덧붙이고, 취소·재수금은 이력을 버린다', () => {
  const e = env(), a = e.withPays(R(), e.payLines(R(), 10000, 0, { at })), later = '2026-12-21T03:00:00.000Z';
  assert.equal(e.owe(e.mergePays({ ...a, paidAt: null })), 60000, '정액값만 받은 수금을 다른 폰에서 취소');
  const more = e.mergePays({ ...a, received: 20000, paidAt: later }); assert.equal(more.pays.length, 2); assert.equal(e.owe(more), 30000); assert.equal(e.paysMatch(more), true);
  const full = e.withPays(R(), e.payLines(R(), 60000, 0, { at })); assert.equal(e.mergePays({ ...full, paidAt: later }).pays, undefined);
  assert.equal(e.mergePays(full), full);
  const part = e.withPays(R(), e.payLines(R(), 30000, 0, { at, via: 'bank' })), fixed = e.mergePays({ ...part, received: 10000 }); assert.equal(e.owe(fixed), 40000, '시트에서 금액만 바로잡으면 정액값은 남는다'); assert.equal(e.paysMatch(fixed), true);
  const upd = e.mergePays({ ...part, received: 30000 }); assert.equal(e.owe(upd), 20000, '금액을 올려 바로잡아도 정액값은 남는다'); assert.equal(e.paysMatch(upd), true);
  const cut = e.mergePays({ ...full, received: 40000 }); assert.match(env([cut]).statementText('F1', '2026-12'), /받은 돈 50,000원/);
});
test('정액값을 안 적던 때의 기록은 한 번에 끝낸 5만 원만 6만으로 본다', () => {
  const e = env([R({ paid: true, received: 50000, paidAt: at, pays: [{ at: '2026-12-20T01:00:00.000Z', amt: 25000, kind: 'cash' }, { at, amt: 25000, kind: 'cash' }] })]);
  assert.equal(e.depMatch(70000, '2026-12-20', e.depPressed('F1')), null); assert.equal(e.depMatch(50000, '2026-12-20', e.depPressed('F1')).items.length, 2);
  const off = env([R({ paid: true, discount: 50000, paidAt: at })]).statementText('F1', '2026-12'); assert.match(off, /받은 돈 0원/); assert.match(off, /남은 돈 0원/);
  const marked = env([pressed('m', at, { pays: [{ at, amt: 50000, kind: 'cash', via: 'bank' }] })]).statementText('F1', '2026-12'); assert.match(marked, /받은 돈 50,000원/);
});
test('같이 누른 두 소 중 하나만 입금 문자와 맞으면 장부에서 따로 보인다', () => {
  const p = (dep) => ({ paid: true, received: 50000, paidAt: at, pays: [{ at, amt: 50000, extra: 10000, kind: 'cash', via: 'bank', ...(dep ? { dep } : {}) }] });
  const s = env([R(p('D1')), R({ id: 'b', ...p('') })]).slipsOf(); assert.equal(s.length, 2); assert.equal(s.filter((x) => !x.dep)[0].cash, 60000);
});
