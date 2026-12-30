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
  assert.equal(c.batchInb({a:['A',null,'B'], kpn:'X'}), '1.00%');
  assert.equal(c.inbLabel('X',['A','C']), '근친 0.00% (외조부 표 없음)');
});
test('원값 유지, 기준 직전·일치·직후 및 표시 반올림', () => {
  for (const [x,label] of [[3.12499,'근친 3.12%'],[3.125,'주의'],[3.12501,'주의'],[6.24999,'<6.25%'],[6.25,'경고'],[6.25001,'경고']]) {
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
  assert.equal(c.batchInb(card), '2.25%');
  card.kpn='Y';
  assert.match(c.batchInb(card), /7\.00%.*경고/);
  card.kpn='KPN123';
  assert.match(c.batchInb(card), /아비 동일.*정액 표 없음/);
  assert.equal(c.inbFor('KPN123',['KPN123']),null);
  assert.match(setup(null).inbLabel('X',['X']),/아비 동일.*관계표 없음/);
  assert.match(c.inbLabel('X',[null,'X']), /외조부 동일.*계산 불가 \(정액 표 없음\)|외조부 동일.*계산 불가/);
  assert.equal(c.batchInb({}), '');
});
test('혈통 미등록 소: 근친 줄에는 등록 글자를 쓰지 않고, 아비를 알면 계산', () => {
  const c = setup({KPN123:[2.25]});
  const u = '||||U'.split('|');
  assert.equal(c.batchInb({a:u,kpn:'X'}), '계산 불가');
  assert.equal(c.inbLabel('X',u), '근친 계산 불가');
  assert.equal(c.inbFor('X',u), null);
  assert.equal(c.batchInb({a:u,sireIn:'123',kpn:'X'}), '2.25%');
  const unreg = vm.runInContext('pedUnreg', c);
  assert.equal(unreg(u), true);
  for (const x of [undefined, [], ['','KPN2'], ['KPN1','','','','U']]) assert.equal(unreg(x), false);
  assert.equal(c.inbLabel('X',[]), '근친 계산 불가');
});
test('근친 칸 세 개: 자리는 늘 아비·외조부·외증조부, 아는 칸만 채움 (2026-12-26)', () => {
  const c = setup({A:[1], B:[2]});
  const cells = (a) => c.pedCells(a).match(/<i[^>]*>/g).map((x) => (x.includes(' on') ? '■' : '□')).join('');
  for (const [a, want] of [[['A','B','C'],'■■■'], [['A','B'],'■■□'], [['A','','C'],'■□■'], [[],'□□□'], [['','B','C'],'□■■'],
    [['','B'],'□■□'], ['||||U'.split('|'),'□□□'], ['|B|||B'.split('|'),'□■□'], [['A','B','','D'],'■■□']]) assert.equal(cells(a), want, a.join('|'));
  assert.equal(cells(c.cowChain({a:'||||U'.split('|'), sireIn:'123'})), '■□□'); // 아비를 손으로 적으면 바로 채움
  assert.equal(c.pedNames(['','KPN1006']), '아비 ─ / 외조부 KPN1006 / 외증조부 ─');
});
test('근친 줄 글: 최소·계산 불가·표 없음, 저장하는 근친값에는 최소를 쓰지 않음', () => {
  const c = setup({A:[1], B:[2], D:[8], E:[14]});
  assert.equal(c.batchInb({a:['','B','A'],kpn:'X'}), '최소 1.25%');
  assert.equal(c.inbFor('X',['','B','A']), null); // 기록에 저장하는 값은 예전 그대로 비움
  assert.equal(c.batchInb({a:['','B'],kpn:'X'}), '최소 1.00%');
  assert.equal(c.batchInb({a:['','','A'],kpn:'X'}), '최소 0.25%');
  assert.equal(c.batchInb({a:['','D'],kpn:'X'}), '최소 4.00% · 주의');
  assert.equal(c.inbTone('X',['','D']), '#a24d00');
  assert.equal(c.batchInb({a:['','E'],kpn:'X'}), '최소 7.00% · 경고');
  assert.equal(c.inbTone('X',['','E']), 'var(--red)');
  assert.equal(c.inbTone('X',['','B']), 'inherit'); // 낮아도 안전 색을 쓰지 않음
  assert.equal(c.batchInb({a:['A','B','C'],kpn:'X'}), '2.00% (외증조부 표 없음)');
  assert.equal(c.batchInb({a:['C','B'],kpn:'X'}), '최소 1.00% (아비 표 없음)');
  assert.equal(c.batchInb({a:['C','D2'],kpn:'X'}), '계산 불가 (아비 표 없음·외조부 표 없음)');
  assert.equal(c.batchInb({a:['','B'],kpn:'Z'}), '계산 불가 (정액 표 없음)');
  assert.equal(c.batchInb({a:['','X'],kpn:'X'}), '⚠ 외조부 동일 · 계산 불가 (외조부 표 없음)');
  assert.equal(setup(null).batchInb({a:['','B'],kpn:'X'}), '계산 불가 (관계표 없음)');
  assert.equal(c.batchInb({a:['A','B','C']}), ''); // 정액을 고르기 전에는 칸만
  const card = h.slice(h.indexOf('function checkDup('), h.indexOf("$('batchList').addEventListener('focusout'"));
  assert.match(card, /\$\{isIns \? `<div class="batch-inb"/); // 정액 선택(c.kpn)을 조건으로 걸지 않는다
  assert.ok(card.indexOf('batch-inb') < card.indexOf('cow-last-insem')); // '최근 수정' 줄 바로 위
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
  [0.01,4.02,4.41999999996,3.12499999999,'근친 3.12%','inherit'],
  [0.01,8.54,7.87999999996,6.24999999999,'<6.25%','#a24d00'],
  [1e-7,6.2499998,0,3.125,'주의','#a24d00']
]) test('3대 합산 경계 ' + [a,b,c].join('/'), () => {
  const api = setup({A:[a], B:[b], C:[c]}), chain = ['A','B','C'];
  assert.equal(api.inbFor('X',chain)?.v,value);
  assert.ok(api.inbLabel('X',chain).includes(alert));
  assert.equal(api.inbTone('X',chain),tone);
});

test('개체번호 옆 등록 구분·우량 배지', () => {
  const ctx = vm.createContext({ today: () => '2026-12-24' });
  vm.runInContext(h.slice(h.indexOf('const cowTag = '), h.indexOf('function refreshBatchCows(')) + ';globalThis.set=(m)=>{COWREG=new Map(m)};globalThis.badges=regBadges;', ctx);
  const text = (t) => ctx.badges(t).replace(/<[^>]*>/g, '').trim().replace(/\s+/g, ' ');
  ctx.set([['a','GS'], ['b','HP'], ['c','B'], ['d','U'], ['e','P'], ['f','x']]);
  assert.deepEqual(['a','b','c','d','e','f','없음'].map(text), ['고등 초우량', '혈통 우량', '기초', '미등록', '우량', '', '']);
  const src = h.slice(h.indexOf('  for (const x of f) x.cows'), h.indexOf("  const geo = LS.get('farmGeo'", h.indexOf('  for (const x of f) x.cows')));
  const read = (s) => { const f = [{ cows: [['002100000001', '', s]] }]; new Function('f', src)(f); return [f[0].cows[0].a?.join('|'), f[0].cows[0].reg]; };
  assert.deepEqual(read('KPN1|||||GP'), ['KPN1||||', 'GP']);
  assert.deepEqual(read('|||||H'), [undefined, 'H']);
  assert.deepEqual(read('||||U'), ['||||U', 'U']); // 등록 칸이 없는 옛 목록
  assert.deepEqual(read('KPN1|KPN2'), ['KPN1|KPN2', undefined]);
  assert.deepEqual(read(''), [undefined, undefined]);
});

test('미수 카드: 진짜 회차를 넣고 앞 수정 줄은 빼며, 기록 탭은 그대로', () => {
  const stub = `const esc=(x)=>String(x??'');const fl=(a)=>a;const ownerOf=()=>'';const priceLabel=()=>'';const won=String;const billable=()=>true;const pstate=()=>null;const PLABEL={};const due=()=>0;const owe=()=>0;const semenFee=()=>0;const extraOf=()=>0;const payBrief=()=>"";const AI_ON=new Set();const aiBadge=()=>'';const canFirst=()=>false;const regBadges=()=>'';const kpnMark=(x)=>x;`;
  const start = h.indexOf('function recCard('), end = h.indexOf('\n}', start) + 2;
  const card = new Function(stub + 'const cowMarkBadge=()=>"";const recordFarm=()=>null;const specialKind=()=>"";const cowStatusTagHtml=(t)=>t;' + h.slice(start, end) + ';return recCard;')();
  const r = { id: 'x', tag: '002100000001', date: '2026-12-24', time: '10:00', kpn: 'KPN1', farm: '시험' };
  const unpaid = card(r, true, { round: 3, sameHeat: false });
  assert.match(unpaid, />3회차</);
  assert.doesNotMatch(unpaid, /첫 수정|전 수정/);
  assert.match(card(r, true, { round: 1, sameHeat: false, prevText: '' }), /앱 기록상 첫 수정/);
  assert.doesNotMatch(h, /\.map\(recCard\)/); // 순번이 '수정 가능', 배열이 '회차'로 잘못 들어가던 오류
});
