// 입력 카드 저장 검수 반영 시험 (대상 기록·연수정·수금 잠금·저장 순서/실패·소 목록·감정일): node tests/cardsave.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const html = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
function between(start, end) {
  const a = html.indexOf(start), b = html.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `${start} ~ ${end} 를 찾지 못함`);
  return html.slice(a, b);
}
const line = (name) => { const h = html.split('\n').filter((l) => l.startsWith(`const ${name} =`)); assert.equal(h.length, 1, name); return h[0]; };
const src = ['dayGap', 'compareCowRecords'].map(line).join('\n') + '\n' + between('const ACTS =', 'function cardStatus(') + '\n' + between('function pregUpdate(', 'function setPreg(');
const ctx = {
  st: { batch: [] }, cowTag: (c) => c.mid + c.nine, pstate: () => null, isNewR: (r) => r.respMode === 'new', RESP_FEE: 100000,
  validDay: (t) => /^\d{4}-\d{2}-\d{2}$/.test(t || ''),
};
vm.createContext(ctx);
vm.runInContext(`${src}\nthis.api = { pregLocked, pregCardState, planPregCards, commitCardSave, pregUpdate, newCowRows, saveDayNote, saveSummary };`, ctx);
const api = ctx.api;

const TAG = '002111111111';
let n = 0;
const R = (o) => ({ id: `r${++n}`, tag: TAG, farmId: 'F1', date: '2026-12-01', created: '2026-12-01T09:00:00Z', preg: null, resp: false, price: 50000, paid: false, received: 0, discount: 0, ...o });
const card = (act, tag = TAG) => ({ mid: tag.slice(0, 3), nine: tag.slice(3), act });
const DAY = '2026-12-05';

test('1) 같은 소에 더 늦은 다른 농가 기록이 있으면 임신·공태 불가 (다른 농가 청구 방지)', () => {
  const recs = [R({ id: 'a', date: '2026-10-01' }), R({ id: 'b', farmId: 'F2', date: '2026-11-01' })];
  assert.match(api.pregCardState(TAG, 'F1', DAY, recs, 'Y').reason, /다른 농가/);
  assert.ok(api.pregCardState(TAG, 'F2', DAY, recs, 'Y').rec); // 옮겨 간 농가에서는 가능
  const plan = api.planPregCards([card('preg')], 'F1', DAY, recs);
  assert.equal(plan.items.length, 0); assert.equal(plan.problems.length, 1);
});
test('1) 확인창 줄에 대상 수정일·청구액 (책임수정 임신)', () => {
  const rec = R({ id: 'a', resp: true, price: 0, date: '2026-10-01' });
  const plan = api.planPregCards([card('preg')], 'F1', DAY, [rec]);
  assert.equal(plan.items[0].rec.id, 'a');
  const sum = api.saveSummary([card('preg')], () => rec, (c) => c.nine, () => ({ note: '수정일 2026-10-01 · 책임수정 청구 100000원' }));
  assert.match(sum.lines[0], /수정일 2026-10-01 · 책임수정 청구 100000원/);
  assert.equal(api.pregUpdate(rec, 'Y', 'x').price, 100000);
});
test('2) 연수정: 같은 발정에 이미 감정이 있으면 임신도 공태도 저장 불가 (미수 20만·임신 탭 잔류 방지)', () => {
  const recs = [R({ id: 'a', date: '2026-10-01', preg: 'Y', resp: true, price: 100000 }), R({ id: 'b', date: '2026-10-02', resp: true, price: 0 })];
  for (const act of ['preg', 'open']) {
    const plan = api.planPregCards([card(act)], 'F1', DAY, recs);
    assert.equal(plan.items.length, 0, act);
    assert.match(plan.problems[0].reason, /같은 발정에 이미 감정/);
  }
  // 막지 않았다면: 두 기록 모두 임신 → 미수 20만
  const both = [api.pregUpdate(recs[0], 'Y', 'x'), api.pregUpdate(recs[1], 'Y', 'x')];
  assert.equal(both.reduce((a, r) => a + r.price, 0), 200000);
  // 이틀 떨어진 기록은 같은 발정이 아님 → 가능
  const apart = [R({ id: 'a', date: '2026-10-01', preg: 'Y' }), R({ id: 'b', date: '2026-10-05' })];
  assert.ok(api.pregCardState(TAG, 'F1', DAY, apart, 'N').rec);
});
test('3) 수금·할인이 있는 감정은 바꾸지 못함, 같은 결과는 변경 없음(감정일 보존)', () => {
  for (const o of [{ paid: true }, { received: 1000 }, { discount: 1 }, { pays: [{ at: 'x', amt: 1, kind: 'cash' }] }]) {
    const recs = [R({ id: 'a', preg: 'Y', ...o })];
    assert.match(api.pregCardState(TAG, 'F1', DAY, recs, 'N').reason, /수금·할인/, JSON.stringify(o));
    const same = api.pregCardState(TAG, 'F1', DAY, recs, 'Y');
    assert.equal(same.same, true);
    assert.ok(same.rec);
  }
  const sumLine = api.saveSummary([card('preg')], () => ({ preg: 'Y' }), (c) => c.nine, () => ({ same: true, note: 'x' })).lines[0];
  assert.match(sumLine, /임신 \(변경 없음\)/);
  assert.ok(!/ · x/.test(sumLine));
});
test('5) 확인 뒤 재검사: 그사이 수금이 들어오면 서명이 달라짐', () => {
  const before = [R({ id: 'a', preg: 'Y' })];
  const after = [R({ id: 'a', preg: 'Y', paid: true, received: 50000 })];
  const sig = (recs) => api.planPregCards([card('preg')], 'F1', DAY, recs).items.map((x) => x.sig).join('|');
  assert.notEqual(sig(before), sig(after));
  assert.equal(sig(before), sig(before));
});
test('7) 방문일보다 뒤 날짜 수정 기록·잘못된 날짜는 대상이 될 수 없음', () => {
  assert.match(api.pregCardState(TAG, 'F1', DAY, [R({ date: '2026-12-09' })], 'Y').reason, /방문일보다/);
  assert.ok(!api.pregCardState(TAG, 'F1', DAY, [R({ date: 'bad' })], 'Y').rec);
  assert.ok(api.pregCardState(TAG, 'F1', DAY, [R({ date: DAY })], 'Y').rec);
  assert.ok(!api.pregCardState(TAG, 'F1', DAY, [R({ deleted: true })], 'Y').rec);
});
test('8) 입력 날짜가 오늘이 아니면 감정일 안내 글', () => {
  assert.match(api.saveDayNote('2026-12-03', '2026-12-05'), /저장 시각\(오늘\)/);
  assert.equal(api.saveDayNote('2026-12-05', '2026-12-05'), '');
});
test('6) 새 소 목록: 수정 카드로 저장한 소만 수정일(last)을 가짐', () => {
  const rows = api.newCowRows([card('hold', '002000000001'), card('ins', '002000000002')], new Set(['002000000002']), '2026-12-05');
  assert.equal(rows[0].last, undefined);
  assert.equal(rows[1].last, '2026-12-05');
});
// ---- 4) 저장 순서·실패 주입 ----
function store(initialHolds, { failHolds = false, failRecords = false, failRollback = false } = {}) {
  const s = { holds: initialHolds, recordWrites: 0, holdWrites: [] };
  return {
    s,
    writeHolds: (v) => { s.holdWrites.push(v); if (failHolds || (failRollback && s.holdWrites.length > 1)) return false; s.holds = v; return true; },
    writeRecords: () => { s.recordWrites++; return !failRecords; },
  };
}
const H = (id) => ({ id, tag: TAG });
test('4) 보류 저장 실패: 기록은 쓰지 않음', () => {
  const k = store([], { failHolds: true });
  const r = api.commitCardSave({ prevHolds: [], holdsBroken: false, addHolds: [H('h-1')], writeHolds: k.writeHolds, writeRecords: k.writeRecords });
  assert.equal(r.ok, false); assert.equal(k.s.recordWrites, 0); assert.equal(k.s.holds.length, 0);
});
test('4) 기록 저장 실패: 보류를 되돌림, 카드 유지(재시도 가능)', () => {
  const k = store([H('old')], { failRecords: true });
  const r = api.commitCardSave({ prevHolds: [H('old')], holdsBroken: false, addHolds: [H('h-1')], writeHolds: k.writeHolds, writeRecords: k.writeRecords });
  assert.equal(r.ok, false); assert.equal(JSON.stringify(k.s.holds.map((h) => h.id)), JSON.stringify(['old']));
});
test('4) 되돌리기까지 실패하면 알리고, 재시도하면 보류가 중복되지 않음', () => {
  const k = store([], { failRecords: true, failRollback: true });
  const r = api.commitCardSave({ prevHolds: [], holdsBroken: false, addHolds: [H('h-1')], writeHolds: k.writeHolds, writeRecords: k.writeRecords });
  assert.equal(r.ok, false); assert.equal(r.partial, true);
  assert.equal(JSON.stringify(k.s.holds.map((h) => h.id)), JSON.stringify(['h-1'])); // 남아 있음
  const k2 = store(k.s.holds);
  const again = api.commitCardSave({ prevHolds: k.s.holds, holdsBroken: false, addHolds: [H('h-1')], writeHolds: k2.writeHolds, writeRecords: k2.writeRecords });
  assert.equal(again.ok, true); assert.equal(JSON.stringify(k2.s.holds.map((h) => h.id)), JSON.stringify(['h-1'])); assert.equal(k2.s.holdWrites.length, 0);
});
test('4) 성공하면 보류와 기록이 한 번씩, 보류가 없으면 보류 쓰기 없음', () => {
  const k = store([]);
  assert.equal(api.commitCardSave({ prevHolds: [], holdsBroken: false, addHolds: [H('h-1')], writeHolds: k.writeHolds, writeRecords: k.writeRecords }).ok, true);
  assert.equal(k.s.holdWrites.length, 1); assert.equal(k.s.recordWrites, 1);
  const k2 = store([]);
  api.commitCardSave({ prevHolds: [], holdsBroken: false, addHolds: [], writeHolds: k2.writeHolds, writeRecords: k2.writeRecords });
  assert.equal(k2.s.holdWrites.length, 0);
});
test('10) 보류 자료가 깨져 있으면 덮어쓰지 않고 저장 중단', () => {
  const k = store([]);
  const r = api.commitCardSave({ prevHolds: [], holdsBroken: true, addHolds: [H('h-1')], writeHolds: k.writeHolds, writeRecords: k.writeRecords });
  assert.equal(r.ok, false); assert.equal(k.s.holdWrites.length, 0); assert.equal(k.s.recordWrites, 0);
});
