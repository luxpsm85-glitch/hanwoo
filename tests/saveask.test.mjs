// 저장 확인 창(askInSheet): 처음엔 묻기만 하고, [저장]을 누르면 처음부터 다시 검사해 글이 같을 때만 저장한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const a = html.indexOf('let askRun = null'), b = html.indexOf('const animNumPrev', a);
assert.ok(a > 0 && b > a);

function setup() {
  const dom = new Map(), clock = { now: 1000 };
  const node = () => ({ textContent: '', open: false, kids: [], replaceChildren(...k) { this.kids = k; }, append(...k) { this.kids.push(...k); }, showModal() { this.open = true; }, close() { this.open = false; this.onClose?.(); }, addEventListener(k, cb) { if (k === 'close') this.onClose = cb; } });
  const $ = (id) => { if (!dom.has(id)) dom.set(id, node()); return dom.get(id); };
  const ctx = vm.createContext({ $, hideKeyboard: () => {}, document: { createElement: node }, Date: { now: () => clock.now } });
  vm.runInContext(html.slice(a, b), ctx);
  const s = { text: '가상목장 · 2026-12-23\n수정 1 · 임신 0 · 공태 0 · 보류 0\n\n1. 002 0000 0001 0 — 수정 KPN1\n\n저장할까요?', key: 'k1', saved: 0 };
  const run = (ask) => { if (s.text === null || !ask(s.text, s.key)) return; s.saved++; };
  return { $, s, clock, open: () => ctx.askInSheet(run) };
}

test('처음엔 저장하지 않고 묻기만 하며, 확인하면 한 번만 저장한다', () => {
  const e = setup(); e.open();
  assert.equal(e.s.saved, 0); assert.equal(e.$('saveAsk').open, true);
  assert.deepEqual(e.$('saveAskSum').kids.map((x) => x.textContent), ['수정 1']);
  e.clock.now += 500; e.$('saveAskYes').onclick(); e.$('saveAskYes').onclick();
  assert.equal(e.s.saved, 1); assert.equal(e.$('saveAsk').open, false);
});
test('창이 뜨자마자(0.4초 안) 누른 것은 무시하고, 취소하면 저장하지 않는다', () => {
  const e = setup(); e.open();
  e.clock.now += 100; e.$('saveAskYes').onclick();
  assert.equal(e.s.saved, 0); assert.equal(e.$('saveAsk').open, true);
  e.$('saveAskNo').onclick();
  assert.equal(e.s.saved, 0); assert.equal(e.$('saveAsk').open, false);
});
test('확인하는 동안 내용이 바뀌면 저장하지 않고 새 내용으로 다시 묻는다', () => {
  const e = setup(); e.open();
  e.s.text = e.s.text.replace('KPN1', 'KPN2'); e.clock.now += 500; e.$('saveAskYes').onclick();
  assert.equal(e.s.saved, 0); assert.equal(e.$('saveAsk').open, true);
  assert.match(e.$('saveAskNote').textContent, /바뀌었습니다/);
  e.clock.now += 500; e.$('saveAskYes').onclick();
  assert.equal(e.s.saved, 1);
});
test('검사에서 막히면(묻기 전에 멈춤) 창을 띄우지 않는다', () => {
  const e = setup(); e.s.text = null; e.open();
  assert.equal(e.$('saveAsk').open, false); assert.equal(e.s.saved, 0);
});
test('글이 같아도 대상(기록·오전/오후·메모)이 바뀌면 저장하지 않고 다시 묻는다', () => {
  const e = setup(); e.open();
  e.s.key = 'k2'; e.clock.now += 500; e.$('saveAskYes').onclick();
  assert.equal(e.s.saved, 0); assert.equal(e.$('saveAsk').open, true);
});
test('취소해 닫히는 동안 [저장]이 눌려도 저장하지 않는다', () => {
  const e = setup(); e.open();
  e.clock.now += 500; e.$('saveAskNo').onclick(); e.$('saveAskYes').onclick();
  assert.equal(e.s.saved, 0);
});
