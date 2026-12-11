// 입력 카드 결과 선택 자동 시험: node tests/cards.test.mjs
// index.html 의 실제 코드를 잘라 vm 에서 평가한다 (함수를 복사해 두지 않음).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const html = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
function between(start, end) {
  const a = html.indexOf(start), b = html.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `index.html 에서 ${start} ~ ${end} 를 찾지 못함`);
  return html.slice(a, b);
}
const cardSrc = between('const ACTS =', 'function cardStatus(');
const pregSrc = between('function pregUpdate(', 'function setPreg(');

function env({ batch = [], pstate = () => null, isNewR = () => false } = {}) {
  const ctx = { crossesCalving: (b, a, c) => !!c && b < c && a >= c, dayGap: (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5), BYTAG: new Map(), st: { batch }, cowTag: (c) => c.mid + c.nine, pstate, isNewR, RESP_FEE: 100000 };
  vm.createContext(ctx);
  vm.runInContext(`${cardSrc}\n${pregSrc}\nthis.api = { ACTS, cardAct, insCards, cardOk, cardCounts, saveSummary, pregUpdate };`, ctx);
  return { api: ctx.api, ctx };
}
const cow = (n, o = {}) => ({ mid: '002', nine: String(n).padStart(9, '0'), ...o });

test('cardAct: act 없는 옛 카드·초안은 수정, 빈 문자열은 미선택, 모르는 값은 수정', () => {
  const { api } = env();
  assert.equal(api.cardAct(cow(1)), 'ins');
  assert.equal(api.cardAct(cow(1, { act: '' })), '');
  for (const a of ['ins', 'preg', 'open', 'hold']) assert.equal(api.cardAct(cow(1, { act: a })), a);
  assert.equal(api.cardAct(cow(1, { act: 'zzz' })), 'ins');
});
test('insCards: 수정 카드만', () => {
  const batch = [cow(1), cow(2, { act: 'preg' }), cow(3, { act: 'ins' }), cow(4, { act: '' })];
  assert.deepEqual(env({ batch }).api.insCards().map((c) => c.nine), [batch[0].nine, batch[2].nine]);
});
test('cardOk: 수정=정액, 보류=소견, 임신·공태=대상 기록, 미선택=불가', () => {
  const { api } = env();
  assert.equal(api.cardOk(cow(1, { kpn: 'KPN1' }), false), true);
  assert.equal(api.cardOk(cow(1), false), false);
  assert.equal(api.cardOk(cow(1, { act: 'hold', note: ' ' }), false), false);
  assert.equal(api.cardOk(cow(1, { act: 'hold', note: '낭종' }), false), true);
  assert.equal(api.cardOk(cow(1, { act: 'preg' }), false), false);
  assert.equal(api.cardOk(cow(1, { act: 'open' }), { id: 'r' }), true);
  assert.equal(api.cardOk(cow(1, { act: '' }), true), false);
});
test('saveSummary: 5두 시나리오 (임신1·공태1·수정2·보류1)', () => {
  const batch = [cow(1, { act: 'preg' }), cow(2, { act: 'open' }), cow(3, { kpn: 'KPN9' }), cow(4, { kpn: 'KPN8', semenBy: 'farm' }), cow(5, { act: 'hold', note: '낭종' })];
  const { api } = env({ batch });
  const lasts = { [batch[1].mid + batch[1].nine]: { preg: 'Y' } };
  const s = api.saveSummary(batch, (t) => lasts[t], (c) => c.nine);
  assert.deepEqual({ ...s.counts }, { ins: 2, preg: 1, open: 1, hold: 1 });
  assert.equal(s.head, '수정 2 · 임신 1 · 공태 1 · 보류 1');
  assert.equal(s.lines.length, 5);
  assert.match(s.lines[1], /공태 \(기존 임신→공태\)/);
  assert.match(s.lines[2], /수정 KPN9$/);
  assert.match(s.lines[3], /\(농가 정액\)/);
  assert.match(s.lines[4], /보류: 낭종/);
  assert.ok(s.text.startsWith(s.head));
});
test('pregUpdate: 임신/공태 반영, 일반 농가 금액은 그대로', () => {
  const { api } = env();
  const r = { id: 'a', tag: 't', preg: null, price: 50000, resp: false };
  const y = api.pregUpdate(r, 'Y', '2026-12-05T01:00:00Z');
  assert.equal(y.preg, 'Y'); assert.equal(y.pregAt, '2026-12-05T01:00:00Z'); assert.equal(y.synced, false); assert.equal(y.price, 50000);
  const n = api.pregUpdate(r, 'N', 'x');
  assert.equal(n.preg, 'N'); assert.equal(n.pregReopened, false);
});
test('pregUpdate: 옛 규칙 책임수정은 임신 10만원, 공태 0원', () => {
  const { api } = env();
  const r = { id: 'a', tag: 't', preg: null, price: 0, resp: true };
  assert.equal(api.pregUpdate(r, 'Y', 'x').price, 100000);
  assert.equal(api.pregUpdate({ ...r, price: 100000 }, 'N', 'x').price, 0);
});
test('pregUpdate: 새 규칙 책임수정은 금액을 바꾸지 않음', () => {
  const { api } = env({ isNewR: () => true });
  assert.equal(api.pregUpdate({ id: 'a', preg: null, price: 120000, resp: true }, 'N', 'x').price, 120000);
});
test('pregUpdate: 취소(null)는 감정대기로 되돌리고 pregAt 비움', () => {
  const { api } = env({ pstate: () => 'R' });
  const c = api.pregUpdate({ id: 'a', preg: 'Y', pregAt: 'x' }, null, 'y');
  assert.equal(c.preg, null); assert.equal(c.pregAt, null); assert.equal(c.pregReopened, true);
});
