import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
// 모두 가상 자료
const A = '002000000001', B = '002000000002';
const row = (o = {}) => Object.assign([A, 'F900', '20401214', '정읍', '수', 8, 'KPN1', '3', 560, 500, 20, 3, 0], o);
const book = (rows, at = 'x') => ({ v: 1, at, last: '20401214', rows });
function make({ store = { sheetUrl: 'u' }, reply, onLine = true } = {}) {
  const calls = [];
  const app = vm.runInNewContext(`${cut('const esc =', '\n')}
const openGens = new Set();
${cut('let CALFDAM =', 'function cowMarkText(')}
({ parseCalfDams, useCalfDams, calfCard, calfWord, calfTier, refreshCalfDams, openGens, size: () => CALFDAM.size })`, {
    LS: { get: (k, d) => store[k] ?? d, set: (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); } }, navigator: { onLine }, curTab: 'input', farmById: (id) => id === 'F900' ? { name: '<가상>' } : undefined,
    checkDup() {}, isCowStatusTab: () => false, sheetCall: async (a, x) => { calls.push(x.name); return reply(x.name); },
  });
  const show = (rows) => app.useCalfDams(app.parseCalfDams(book(rows)));
  return { app, store, calls, show };
}

test('모양이 하나라도 틀리면 통째로 쓰지 않는다', () => {
  const { app } = make();
  assert.equal(app.parseCalfDams(book([row()])).length, 1);
  for (const bad of [null, {}, { v: 2, rows: [] }, book([row(), null]), book([row({ 0: '123' })]), book([row({ 2: '12/14' })]), book([row({ 2: 20401214 })]), book([row({ 8: 0 })]), book([row({ 9: '500' })])]) assert.equal(app.parseCalfDams(bad), null);
});
test('지수는 시세를 100으로, 여러 마리면 평균. 비교 없는 송아지는 평균에서 뺀다', () => {
  const { app, show } = make();
  show([row(), row({ 2: '20391201', 8: 480 }), row({ 2: '20381201', 8: 999, 9: 0, 10: 0, 11: 0 })]); // 112, 96
  const c = app.calfCard(A);
  assert.match(c, /<b>104<\/b><span class="gen-top t2">시세 \+4%<\/span><span class="gen-label">3두/);
  assert.ok(c.indexOf('40.12.14') < c.indexOf('39.12.01')); // 최근 먼저
  assert.match(c, /지수 112/); assert.match(c, /3위\/20두/); assert.match(c, /비교할 소 적음/); assert.match(c, /아직 2두라 참고만/);
  assert.equal(app.calfCard(B), ''); assert.doesNotMatch(c, / 평균 \d/);
});
test('농가 평균과 견주고, 모두 비교가 없으면 낙찰가만', () => {
  const { app, show } = make();
  show([row(), row({ 0: B, 8: 440 }), row({ 0: '002000000003', 1: 'F901', 9: 0, 10: 0, 11: 0 })]); // 112, 88
  assert.match(app.calfCard(A), /평균 100 \(2두\)보다 12 높음/); assert.match(app.calfCard(A), /&lt;가상/); assert.match(app.calfCard(B), /12 낮음/);
  assert.match(app.calfCard('002000000003'), /560만<\/b><span class="gen-top t3">비교 없음/);
});
test('여러 농가에서 판 소와 농장을 모르는 소는 농가 평균과 견주지 않는다', () => {
  const { app, show } = make();
  show([row(), row({ 1: 'F901', 2: '20391201', 8: 400 }), row({ 0: B, 8: 440 })]);
  assert.doesNotMatch(app.calfCard(A), / 평균 \d/); assert.match(app.calfCard(B), /평균 100 \(2두\)보다 12 낮음/);
  show([row({ 1: '농장 확인 필요' }), row({ 0: B, 1: '농장 확인 필요', 8: 440 })]); assert.doesNotMatch(app.calfCard(A), / 평균 \d/);
  show([row({ 8: 201, 9: 200 })]); assert.match(app.calfCard(A), /<b>101<\/b>/); // 100.5는 올림
});
test('다른 시트로 바꾸면 앞 시트 카드를 지운다', async () => {
  const { app, store } = make({ reply: () => ({ data: JSON.stringify(book([row()])) }) });
  await app.refreshCalfDams(); assert.equal(app.size(), 1);
  store.sheetUrl = ''; await app.refreshCalfDams(); assert.equal(app.size(), 0);
});
test('말과 색의 경계, 특수문자, 펼침 유지', () => {
  const { app, show } = make();
  assert.deepEqual([112, 103, 102, 97, 96].map(app.calfWord), ['시세 +12%', '시세 +3%', '시세만큼', '시세만큼', '시세 −4%']);
  assert.deepEqual([110, 109, 103, 102, 97, 96].map(app.calfTier), [1, 2, 2, 3, 3, 4]);
  show([row({ 6: '<i>K' })]); assert.doesNotMatch(app.calfCard(A), /<i>/); assert.doesNotMatch(app.calfCard(A), / open>/);
  app.openGens.add('calf:' + A); assert.match(app.calfCard(A), / open>/);
});
test('받기: 저장하고 6시간 안에는 다시 안 받음, 본자리가 깨지면 예비 자리', async () => {
  const { app, store, calls } = make({ reply: (n) => ({ data: n === 'calfdams' ? '{"v":1' : JSON.stringify(book([row()])) }) });
  await app.refreshCalfDams(); await app.refreshCalfDams();
  assert.deepEqual(calls, ['calfdams', 'calfdams2']); assert.equal(app.size(), 1); assert.equal(store.calfDams.url, 'u');
});
test('못 받거나 비었으면 전 것을 지키고, 다른 시트 것은 안 쓴다', async () => {
  for (const reply of [() => { throw new Error('끊김'); }, () => ({ data: '' })]) {
    const old = { got: 1, url: 'u', data: book([row()]) }, { app, store } = make({ store: { sheetUrl: 'u', calfDams: old }, reply });
    await app.refreshCalfDams(); assert.equal(app.size(), 1); assert.deepEqual(store.calfDams, old);
  }
  const o = make({ store: { sheetUrl: '다른곳', calfDams: { got: Date.now(), url: 'u', data: book([row()]) } }, reply: () => ({ data: '' }) });
  await o.app.refreshCalfDams(); assert.equal(o.app.size(), 0); assert.equal(o.calls.length, 2);
  const off = make({ store: { sheetUrl: 'u' }, onLine: false }); await off.app.refreshCalfDams(); assert.equal(off.calls.length, 0);
});
test('유전체 카드가 있는 자리마다 함께 붙어 있다', () => {
  for (const name of ['cowStatusGroupHtml', 'extStatusRowHtml', 'pregQueueRows', 'otherQueueRows', 'renderPresumedSearch', 'renderPregLog', 'checkDup']) assert.match(cut(`function ${name}(`, '\n}\n'), /calfCard\(/, name);
});
