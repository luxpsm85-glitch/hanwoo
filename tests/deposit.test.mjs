// 입금 확인(농협 입금 문자 → 수금) 자동 시험: node --test tests/
// index.html 의 실제 코드를 읽어 vm 에서 평가한다 (함수를 복사해 두지 않음).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const html = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
const lines = html.split(/\r?\n/);
function grab(name) {
  const hits = lines.filter((l) => l.startsWith(`const ${name} =`));
  assert.equal(hits.length, 1, `const ${name} 한 줄을 찾지 못함 (${hits.length}개)`);
  return hits[0];
}
function grabFn(name) {
  const i = lines.findIndex((l) => l.startsWith(`function ${name}(`));
  assert.ok(i >= 0, `function ${name} 를 찾지 못함`);
  let j = i; while (lines[j] !== '}') j++;
  return lines.slice(i, j + 1).join('\n');
}
function makeEnv(recs = []) {
  const ctx = { FARMS: [], localStorage: { getItem: () => null }, LS: { get: (k, d) => d }, records: () => recs, billable: () => true };
  vm.createContext(ctx);
  vm.runInContext([html.slice(html.indexOf('const farmIdOk ='), html.indexOf('// ---------- 데이터 ----------')), grab('remainingDue'), grab('due'), ...['SEMEN_FEE', 'farmAskOf', 'semenFee', 'extraOf', 'semenDue', 'owe'].map(grab), grab('depOrder'), grabFn('depAlloc'), grab('depAutoOk'), grab('depKeyOf'), grabFn('depFarmIds'), grab('depUnpaid'), grab('depApplied')].join('\n'), ctx);
  return ctx;
}
const rec = (id, date, price, extra = {}) => ({ id, date, price, farmId: 'F1', farm: '시험농장', received: 0, discount: 0, paid: false, ...extra });
const run = (ctx, expr) => JSON.parse(JSON.stringify(vm.runInContext(expr, ctx)));

test('입금은 오래된 미수부터 채운다 (입력 순서와 무관)', () => {
  const ctx = makeEnv([rec('b', '2026-11-20', 50000), rec('a', '2026-11-10', 50000), rec('c', '2026-11-30', 50000)]);
  assert.deepEqual(run(ctx, "depUnpaid('F1')").map((r) => r.id), ['a', 'b', 'c']);
  assert.deepEqual(run(ctx, "depAlloc(depUnpaid('F1'), 100000)"), { items: [{ id: 'a', amt: 50000, full: true }, { id: 'b', amt: 50000, full: true }], rest: 0 });
});
test('금액이 모자라면 마지막 건은 일부로 채운다', () => {
  const ctx = makeEnv([rec('a', '2026-11-10', 50000), rec('b', '2026-11-20', 50000)]);
  assert.deepEqual(run(ctx, "depAlloc(depUnpaid('F1'), 70000)"), { items: [{ id: 'a', amt: 50000, full: true }, { id: 'b', amt: 20000, full: false }], rest: 0 });
});
test('미수보다 많이 들어오면 rest 로 남긴다', () => {
  const ctx = makeEnv([rec('a', '2026-11-10', 50000)]);
  const al = run(ctx, "depAlloc(depUnpaid('F1'), 80000)");
  assert.equal(al.rest, 30000); assert.equal(al.items.length, 1);
});
test('이미 일부 받은 건은 남은 금액만 갚는다', () => {
  const ctx = makeEnv([rec('a', '2026-11-10', 50000, { received: 20000 }), rec('b', '2026-11-11', 50000, { paid: true, received: 50000 })]);
  assert.deepEqual(run(ctx, "depAlloc(depUnpaid('F1'), 30000)"), { items: [{ id: 'a', amt: 30000, full: true }], rest: 0 });
});
test('자동 수금은 딱 맞을 때만', () => {
  const ctx = makeEnv([rec('a', '2026-11-10', 50000), rec('b', '2026-11-20', 50000)]);
  const ok = (amount, extra = {}, count = 1, blocked = false, trusted = true) => run(ctx, `(() => { const d = ${JSON.stringify({ amount, dup: false, ...extra })}; return depAutoOk(d, depAlloc(depUnpaid('F1'), d.amount), ${count}, ${blocked}, ${trusted}); })()`);
  assert.equal(ok(50000), true);
  assert.equal(ok(100000), true);
  assert.equal(ok(70000), false, '일부 수금은 사람이 확인');
  assert.equal(ok(130000), false, '초과는 사람이 확인');
  assert.equal(ok(50000, { dup: true }), false, '중복 의심');
  assert.equal(ok(50000, {}, 2), false, '같은 이름 농가가 여럿');
  assert.equal(ok(50000, {}, 0), false, '농가를 모름');
  assert.equal(ok(50000, {}, 1, true), false, '사람이 되돌린 입금');
  assert.equal(ok(0), false);
  assert.equal(ok(50000, {}, 1, false, false), false, '처음 보는 입금자는 한 번 사람이 확인');
});
test('시트 농가 이름 → 앱 농가: 하나로 정해질 때만 쓴다', () => {
  const ctx = makeEnv([rec('a', '2026-11-10', 50000), rec('x', '2026-11-10', 50000, { farmId: 'F2' }), rec('y', '2026-11-10', 50000, { farmId: 'F3', farm: '태양농장' })]);
  assert.deepEqual(run(ctx, "depFarmIds('태양농장')"), ['F3']);
  assert.equal(run(ctx, "depFarmIds('시험농장')").length, 2);
  assert.equal(run(ctx, "depFarmIds('미확인')").length, 0);
  assert.equal(run(ctx, "depFarmIds('확인필요(김민철 / 민철농장)')").length, 0);
  assert.equal(run(ctx, "depFarmIds('')").length, 0);
});
test('같은 입금은 두 번 반영되지 않는다 (수금 이력의 dep 표시)', () => {
  const ctx = makeEnv([rec('a', '2026-11-10', 50000, { paid: true, received: 50000, pays: [{ at: 't', amt: 50000, kind: 'cash', via: 'bank', dep: '7|2026-12-03 22:00|가상입금자|50000' }] })]);
  assert.equal(run(ctx, "depApplied('7|2026-12-03 22:00|가상입금자|50000')"), true);
  assert.equal(run(ctx, "depApplied('8|2026-12-03 22:05|가상입금자|50000')"), false);
});
test('앱 코드에 주소·코드가 박혀 있지 않다 (공개 저장소)', () => {
  assert.ok(!/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}/.test(html), '시트 웹앱 주소가 코드에 있음');
});
