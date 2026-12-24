// insem-v66: 하단 탭 5개, 소 현황 하단 탭, 폰 뒤로가기 화면 줄(trail)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const between = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };

test('하단 탭은 소 현황·기록·입력·일정·전체, 소 현황 하단 탭은 수정대기·임신·감정대기', () => {
  const nav = between('<nav aria-label="주 메뉴">', '</nav>');
  assert.deepEqual([...nav.matchAll(/data-nav="([^"]+)"/g)].map((m) => m[1]), ['cow', 'list', 'input', 'schedule', 'all']);
  const cow = between('id="cowTabs"', '<nav');
  assert.deepEqual([...cow.matchAll(/data-tab="([^"]+)"/g)].map((m) => m[1]), ['breed-wait', 'pregnant', 'preg']);
});

test('모든 화면은 하단 탭·소 현황·전체 메뉴 중 한 곳에서 열 수 있다', () => {
  const names = [...html.split('\n').find((l) => l.startsWith('const tabNames =')).matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const menu = [...between('id="headerMenu"', '</dialog>').matchAll(/data-tab="([^"]+)"/g)].map((m) => m[1]);
  const reach = ['breed-wait', 'pregnant', 'preg', 'list', 'input', 'schedule', ...menu];
  assert.deepEqual([...names].sort(), [...reach].sort());
});

// 브라우저 기록을 흉내 내 실제 코드의 화면 줄 계산을 돌린다
function make() {
  const stack = [{ trail: ['input'] }]; let at = 0;
  const ctx = {
    curTab: 'input', layer: null, handlers: {}, setTimeout: () => 1, clearTimeout: () => {}, MutationObserver: class { observe() {} },
    history: { get state() { return stack[at]; }, replaceState: (s) => { stack[at] = s; }, pushState: (s) => { stack.length = ++at; stack.push(s); }, go: (n) => { at += n; ctx.handlers.popstate({ state: stack[at] }); } },
    addEventListener: (k, f) => { ctx.handlers[k] = f; }, tabNames: ['input', 'list', 'unpaid', 'revenue', 'preg', 'schedule', 'breed-wait', 'pregnant'],
    document: { querySelectorAll: () => (ctx.layer ? [ctx.layer] : []), querySelector: () => null },
    $: () => ({ classList: { contains: () => true } }), Event: class {},
    showTab: (t) => { ctx.curTab = t; vm.runInContext(`tabTrail = trailFor(${JSON.stringify(t)}); syncHistory();`, ctx); },
  };
  vm.createContext(ctx);
  vm.runInContext(`const navOrder = ['breed-wait','pregnant','preg','list','input','schedule'];\n${between('let tabTrail =', "$('headerBack').onclick")}\nstartHistory();`, ctx);
  return { ctx, go: ctx.showTab, back: () => { if (!at) return 'EXIT'; at--; ctx.handlers.popstate({ state: stack[at] }); return ctx.curTab; }, trail: () => stack[at].trail.join('>'), sync: () => vm.runInContext('syncHistory()', ctx) };
}

test('뒤로: 메뉴 화면 → 앞 탭 → 입력 → 앱 밖, 탭을 여러 번 바꿔도 길어지지 않음', () => {
  const a = make();
  for (const t of ['list', 'preg', 'schedule', 'list']) a.go(t);
  assert.equal(a.trail(), 'input>list');
  a.go('unpaid'); a.go('revenue');
  assert.equal(a.trail(), 'input>list>revenue');
  assert.equal(a.back(), 'list'); assert.equal(a.back(), 'input'); assert.equal(a.back(), 'EXIT');
});

test('뒤로: 열린 창이 있으면 화면은 그대로 두고 창만 닫는다', () => {
  const a = make();
  a.go('list');
  a.ctx.layer = { id: 'x', open: true, dispatchEvent: () => true, close() { a.ctx.layer = null; } };
  a.sync();
  assert.equal(a.trail(), 'input>list>#layer');
  assert.equal(a.back(), 'list'); assert.equal(a.ctx.layer, null); assert.equal(a.trail(), 'input>list');
});

test('뒤로: 닫기를 막는 창이면 창도 화면도 그대로', () => {
  const a = make();
  a.ctx.layer = { id: 'x', open: true, dispatchEvent: () => false, close() { throw Error('닫히면 안 됨'); } };
  a.sync();
  assert.equal(a.back(), 'input'); assert.ok(a.ctx.layer); assert.equal(a.trail(), 'input>#layer');
});
