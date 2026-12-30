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
const groupSrc = html.slice(html.indexOf('const farmIdOk ='), html.indexOf('// ---------- 데이터 ----------'));
const src = groupSrc + "\n" + ['dayGap', 'compareCowRecords', 'crossesCalving', 'CALVED_GAP_DAY', 'otherSvcBefore', 'monthDay', 'ymd', 'memoBrief', 'kpnName'].map(line).join('\n') + '\n' + between('const ACTS =', 'function cardStatus(') + '\n' + between('function pregUpdate(', 'function setPreg(') + '\n' + between('function respSuggest(', 'const hasRespFee') + '\n' + between('function calvingOf(', 'function inseminationsBeforeCalving(') + '\n' + between('function presumedCalved(', 'function nextCowRound(') + '\n' + between('function holdState(', 'const holdsOf =');
const ctx = {
  extPregMap: () => ({}), validExt: (e) => !!e, extDay: (e) => e.svc, otherOf: () => null, otherServices: () => new Map(), extEffective: () => new Map(),
  FARMS: [], localStorage: { getItem: () => null },
  BYTAG: new Map(), st: { batch: [] }, cowTag: (c) => c.mid + c.nine, pstate: () => null, isNewR: (r) => r.respMode === 'new', RESP_FEE: 100000,
  validDay: (t) => /^\d{4}-\d{2}-\d{2}$/.test(t || ''),
  brokenKeys: new Set(), LS: { get: (k, d) => (ctx.__holds !== undefined ? ctx.__holds : d) }, records: () => ctx.__recs || [], $: () => ({ value: ctx.__day || '2026-12-05' }), today: () => '2026-12-05',
};
vm.createContext(ctx);
vm.runInContext(`${src}\nthis.api = { heatAnchor, laterJudged, pregSig, pregLocked, pregCardState, planPregCards, commitCardSave, pregUpdate, newCowRows, saveDayNote, saveSummary, priceDrift, dedupeCids, cardConflict, mergeHolds, undoHolds, removeHoldNow, respSuggest, holdState, prepareSave, reissueDeletedCids, restorableCards, memoOf, applyLegacyMemo, planMemoUpdates, holdsOfTag, holdBrief, holdFull, cardAct, savedPriceLabel, oldRespPriceLabel, ymd, memoBrief, kpnName };`, ctx);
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
test('3) 수금·할인이 있어도 감정은 바꿀 수 있음(2026-12-11 대표 결정), 같은 결과는 변경 없음(감정일 보존)', () => {
  for (const o of [{ paid: true }, { received: 1000 }, { discount: 1 }, { pays: [{ at: 'x', amt: 1, kind: 'cash' }] }]) {
    const recs = [R({ id: 'a', preg: 'Y', ...o })];
    const change = api.pregCardState(TAG, 'F1', DAY, recs, 'N');
    assert.ok(change.rec && !change.same, JSON.stringify(o));
    const same = api.pregCardState(TAG, 'F1', DAY, recs, 'Y');
    assert.equal(same.same, true);
    assert.ok(same.rec);
  }
  const sumLine = api.saveSummary([card('preg')], () => ({ preg: 'Y' }), (c) => c.nine, () => ({ same: true, note: 'x' })).lines[0];
  assert.match(sumLine, /임신 \(변경 없음\)/);
  assert.ok(!/ · x/.test(sumLine));
});
test('3-1) 수금된 옛 책임수정 임신을 공태·취소해도 받은 돈은 그대로, 청구 0원 · 다시 임신이면 완납 유지', () => {
  const paid = R({ id: 'a', resp: true, price: 100000, preg: 'Y', paid: true, received: 100000, paidAt: 'x', pays: [{ at: 'x', amt: 100000, kind: 'cash' }] });
  for (const v of ['N', null]) {
    const u = api.pregUpdate(paid, v, 'y');
    assert.equal(u.price, 0); assert.equal(u.received, 100000); assert.equal(u.pays.length, 1); assert.equal(u.paid, true); assert.equal(u.preg, v);
  }
  const back = api.pregUpdate(api.pregUpdate(paid, null, 'y'), 'Y', 'z');
  assert.equal(back.price, 100000); assert.equal(back.paid, true);
  // 일부만 받은 기록이 공태 → 임신으로 돌아오면 미수가 다시 생김
  const part = R({ id: 'b', resp: true, price: 0, preg: 'N', paid: true, received: 30000 });
  assert.equal(api.pregUpdate(part, 'Y', 'z').paid, false);
  // 일반 수정은 금액·수금 그대로
  const normal = R({ id: 'c', price: 50000, preg: 'Y', paid: true, received: 50000 });
  const nu = api.pregUpdate(normal, null, 'z');
  assert.equal(nu.price, 50000); assert.equal(nu.paid, true);
});
test('3-2) 연수정: 수금된 11/1 감정을 되돌린 뒤 임신을 다시 넣으면 11/2가 아니라 11/1에 (10만 원 이중 청구 방지)', () => {
  const a = R({ id: 'a', date: '2026-11-01', resp: true, price: 0, preg: null, paid: true, received: 100000 });
  const b = R({ id: 'b', date: '2026-11-02', resp: true, price: 0, preg: null });
  const s1 = api.pregCardState(TAG, 'F1', DAY, [a, b], 'Y');
  assert.equal(s1.rec.id, 'a');
  assert.equal(api.heatAnchor(b, [a, b]).anchor.id, 'a');
  const u = api.pregUpdate(s1.rec, 'Y', 'z');
  assert.equal(u.price, 100000); assert.equal(u.paid, true); // 미수 0
  // 공태도 같은 기록(감정·청구가 한 기록), 이틀 떨어진 기록·새 규칙 농가는 해당 없음
  assert.equal(api.pregCardState(TAG, 'F1', DAY, [a, b], 'N').rec.id, 'a');
  const c = R({ id: 'c', date: '2026-11-04', resp: true, price: 0 });
  assert.equal(api.heatAnchor(c, [a, c]).anchor.id, 'c');
  assert.equal(api.heatAnchor({ ...b, respMode: 'new' }, [a, { ...b, respMode: 'new' }]).anchor.id, 'a'); // 신·구 섞임: 옛 수금 기록 기준
  // 사이에 다른 농가 기록이 있으면 다른 발정
  assert.equal(api.heatAnchor(b, [a, b, R({ id: 'x', farmId: 'F2', date: '2026-11-02', created: '2026-11-02T07:00:00Z' })]).anchor.id, 'b');
  // 같은 날 B농가에서 먼저 수정하고 A로 옮겨 온 소: B가 A 두 기록 사이가 아니면 한 발정 (가늠 4차)
  const bFirst = R({ id: 'bf', farmId: 'F2', date: '2026-11-01', created: '2026-11-01T07:00:00Z' });
  assert.equal(api.heatAnchor(b, [a, b, bFirst]).anchor.id, 'a');
  // 같은 날 A → B → A: 가운데 B가 끼면 다른 발정
  const a2 = R({ id: 'a2', date: '2026-11-01', created: '2026-11-01T15:00:00Z', resp: true, price: 0 }), bMid = R({ id: 'bm', farmId: 'F2', date: '2026-11-01', created: '2026-11-01T12:00:00Z' });
  assert.equal(api.heatAnchor(a2, [{ ...a, created: '2026-11-01T09:00:00Z' }, a2, bMid]).anchor.id, 'a2');
  assert.equal(api.heatAnchor(a2, [{ ...a, created: '2026-11-01T09:00:00Z' }, a2]).anchor.id, 'a'); // B가 없으면 한 발정
  // 일반 수정끼리는 누른 기록 그대로
  const g1 = R({ id: 'g1', date: '2026-11-01', paid: true, received: 50000 }), g2 = R({ id: 'g2', date: '2026-11-02' });
  assert.equal(api.heatAnchor(g2, [g1, g2]).anchor.id, 'g2');
  // 11/2에 공태가 남아 있으면 11/1로 임신을 넣지 못함(감정이 두 기록에 갈리지 않게)
  assert.match(api.pregCardState(TAG, 'F1', DAY, [a, { ...b, preg: 'N' }], 'Y').reason, /이미 감정/);
  // 수금 붙은 기록이 둘이면(완납 + 할인만) 앱이 고르지 않음
  const d = R({ id: 'd', date: '2026-11-02', resp: true, price: 0, discount: 10000 });
  assert.match(api.pregCardState(TAG, 'F1', DAY, [a, d], 'Y').reason, /여러 건/);
});
test('3-3) 같은 소에 뒤 감정이 있으면 옛 감정 취소가 감정대기로 다시 열리지 않음', () => {
  const ctxPstate = ctx.pstate; ctx.pstate = () => 'R';
  ctx.BYTAG = new Map([[TAG, [{ id: 'a', date: '2026-11-01', preg: 'Y' }, { id: 'b', date: '2026-11-05', preg: 'Y' }]]]);
  assert.equal(api.pregUpdate(R({ id: 'a', date: '2026-11-01', preg: 'Y' }), null, 'z').pregReopened, false);
  ctx.BYTAG = new Map([[TAG, [{ id: 'a', date: '2026-11-01', preg: 'Y' }, { id: 'b', date: '2026-11-05', preg: null }]]]);
  assert.equal(api.pregUpdate(R({ id: 'a', date: '2026-11-01', preg: 'Y' }), null, 'z').pregReopened, true);
  // 하루 앞 연수정 기록의 감정도 '뒤 감정'으로 보고, 함께 지우는 기록(skip)은 빼고 본다
  ctx.BYTAG = new Map([[TAG, [{ id: 'a', date: '2026-11-01', preg: 'Y' }, { id: 'b', date: '2026-11-02', preg: null }]]]);
  const ra = R({ id: 'a', date: '2026-11-01', preg: 'Y' }), rb = R({ id: 'b', date: '2026-11-02' });
  ctx.__recs = [ra, rb];
  assert.equal(api.laterJudged(rb), true);
  assert.equal(api.laterJudged(rb, new Set(['a'])), false);
  // A(11/1 임신) → B(11/2) → A(11/3): 11/3 감정 취소는 11/1 감정에 가려지지 않음 (가늠 5차)
  const rB = R({ id: 'B', farmId: 'F2', date: '2026-11-02' }), rc = R({ id: 'c', date: '2026-11-03' });
  ctx.__recs = [ra, rB, rc];
  ctx.BYTAG = new Map([[TAG, [ra, rB, rc].map((x) => ({ id: x.id, date: x.date, preg: x.preg, farmId: x.farmId }))]]);
  assert.equal(api.laterJudged(rc), false);
  ctx.__recs = undefined; ctx.BYTAG = new Map(); ctx.pstate = ctxPstate;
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
// ---- 4) 저장 순서·실패 주입 (쓰는 순간 새로 읽음) ----
function store(initial, { failHolds = false, failRecords = false, failRollback = false, other = null } = {}) {
  const s = { holds: initial, recordWrites: 0, holdWrites: 0 };
  return {
    s,
    readHolds: () => ({ list: s.holds, broken: false }),
    writeHolds: (v) => { s.holdWrites++; if (failHolds || (failRollback && s.holdWrites > 1)) return false; s.holds = v; return true; },
    writeRecords: () => { s.recordWrites++; if (other) { s.holds = [...s.holds, other]; } return !failRecords; },
  };
}
const H = (id, note = 'x') => ({ id, tag: TAG, date: '2026-12-05', farmId: 'F1', note });
const ids = (arr) => JSON.stringify(arr.map((h) => h.id));
test('4) 보류 저장 실패: 기록은 쓰지 않음', () => {
  const k = store([], { failHolds: true });
  const r = api.commitCardSave({ readHolds: k.readHolds, addHolds: [H('h-1')], writeHolds: k.writeHolds, writeRecords: k.writeRecords });
  assert.equal(r.ok, false); assert.equal(k.s.recordWrites, 0); assert.equal(k.s.holds.length, 0);
});
test('4) 기록 저장 실패: 내가 넣은 보류만 되돌림, 카드 유지', () => {
  const k = store([H('old')], { failRecords: true });
  const r = api.commitCardSave({ readHolds: k.readHolds, addHolds: [H('h-1')], writeHolds: k.writeHolds, writeRecords: k.writeRecords });
  assert.equal(r.ok, false); assert.equal(ids(k.s.holds), '["old"]');
});
test('B) 롤백할 때 그사이 다른 탭이 넣은 보류는 보존', () => {
  const k = store([], { failRecords: true, other: H('other-tab') });
  const r = api.commitCardSave({ readHolds: k.readHolds, addHolds: [H('h-1')], writeHolds: k.writeHolds, writeRecords: k.writeRecords });
  assert.equal(r.ok, false); assert.equal(ids(k.s.holds), '["other-tab"]');
});
test('B) 저장은 쓰는 순간 새로 읽은 목록 위에 더함 (다른 탭 보류 유실 없음)', () => {
  const k = store([H('a')]);
  const stale = [H('a')]; // 화면이 들고 있던 옛 목록
  k.s.holds = [H('a'), H('b-from-other-tab')];
  api.commitCardSave({ readHolds: k.readHolds, addHolds: [H('h-1')], writeHolds: k.writeHolds, writeRecords: k.writeRecords });
  assert.equal(ids(k.s.holds), '["a","b-from-other-tab","h-1"]');
  assert.equal(stale.length, 1);
});
test('B) 삭제: confirm 뒤 새로 읽어 그 id만 지움 (그 사이 다른 탭이 넣은 B 보존)', () => {
  const k = store([H('A')]);
  k.s.holds = [H('A'), H('B')]; // 삭제 확인 중에 다른 쪽이 B를 추가
  const r = api.removeHoldNow('A', { readHolds: k.readHolds, writeHolds: k.writeHolds });
  assert.equal(r.ok, true); assert.equal(ids(k.s.holds), '["B"]');
  assert.equal(api.removeHoldNow('A', { readHolds: k.readHolds, writeHolds: k.writeHolds }).gone, true);
  const broken = { readHolds: () => ({ list: [], broken: true }), writeHolds: () => true };
  assert.equal(api.removeHoldNow('A', broken).ok, false);
});
test('4) 되돌리기까지 실패하면 알리고, 재시도하면 보류가 중복되지 않음', () => {
  const k = store([], { failRecords: true, failRollback: true });
  const r = api.commitCardSave({ readHolds: k.readHolds, addHolds: [H('h-1')], writeHolds: k.writeHolds, writeRecords: k.writeRecords });
  assert.equal(r.partial, true); assert.equal(ids(k.s.holds), '["h-1"]');
  const k2 = store(k.s.holds);
  const again = api.commitCardSave({ readHolds: k2.readHolds, addHolds: [H('h-1')], writeHolds: k2.writeHolds, writeRecords: k2.writeRecords });
  assert.equal(again.ok, true); assert.equal(ids(k2.s.holds), '["h-1"]'); assert.equal(k2.s.holdWrites, 0);
});
test('4) 성공: 보류 1번·기록 1번, 보류가 없으면 보류 쓰기 없음', () => {
  const k = store([]);
  assert.equal(api.commitCardSave({ readHolds: k.readHolds, addHolds: [H('h-1')], writeHolds: k.writeHolds, writeRecords: k.writeRecords }).ok, true);
  assert.equal(k.s.holdWrites, 1); assert.equal(k.s.recordWrites, 1);
  const k2 = store([]);
  api.commitCardSave({ readHolds: k2.readHolds, addHolds: [], writeHolds: k2.writeHolds, writeRecords: k2.writeRecords });
  assert.equal(k2.s.holdWrites, 0);
});
test('10) 보류 자료가 깨져 있으면 덮어쓰지 않고 저장 중단', () => {
  const k = store([]); k.readHolds = () => ({ list: [], broken: true });
  const r = api.commitCardSave({ readHolds: k.readHolds, addHolds: [H('h-1')], writeHolds: k.writeHolds, writeRecords: k.writeRecords });
  assert.equal(r.ok, false); assert.equal(k.s.holdWrites, 0); assert.equal(k.s.recordWrites, 0);
});
test('C) 이미 저장된 h-cid: 같으면 건너뜀, 소견을 고쳤으면 갱신, 롤백하면 옛 소견 복원', () => {
  const m = api.mergeHolds([H('h-1', '낭종')], [H('h-1', '낭종'), H('h-2', 'b')]);
  assert.equal(JSON.stringify(m.added), '["h-2"]'); assert.equal(m.replaced.size, 0);
  const k = store([H('h-1', '낭종')], { failRecords: true });
  const r = api.commitCardSave({ readHolds: k.readHolds, addHolds: [H('h-1', '난소정지')], writeHolds: k.writeHolds, writeRecords: k.writeRecords });
  assert.equal(r.ok, false); assert.equal(k.s.holds[0].note, '낭종');
  const k2 = store([H('h-1', '낭종')]);
  api.commitCardSave({ readHolds: k2.readHolds, addHolds: [H('h-1', '난소정지')], writeHolds: k2.writeHolds, writeRecords: k2.writeRecords });
  assert.equal(k2.s.holds[0].note, '난소정지');
});
test('C) 한 배치 안 cid 중복은 새 cid, r-cid 기록이 다른 내용이면 충돌', () => {
  const batch = [{ mid: '002', nine: '111111111', kpn: 'KPN1', cid: 'x' }, { mid: '002', nine: '222222222', kpn: 'KPN1', cid: 'x' }, { mid: '002', nine: '333333333', kpn: 'KPN1' }];
  let k = 0; api.dedupeCids(batch, () => 'new' + ++k);
  assert.equal(JSON.stringify(batch.map((c) => c.cid)), '["x","new1","new2"]');
  const rec = { id: 'r-x', tag: '002111111111', farmId: 'F1', date: DAY, kpn: 'KPN1' };
  assert.equal(api.cardConflict(batch, [rec], 'F1', DAY), null);
  assert.equal(api.cardConflict(batch, [{ ...rec, kpn: 'KPN9' }], 'F1', DAY)?.cid, 'x');
  assert.equal(api.cardConflict(batch, [{ ...rec, tag: '002999999999' }], 'F1', DAY)?.cid, 'x');
});
test('F) 보류 자료에 손상 항목이 있어도 표시용 목록은 걸러내고 원본은 그대로', () => {
  ctx.__holds = [{ date: '2026-12-05' }, null, 7, H('ok'), { ...H('bad-date'), date: 'zz' }];
  const hs = api.holdState();
  assert.equal(hs.list.length, 5); assert.equal(ids(hs.valid), '["ok"]'); assert.equal(hs.broken, false);
  ctx.__holds = { not: 'array' };
  const hb = api.holdState();
  assert.equal(hb.broken, true); assert.equal(hb.valid.length, 0);
  ctx.__holds = undefined;
});
// ---- A) 확인 뒤 오청구 ----
test('A) 수정: confirm 사이 다른 탭이 같은 소의 미감정 기록을 넣으면 첫 수정→재수정으로 바뀜을 잡아냄', () => {
  ctx.st.farm = { id: 'F1', name: '책임농장' }; ctx.st.cow = { mid: '002', nine: '111111111' };
  ctx.respNames = () => ['책임농장']; ctx.LS.get = (k, d) => (k === 'holds' ? d : d);
  ctx.__recs = []; ctx.__day = '2026-12-05';
  const before = { ...api.respSuggest(), fee: 120000 };
  assert.equal(before.v, 'RF');
  ctx.__recs = [{ id: 'x', resp: true, farmId: 'F1', tag: '002111111111', date: '2026-11-10', preg: null, created: '2026-11-10T09:00:00Z' }];
  const after = { ...api.respSuggest(), fee: 120000 };
  assert.equal(after.v, 'RN');
  assert.equal(api.priceDrift({ v: before.v, fee: before.fee }, after), true);
  assert.equal(api.priceDrift({ v: 'RN', fee: 0 }, { v: 'RN', fee: 120000 }), false);
  ctx.__recs = [];
});
test('A) 감정: respMode·청구 방식이 확인 뒤 바뀌면 서명이 달라짐 (10만 원 안내 후 0원 저장 방지)', () => {
  const rec = R({ id: 'a', resp: true, price: 0 });
  const sig = (isNew) => { ctx.isNewR = () => isNew; return api.planPregCards([card('preg')], 'F1', DAY, [rec]).items[0].sig; };
  const was = ctx.isNewR;
  assert.notEqual(sig(false), sig(true));
  assert.notEqual(api.planPregCards([card('preg')], 'F1', DAY, [rec]).items[0].sig, api.planPregCards([card('preg')], 'F1', DAY, [{ ...rec, respMode: 'new' }]).items[0].sig);
  ctx.isNewR = was;
});
// ---- 3차 ----
test('1) 분만 뒤 미감정 수정은 분만 앞 발정의 임신 때문에 카드 감정이 막히지 않음', () => {
  const recs = [R({ id: 'a', date: '2026-10-17', preg: 'Y' }), R({ id: 'b', date: '2026-10-18' })];
  const realCalvingOf = ctx.calvingOf;
  ctx.calvingOf = () => null;
  assert.match(api.pregCardState(TAG, 'F1', DAY, recs, 'Y').reason, /같은 발정/); // 분만 기록이 없으면 연수정으로 봄
  ctx.calvingOf = () => '2026-10-18';
  assert.equal(api.pregCardState(TAG, 'F1', DAY, recs, 'Y').rec.id, 'b');
  assert.ok(api.planPregCards([card('open')], 'F1', DAY, recs).items.length === 1);
  ctx.calvingOf = realCalvingOf;
});
test('3) 재시도 id: [수정, 보류] 기록·롤백 모두 실패 → 재시작(초안 복구) → 재저장해도 보류 1건', () => {
  const insCard = { mid: '002', nine: '111111111', kpn: 'KPN1', act: 'ins', cid: '' }, holdCard = { mid: '002', nine: '222222222', act: 'hold', note: '낭종', cid: '' };
  const batch = [insCard, holdCard];
  let n = 0, draft = null;
  assert.equal(api.prepareSave(batch, () => 'cid' + ++n, () => { draft = JSON.parse(JSON.stringify(batch)); return true; }), true);
  assert.ok(draft.every((c) => c.cid)); // 초안에 먼저 확정
  const rowOf = (c) => ({ id: 'h-' + c.cid, tag: c.mid + c.nine, date: DAY, farmId: 'F1', note: c.note });
  const k = store([], { failRecords: true, failRollback: true });
  const r1 = api.commitCardSave({ readHolds: k.readHolds, addHolds: [rowOf(holdCard)], writeHolds: k.writeHolds, writeRecords: k.writeRecords });
  assert.equal(r1.partial, true);
  // 앱 재시작: 초안에서 카드 복구 (기록은 없고 보류만 남음)
  const restored = api.restorableCards(draft, { recs: [], holds: k.s.holds, farmId: 'F1', day: DAY });
  assert.equal(restored.length, 1); assert.equal(restored[0].act, 'ins'); // 같은 보류는 이미 저장돼 빠짐
  // 소견을 고쳤다면 갱신 대상으로 복구
  const edited = JSON.parse(JSON.stringify(draft)); edited[1].note = '난소정지';
  const back = api.restorableCards(edited, { recs: [], holds: k.s.holds, farmId: 'F1', day: DAY });
  assert.equal(back.length, 2);
  const k2 = store(k.s.holds);
  api.commitCardSave({ readHolds: k2.readHolds, addHolds: [rowOf(back[1])], writeHolds: k2.writeHolds, writeRecords: k2.writeRecords });
  assert.equal(k2.s.holds.length, 1); assert.equal(k2.s.holds[0].note, '난소정지');
  // 재시작 없이 그냥 재저장해도 1건
  const k3 = store(k.s.holds);
  api.commitCardSave({ readHolds: k3.readHolds, addHolds: [rowOf(holdCard)], writeHolds: k3.writeHolds, writeRecords: k3.writeRecords });
  assert.equal(k3.s.holds.length, 1);
});
test('3) 초안을 쓰지 못하면 저장을 시작하지 않음', () => {
  assert.equal(api.prepareSave([{ cid: 'a' }], () => 'n', () => false), false);
});
// ---- 카드 메모·보류 이력 ----
test('보류 이력: 최근 1건을 M/D + 소견 앞 10자로 짧게, 이력 없으면 없음, 손상 항목은 건너뜀', () => {
  const valid = [{ ...H('a', '낭종'), date: '2026-12-04', created: '2026-12-04T09:00:00Z' }, { ...H('b', '난소정지'), date: '2026-12-01', created: '2026-12-01T09:00:00Z' }, { ...H('c', 'x'), tag: '002999999999' }];
  const list = api.holdsOfTag(valid, TAG);
  assert.equal(list.length, 2); assert.equal(list[0].id, 'a');
  assert.equal(api.holdBrief(list[0]), '보류 12/4 낭종');
  assert.equal(api.holdsOfTag(valid, '002000000000').length, 0);
  // 손상 항목({date만}, null)은 holdState().valid 가 이미 걸러냄
  ctx.LS.get = (k, d) => (ctx.__holds !== undefined ? ctx.__holds : d);
  ctx.__holds = [{ date: '2026-12-05' }, null, valid[0]];
  assert.equal(ids(api.holdState().valid), '["a"]');
  ctx.__holds = undefined;
});
test('보류 이력: 긴 소견은 10자에서 말줄임, 전체는 title용 문자열로', () => {
  const h = { ...H('a', '왼쪽 난소 낭종 의심되어 다음 방문에 재검진'), date: '2026-12-04' };
  assert.equal(api.holdBrief(h), '보류 12/4 왼쪽 난소 낭종 의…');
  assert.equal(api.holdFull([h, { ...H('b', '난소정지'), date: '2026-11-20' }]), '12/4 왼쪽 난소 낭종 의심되어 다음 방문에 재검진 / 11/20 난소정지');
});
test('카드 메모: 수정 카드만 각자 메모, 비움, 옛 공용 메모는 메모가 빈 수정 카드로', () => {
  assert.equal(api.memoOf({ memo: '  내일 재방문 ' }), '내일 재방문');
  assert.equal(api.memoOf({}), '');
  const cards = [{ mid: '002', nine: '1', act: 'ins', memo: '' }, { mid: '002', nine: '2', act: 'ins', memo: '카드2' }, { mid: '002', nine: '3', act: 'hold', note: 'x' }, { mid: '002', nine: '4' }];
  api.applyLegacyMemo(cards, ' 옛 공용 ');
  assert.equal(cards[0].memo, '옛 공용'); assert.equal(cards[1].memo, '카드2'); assert.equal(cards[2].memo, undefined); assert.equal(cards[3].memo, '옛 공용'); // act 없는 옛 카드는 수정
  api.applyLegacyMemo(cards, ''); assert.equal(cards[1].memo, '카드2');
});
test('카드 메모: 이미 저장된 r-cid 기록과 메모만 다르면 충돌이 아니라 갱신, 메모를 비우면 빈 값으로', () => {
  const c = { mid: '002', nine: '111111111', kpn: 'KPN1', act: 'ins', cid: 'x', memo: '새 메모' };
  const rec = { id: 'r-x', tag: '002111111111', farmId: 'F1', date: DAY, kpn: 'KPN1', memo: '옛 메모' };
  assert.equal(api.cardConflict([c], [rec], 'F1', DAY), null);
  const up = api.planMemoUpdates([c], [rec], 'F1', DAY);
  assert.equal(up.get('r-x').memo, '새 메모'); assert.equal(up.get('r-x').synced, false);
  assert.equal(api.planMemoUpdates([{ ...c, memo: '' }], [rec], 'F1', DAY).get('r-x').memo, '');
  assert.equal(api.planMemoUpdates([{ ...c, memo: '옛 메모' }], [rec], 'F1', DAY).size, 0);
  // 초안 복구: 메모가 달라졌으면 카드를 살려 갱신
  assert.equal(api.restorableCards([c], { recs: [rec], holds: [], farmId: 'F1', day: DAY }).length, 1);
  assert.equal(api.restorableCards([{ ...c, memo: '옛 메모' }], { recs: [rec], holds: [], farmId: 'F1', day: DAY }).length, 0);
});
test('지운 기록의 r-cid 는 다시 쓰지 않음: 카드에 새 cid, 지운 기록(수금·감정)은 불변', () => {
  const dead = { id: 'r-x', tag: '002111111111', farmId: 'F1', date: DAY, kpn: 'KPN1', memo: '옛', deleted: true, preg: 'Y', price: 110000, received: 95000 };
  const before = JSON.stringify(dead);
  const live = [], all = [dead];
  const batch = [{ mid: '002', nine: '111111111', kpn: 'KPN1', act: 'ins', cid: 'x', memo: '새 메모' }, { mid: '002', nine: '222222222', kpn: 'KPN1', act: 'ins', cid: 'y' }];
  let n = 0, drafted = 0;
  assert.equal(api.prepareSave(batch, () => 'new' + (++n), () => { drafted++; return true; }, all), true);
  assert.equal(drafted, 1); assert.notEqual(batch[0].cid, 'x'); assert.equal(batch[1].cid, 'y');
  // 새 cid 는 지운 기록과 겹치지 않아 충돌·갱신 대상이 아니고 새 기록으로 저장됨
  assert.equal(api.cardConflict(batch, live, 'F1', DAY), null);
  assert.equal(api.planMemoUpdates(batch, live, 'F1', DAY).size, 0);
  assert.equal(JSON.stringify(dead), before);
  assert.equal(api.reissueDeletedCids(batch, all, () => 'zz'), 0);
  // 지우지 않은 기록의 cid 는 그대로 (같은 카드 재시도)
  const keep = [{ mid: '002', nine: '1', act: 'ins', cid: 'k' }];
  assert.equal(api.reissueDeletedCids(keep, [{ id: 'r-k', deleted: false }], () => 'zz'), 0); assert.equal(keep[0].cid, 'k');
});
test('옛 공용 메모 이전을 먼저 하고 저장본과 비교: 저장된 카드는 빠지고 안 저장된 카드는 메모를 받아 복구', () => {
  const M = '옛 공용';
  const a = { mid: '002', nine: '111111111', kpn: 'KPN1', act: 'ins', cid: 'a', memo: '' };
  const b = { mid: '002', nine: '222222222', kpn: 'KPN1', act: 'ins', cid: 'b', memo: '' };
  const rec = { id: 'r-a', tag: '002111111111', farmId: 'F1', date: DAY, kpn: 'KPN1', memo: M };
  const cards = api.applyLegacyMemo([a, b], M);
  const out = api.restorableCards(cards, { recs: [rec], holds: [], farmId: 'F1', day: DAY });
  assert.deepEqual(out.map((c) => c.cid), ['b']); assert.equal(out[0].memo, M);
});
test('지운 기록 초안 → 확인 취소 → 되살리기 → 재저장: 원래 id로 되돌려 기존 기록으로 처리, 활성 중복 없음', () => {
  const rec = (o) => ({ id: 'r-x', tag: '002111111111', farmId: 'F1', date: DAY, kpn: 'KPN1', memo: '옛', preg: 'Y', price: 110000, received: 95000, ...o });
  const card = { mid: '002', nine: '111111111', kpn: 'KPN1', act: 'ins', cid: 'x', memo: '새 메모' };
  let n = 0; const gen = () => 'new' + (++n);
  // 1) 지워진 상태에서 저장 시도 → 새 cid, 원래 id는 초안에 보존
  const dead = rec({ deleted: true });
  assert.equal(api.reissueDeletedCids([card], [dead], gen), 1);
  assert.equal(card.cid, 'new1'); assert.equal(card.prevCid, 'x');
  // 2) 확인 취소 뒤에도 아직 지워져 있으면 그대로 (새 cid 유지, 다시 바뀌지 않음)
  assert.equal(api.reissueDeletedCids([card], [dead], gen), 0); assert.equal(card.cid, 'new1');
  // 3) 목록에서 되살림 → 원래 id로 되돌림: 새 기록이 아니라 기존 기록의 메모 갱신
  const revived = rec({});
  assert.equal(api.reissueDeletedCids([card], [revived], gen), 1);
  assert.equal(card.cid, 'x'); assert.equal('prevCid' in card, false);
  assert.equal(api.cardConflict([card], [revived], 'F1', DAY), null);
  const up = api.planMemoUpdates([card], [revived], 'F1', DAY);
  assert.equal(up.get('r-x').memo, '새 메모'); assert.equal(up.get('r-x').received, 95000);
  const live = [revived];
  const haveIds = new Set(live.map((r) => r.id));
  assert.equal([card].filter((c) => !haveIds.has('r-' + c.cid)).length, 0); // 새로 만들 기록 없음 → 활성 2건 안 됨
  // 4) 되살린 뒤 다시 지우면 다시 새 cid
  assert.equal(api.reissueDeletedCids([card], [dead], gen), 1); assert.equal(card.cid, 'new2'); assert.equal(card.prevCid, 'x');
  // 5) 이미 새 cid로 저장된 기록이 있으면 되돌리지 않음
  assert.equal(api.reissueDeletedCids([card], [revived, { id: 'r-new2', deleted: false }], gen), 0); assert.equal(card.cid, 'new2');
});
test('카드 전회차 줄 글자: 최근 수정일 yy.m.d, 메모 이력 요약', () => {
  assert.equal(api.ymd('2026-11-09'), '26.11.9'); assert.equal(api.ymd('2026-12-25'), '26.12.25'); assert.equal(api.ymd('x'), '');
  assert.equal(api.memoBrief(''), ''); assert.equal(api.memoBrief('  짧은 메모 '), '메모 짧은 메모');
  assert.equal(api.memoBrief('재방문 때 확인할 것입니다'), '메모 재방문 때 확인…');
  assert.equal(api.kpnName('1741'), 'KPN1741');
});
test('저장 확인창: 수정 카드 줄에 청구액(책임 첫 수정 등)이 같이 보임', () => {
  const batch = [{ mid: '002', nine: '1', act: 'ins', kpn: 'KPN9', cid: 'a' }, { mid: '002', nine: '2', act: 'ins', kpn: 'KPN8', semenBy: 'farm', cid: 'b' }];
  const s = api.saveSummary(batch, () => null, (c) => c.nine, (c) => ({ price: c.nine === '1' ? '책임 첫 수정 120,000원' : '책임 재수정 0원 · 이유' }));
  assert.match(s.lines[0], /수정 KPN9 · 책임 첫 수정 120,000원$/);
  assert.match(s.lines[1], /\(농가 정액\) · 책임 재수정 0원/);
});
test('금액 표시: 저장된 기록은 그 기록의 실제 금액, 옛 책임수정은 현재 0원+청구 조건', () => {
  assert.equal(api.savedPriceLabel({ price: 120000, resp: true }), '저장된 기록 · 120,000원 (책임수정)');
  assert.equal(api.savedPriceLabel({ price: 60000, resp: false }), '저장된 기록 · 60,000원');
  assert.equal(api.savedPriceLabel({ price: 0, resp: true }), '저장된 기록 · 0원 (책임수정)');
  assert.equal(api.oldRespPriceLabel(100000, '시작일 전'), '책임수정 · 현재 0원 · 임신 확인 시 100,000원 (시작일 전)');
  assert.equal(api.oldRespPriceLabel(100000, ''), '책임수정 · 현재 0원 · 임신 확인 시 100,000원');
});

test('책임수정 첫 수정/재수정: 300일 분만 추정·분만 기록이면 첫 수정, 공태·299일·타사 수정이면 재수정 (2026-12-30)', () => {
  const keep = { farm: ctx.st.farm, cow: ctx.st.cow, recs: ctx.__recs, day: ctx.__day, get: ctx.LS.get, other: ctx.otherServices, ext: ctx.extPregMap };
  ctx.st.farm = { id: 'F1', name: '책임농장' }; ctx.st.cow = { mid: '002', nine: '111111111' };
  let calvings = {}; ctx.LS.get = (k, def) => (k === 'calvings' ? calvings : def);
  const go = (day, ...recs) => { ctx.__day = day; ctx.__recs = recs.map((r) => R({ resp: true, created: r.date + 'T09:00:00Z', ...r })); return api.respSuggest(); };
  assert.equal(go('2026-10-28', { date: '2026-01-01' }).v, 'RF');
  assert.match(go('2026-10-28', { date: '2026-01-01' }).why, /300일 · 분만한 것으로 봄/);
  assert.equal(go('2026-10-27', { date: '2026-01-01' }).v, 'RN');
  assert.equal(go('2026-10-28', { date: '2026-01-01', preg: 'N' }).v, 'RN');
  // 분만 추정 뒤 이미 책임 첫 수정을 했으면 다음은 재수정 (두 번 청구하지 않음)
  assert.equal(go('2026-11-18', { date: '2026-01-01' }, { date: '2026-10-28' }).v, 'RN');
  // 책임수정이 아닌 수정이 끼어 있으면 그것까지 이어서 간격을 본다
  assert.equal(go('2026-10-28', { date: '2026-01-01' }, { date: '2026-06-01', resp: false }).v, 'RN');
  assert.equal(go('2026-11-18', { date: '2026-01-01' }, { date: '2026-10-28', resp: false }).v, 'RF');
  ctx.otherServices = () => new Map([['002111111111', { d: '2026-06-01' }]]);
  assert.equal(go('2026-10-28', { date: '2026-01-01' }).v, 'RN');
  ctx.otherServices = keep.other;
  // 검수 반영: 빠진 연수정 첫날을 뒤늦게 넣어도 두 번 청구하지 않음
  assert.equal(go('2026-10-28', { date: '2026-01-01' }, { date: '2026-10-29', price: 120000 }).v, 'RN');
  assert.equal(go('2026-10-27', { date: '2026-10-29', price: 120000 }).v, 'RF');
  assert.equal(go('2026-10-28', { date: '2026-01-01' }, { date: '2026-10-29', price: 0, respMode: 'new' }, { date: '2026-10-30', price: 120000, respMode: 'new' }).v, 'RN');
  // 연수정 0원만 남아 있고 청구한 첫날을 지웠다 다시 넣으면 첫 수정
  assert.equal(go('2026-10-28', { date: '2026-10-29', price: 0, respMode: 'new' }).v, 'RF');
  // 타사 수정이 있던 소의 연수정을 거꾸로 넣어도 재수정, 타사 수정에서 300일이 지났으면(우리 앞 수정이 공태여도) 첫 수정
  assert.equal(go('2026-10-20', { date: '2026-01-01' }, { date: '2026-11-15', otherSvc: '2026-06-01', respMode: 'new', price: 0 }).v, 'RN');
  assert.equal(go('2026-10-28', { date: '2025-01-01', preg: 'N' }, { date: '2026-10-28', otherSvc: '2025-02-01', resp: false }).v, 'RF');
  // 일반 수정 뒤 처음 하는 책임수정은 앞 수정이 공태여도 첫 수정 (청구를 0원으로 바꾸지 않음)
  assert.equal(go('2026-10-28', { date: '2026-01-01', resp: false, preg: 'N' }).v, 'RF');
  assert.equal(go('2026-01-03', { date: '2026-01-01', preg: 'Y', price: 120000 }, { date: '2026-01-02' }).v, 'RN'); // 같은 발정에 다시 청구하지 않음
  // 연수정 첫날에만 임신 확인이 있어도 지난 산차
  assert.equal(go('2026-11-01', { date: '2026-01-01', preg: 'Y' }, { date: '2026-01-02' }).v, 'RF');
  // 우리 수정일을 적은 타사 공태 감정도 그 수정의 공태
  ctx.extPregMap = () => ({ x: { tag: '002111111111', result: 'N', svc: '2026-01-01', at: '2026-06-01T00:00:00Z' } });
  assert.equal(go('2026-10-28', { date: '2026-01-01' }).v, 'RN');
  ctx.extPregMap = keep.ext;
  calvings = { '002111111111': '2026-10-05' };
  assert.equal(go('2026-10-20', { date: '2026-01-01' }).v, 'RF');
  Object.assign(ctx, { __recs: keep.recs, __day: keep.day, otherServices: keep.other }); ctx.LS.get = keep.get; ctx.st.farm = keep.farm; ctx.st.cow = keep.cow;
});

test('저장 뒤 공태였음: 앞선 책임수정이 있을 때만 0원으로, 뒤에 이어진 연수정 0원은 근거가 아님 (3차 검수)', () => {
  const f = html.replace(/\r\n/g, '\n').match(/function toZeroResp\([\s\S]*?\n\}/)[0];
  const run = (...recs) => {
    const c = vm.createContext({ LS: { get: (k, d) => d }, extPregMap: () => ({}), validExt: () => true, extDay: (e) => e.svc, today: () => '2026-12-30', validDay: (d) => !!d, sameGroup: (a, b) => a === b,
      won: String, fmtTag: (a, b) => a + b, pregLocked: (r) => r.received > 0, confirm: () => true, toast: (m) => { c.msg = m; }, renderList() {}, renderUnpaid() {}, sync() {}, saveRecords: (x) => { c.recs = x; return true; }, calvingOf: () => null });
    c.recs = recs.map((r, i) => ({ id: 'r' + i, tag: '002111111111', farm: '가', farmId: 'F1', resp: true, price: 0, created: r.date + 'T09:00:0' + i, ...r }));
    vm.runInContext(['dayGap', 'compareCowRecords', 'crossesCalving', 'CALVED_GAP_DAY'].map(line).join('\n') + '\n' + between('function respJudge(', 'const hasRespFee') + '\n' + between('function presumedCalved(', 'function nextCowRound(') + '\nconst records = () => recs;\n' + f + "\ntoZeroResp('r1');", c);
    return c.recs[1].price;
  };
  const first = { date: '2026-10-28', price: 120000 };
  assert.equal(run({ date: '2026-01-01', resp: false, preg: 'N' }, first), 120000);
  assert.equal(run({ date: '2026-01-01', resp: false, preg: 'N' }, first, { date: '2026-10-29' }), 120000);
  assert.equal(run({ date: '2026-01-01', resp: false, preg: 'N' }, first, { date: '2026-10-28' }), 120000);
  assert.equal(run({ date: '2026-01-01', preg: 'N' }, first, { date: '2026-10-29' }), 0);
  assert.equal(run({ date: '2026-01-01', preg: 'N' }, { ...first, received: 1000 }), 120000);
});
