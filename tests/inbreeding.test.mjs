import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const h = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function setup(t) {
  const ctx = { INB: t ? { t } : null, INB_IDX: new Map([['X', 0], ['Y', 1]]), esc: String };
  const src = h.slice(h.indexOf('function cowChain('), h.indexOf('async function loadData('))
    + h.slice(h.indexOf('function batchInb('), h.indexOf('// 카드 결과'));
  vm.runInNewContext(src, ctx);
  return ctx;
}
test('세대별 가중치, 4대 동일 경고는 계산과 분리', () => {
  const c = setup({ A:[1], B:[2], C:[4], X:[25] });
  assert.equal(c.inbFor('X', ['A','B','C','X']).v, 3);
  assert.equal(c.inbFor('X', ['A','B','C']).gens, 3);
  assert.match(c.inbOption('X','', ['A','B','C','X']), /외고조부 동일/);
  assert.equal(c.inbFor('X', ['X','X','X']).v, 43.75);
});
test('누락과 실제 0 구별, 중간 세대 누락 시 위치 보존', () => {
  for (const x of [null, undefined, '', -1, NaN, Infinity, false, '0', 101]) {
    assert.equal(setup({A:[x]}).inbFor('X',['A']), null);
  }
  const c = setup({A:[0], B:[4]});
  assert.equal(c.inbFor('X',['A']).v, 0);
  assert.equal(c.inbFor('X',['A',null,'B']).v, 1);
  assert.match(c.batchInb({a:['A',null,'B'], kpn:'X'}), /근친도 1\.00%.*\(미등록 2대\)/);
  assert.match(c.inbLabel('X',['A','C'],true), /\(미등록 2대·3대\)/);
});
test('원값 유지, 기준 직전·일치·직후 및 표시 반올림', () => {
  for (const [x,label] of [[3.12499,'근친도 3.12%'],[3.125,'주의'],[3.12501,'주의'],[6.24999,'<6.25%'],[6.25,'경고'],[6.25001,'경고']]) {
    const c = setup({A:[x]});
    assert.equal(c.inbFor('X',['A']).v,x);
    assert.ok(c.inbLabel('X',['A']).includes(label), `${x}: ${c.inbLabel('X',['A'])}`);
    assert.equal(c.inbLabel('X',['A']).includes('경고'),x>=6.25);
    assert.equal(c.inbLabel('X',['A']).includes('주의'),x>=3.125 && x<6.25);
  }
});
test('관계표 밖 동일 조상, 아비 미상, 수동 입력, 정액 변경', () => {
  const c = setup({KPN123:[2.25,7]});
  const card = {sireIn:'123',kpn:'X'};
  assert.match(c.batchInb(card), /근친도 2\.25%.*\(미등록 2대·3대\)/);
  card.kpn='Y';
  assert.match(c.batchInb(card), /근친도 7\.00%.*경고/);
  card.kpn='KPN123';
  assert.match(c.batchInb(card), /아비 동일.*정액 표 없음/);
  assert.equal(c.inbFor('KPN123',['KPN123']),null);
  assert.match(setup(null).inbLabel('X',['X']),/아비 동일.*관계표 없음/);
  assert.match(c.inbLabel('X',[null,'X']), /외조부 동일.*아비 미상/);
  assert.equal(c.batchInb({}), '');
});
test('혈통 미등록 표시: 아비를 알면 사라지고 계산은 그대로', () => {
  const c = setup({KPN123:[2.25]});
  const u = '||||U'.split('|');
  assert.equal(c.batchInb({a:u,kpn:'X'}).endsWith('혈통 미등록'), true); // "(미등록 1대…)"는 붙지 않음
  assert.equal(c.inbFor('X',u), null);
  assert.match(c.batchInb({a:u,sireIn:'123',kpn:'X'}), /근친도 2\.25%.*\(미등록 2대·3대\)/);
  assert.doesNotMatch(c.batchInb({a:u,sireIn:'123',kpn:'X'}), /혈통 미등록/);
  const unreg = vm.runInContext('pedUnreg', c);
  assert.equal(unreg(u), true);
  for (const x of [undefined, [], ['','KPN2'], ['KPN1','','','','U']]) assert.equal(unreg(x), false);
  assert.match(c.batchInb({a:[],kpn:'X'}), /아비 미상/);
});
test('혈통 미등록: 등록 확인되면 초안의 표시 제거, 기존 혈통 유지', () => {
  const src = h.slice(h.indexOf('function refreshBatchCows('), h.indexOf('function cowHistoryIndex('));
  const run = (old, a, moved) => {
    const st = { batch: [{ mid:'002', nine:'1', a: old }] };
    const ctx = { st, cowTag: (x) => x.mid + x.nine, cardFarmId: () => 'F', farmById: () => null };
    vm.runInNewContext(src, ctx);
    ctx.refreshBatchCows({ id:'F', cows: moved ? [] : [{ mid:'002', nine:'1', a }] });
    return JSON.stringify(st.batch[0].a);
  };
  const u = ['','','','','U'];
  assert.equal(run(u, undefined), '["","","",""]');
  assert.equal(run(u, ['KPN1']), '["KPN1"]');
  assert.equal(run(undefined, u), JSON.stringify(u));
  assert.equal(run(['KPN1'], undefined), '["KPN1"]');
  assert.equal(run(u, null, true), '["","","",""]');
  assert.equal(run(['KPN1'], null, true), '["KPN1"]');
});
for (const [a,b,c,value,alert,tone] of [
  [0.01,4.02,4.42,3.125,'주의','#a24d00'],
  [0.01,8.54,7.88,6.25,'경고','var(--red)'],
  [50.02,50,99.92,100,'경고','var(--red)'],
  [0.01,4.02,4.41999999996,3.12499999999,'근친도 3.12%','inherit'],
  [0.01,8.54,7.87999999996,6.24999999999,'<6.25%','#a24d00'],
  [1e-7,6.2499998,0,3.125,'주의','#a24d00']
]) test('3대 합산 경계 ' + [a,b,c].join('/'), () => {
  const api = setup({A:[a], B:[b], C:[c]}), chain = ['A','B','C'];
  assert.equal(api.inbFor('X',chain)?.v,value);
  assert.ok(api.inbLabel('X',chain).includes(alert));
  assert.equal(api.inbTone('X',chain),tone);
});
