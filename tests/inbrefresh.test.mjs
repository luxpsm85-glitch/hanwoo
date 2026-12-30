import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const h = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const DAY = 864e5, HOUR = 36e5, NOW = 1e12;
function setup({ cached = null, semen = ['A'], sheet = { c: ['A', 'B'], t: { P: [1, 2] } }, fail = false, saveOk = true } = {}) {
  const store = { inb: cached, sheetUrl: 'x' }, calls = { get: 0, draw: 0 };
  const ctx = {
    SEMEN: semen.map((kpn) => ({ kpn })), kpnCow: null, navigator: { onLine: true }, Date: class extends Date { static now() { return ctx.now; } }, now: NOW,
    LS: { get: (k, d) => (store[k] == null ? d : JSON.parse(JSON.stringify(store[k]))), set: (k, v) => { if (!saveOk) return false; store[k] = JSON.parse(JSON.stringify(v)); return true; } },
    sheetCall: async (a, x) => { assert.deepEqual([a, x.name], ['stashGet', 'inbtable']); calls.get++; if (ctx.fail) throw new Error('끊김'); return { data: typeof ctx.sheet === 'string' ? ctx.sheet : JSON.stringify(ctx.sheet) }; },
    fetch: async () => { throw new Error('없음'); }, renderKpn: () => calls.draw++, checkDup: () => calls.draw++, sheet, fail,
  };
  const src = h.slice(h.indexOf('let INB = null'), h.indexOf('function cowChain(')) + '\nglobalThis.go = refreshInb; globalThis.table = () => INB;';
  vm.runInNewContext(src, ctx);
  return { ctx, store, calls };
}
const old = (over = {}) => ({ c: ['A'], t: { P: [1] }, at: NOW - DAY, ...over });

test('새 정액이 표에 없으면 7일을 기다리지 않고 받는다', async () => {
  const { ctx, store, calls } = setup({ cached: old({ at: NOW - 1000 }), semen: ['A', 'B'] });
  await ctx.go();
  assert.equal(calls.get, 1); assert.deepEqual(store.inb.c, ['A', 'B']); assert.equal(calls.draw, 1);
  await ctx.go(); assert.equal(calls.get, 1); assert.equal(calls.draw, 1);
});
test('표에 다 있으면 7일에 한 번만', async () => {
  const a = setup({ cached: old({ at: NOW - 6 * DAY }) }); await a.ctx.go(); assert.equal(a.calls.get, 0);
  const b = setup({ cached: old({ at: NOW - 8 * DAY }) }); await b.ctx.go(); assert.equal(b.calls.get, 1);
});
test('시트 표에도 없는 정액: 열 때마다 받지 않고 6시간 뒤, 다른 새 정액이면 바로', async () => {
  const { ctx, store, calls } = setup({ cached: old(), semen: ['A', 'Z'] });
  await ctx.go(); assert.equal(calls.get, 1); assert.equal(store.inb.miss, 'Z');
  await ctx.go(); assert.equal(calls.get, 1);
  ctx.now = NOW + 7 * HOUR; await ctx.go(); assert.equal(calls.get, 2);
  ctx.SEMEN = ['A', 'Y', 'Z'].map((kpn) => ({ kpn })); await ctx.go(); assert.equal(calls.get, 3);
});
test('목록이 뒤늦게 와도 받고, 겹쳐 불러도 한 번만 받는다', async () => {
  const { ctx, calls } = setup({ cached: old() });
  const first = ctx.go(); ctx.SEMEN = [{ kpn: 'A' }, { kpn: 'B' }];
  await Promise.all([first, ctx.go(), ctx.go()]);
  assert.equal(calls.get, 1); assert.deepEqual([...ctx.table().c], ['A', 'B']);
});
test('못 받거나 모양이 틀리면 옛 표를 그대로 쓰고 다음에 다시', async () => {
  const { ctx, store, calls } = setup({ cached: old(), semen: ['A', 'B'], fail: true });
  await ctx.go(); assert.deepEqual([...ctx.table().c], ['A']); assert.deepEqual(store.inb.c, ['A']);
  ctx.fail = false; ctx.sheet = '{"x":1}'; await ctx.go(true); assert.deepEqual(store.inb.c, ['A']);
  ctx.sheet = { c: ['A', 'B'], t: { P: [1, 2] } }; await ctx.go(); assert.equal(calls.get, 2); ctx.now += 61e3; await ctx.go(); assert.equal(calls.get, 3); assert.deepEqual(store.inb.c, ['A', 'B']);
});
test('받는 사이 목록이 바뀌고 옛 표가 오면 바로 한 번 더 받는다', async () => {
  const { ctx, calls } = setup({ cached: old({ at: NOW - 8 * DAY }), sheet: { c: ['A'], t: { P: [1] } } });
  const real = ctx.sheetCall; let free; const gate = new Promise((r) => { free = r; });
  ctx.sheetCall = async (a, x) => { const j = await real(a, x); if (calls.get === 1) await gate; return j; };
  const first = ctx.go(); await new Promise((r) => setImmediate(r));
  assert.equal(calls.get, 1);
  ctx.SEMEN = [{ kpn: 'A' }, { kpn: 'B' }]; ctx.sheet = { c: ['A', 'B'], t: { P: [1, 2] } };
  const second = ctx.go(); free(); await Promise.all([first, second]);
  assert.equal(calls.get, 2); assert.deepEqual([...ctx.table().c], ['A', 'B']);
});
test('정액이 겹치거나 줄이 어긋난 표는 쓰지 않는다', async () => {
  for (const sheet of [{ c: ['A', 'B'], t: 'bad' }, { c: ['A', 'B'], t: [] }, { c: ['A', 'B', 'B'], t: { P: [1, 2, 3] } }, { c: ['A', 'B'], t: { X: [1] } }, { c: ['A', 'B'], t: { X: 'ab' } }, { c: [], t: { P: [] } }, { c: ['A', 'B'], t: {} }]) {
    const { ctx, store } = setup({ cached: old(), semen: ['A', 'B'], sheet });
    await ctx.go(); assert.deepEqual([...ctx.table().c], ['A']); assert.deepEqual(store.inb.c, ['A']);
  }
});
test('틀린 표가 오는 동안 화면을 여러 번 오가도 한 번만 받는다', async () => {
  const { ctx, calls } = setup({ cached: old(), semen: ['A', 'B'], sheet: { c: ['A', 'B'], t: { P: [1] } } });
  await Promise.all(Array.from({ length: 6 }, () => ctx.go()));
  assert.equal(calls.get, 1); await ctx.go(true); assert.equal(calls.get, 2);
});
test('저장 공간이 없어도 이번에는 새 표를 쓴다', async () => {
  const { ctx, store, calls } = setup({ cached: old(), semen: ['A', 'B'], saveOk: false });
  await ctx.go(); await ctx.go();
  assert.equal(calls.get, 1); assert.deepEqual([...ctx.table().c], ['A', 'B']); assert.deepEqual(store.inb.c, ['A']);
});
test('목록을 새로 받은 뒤와 인터넷이 돌아왔을 때 다시 본다', () => {
  assert.match(h, /useLists\(j\.farms, j\.semen\);\n    refreshInb\(true\);/);
  assert.match(h, /addEventListener\('online', \(\) => refreshInb\(true\)\)/);
  assert.match(h, /visibilitychange', \(\) => \{ if \(!document\.hidden\) refreshInb\(\); \}/);
});
