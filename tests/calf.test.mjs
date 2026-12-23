import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const from = html.indexOf('let calfFarm = '), to = html.indexOf("$('calfFarms').addEventListener", from);
assert.ok(from > 0 && to > from);
const one = (name) => { const i = html.indexOf(`const ${name} = `); return html.slice(i, html.indexOf('\n', i)); };
const json = (v) => JSON.parse(JSON.stringify(v));
// 모두 가상 자료
const sale = (o = {}) => { const s = { d: '20400410', m: '정읍', f: '가상농장', t: '00001', x: '수', mo: 7, k: 'KPN1', p: '2', w: 500, ...o }; return [s.d, s.m, s.f, s.t, s.x, s.mo, s.k, s.p, s.w]; };
const book = (sales = [sale()], stats = [['20400410', '정읍', '수', '7', '5', '450.5']]) => ({ v: 1, at: 'x', last: '20400417', sales, stats });

function makeApp({ reply, online = true, url = 'u', stored = {} } = {}) {
  const els = {}, calls = [], store = new Map(Object.entries(stored));
  const $ = (id) => (els[id] ??= { innerHTML: '', textContent: '', querySelector: () => null });
  const app = vm.runInNewContext([one('esc'), one('monthDay'), html.slice(from, to), '({ calfData, calfGap, calfWeeks, renderCalf, refreshCalf, pick: (f) => { calfFarm = f; } })'].join('\n'), {
    $, curTab: 'calf', navigator: { onLine: online },
    LS: { get: (k, d) => (k === 'sheetUrl' ? store.get('url') ?? url : store.get(k) ?? d), set: (k, v) => store.set(k, json(v)) },
    sheetCall: async (...a) => { calls.push(json(a)); return reply(...a); },
  });
  return { app, els, calls, store };
}

test('자료 모양이 하나라도 이상하면 통째로 쓰지 않는다', () => {
  const { app } = makeApp();
  assert.equal(json(app.calfData(book())).sales[0].day, '2040-04-10');
  for (const bad of [null, {}, { v: 2, sales: [], stats: [] }, book([sale({ w: 0 })]), book([sale({ d: '4/10' })]), book([null]), book([sale()], [['20400410', '정읍', '수', '7', '0', '1']])]) assert.equal(app.calfData(bad), null);
});

test('시세 차이: 같은 날·시장·성별·월령만, 자기뿐이면 비교 안 함', () => {
  const { app } = makeApp();
  const gap = (s, stats) => { const d = app.calfData(book([s], stats)); return json(app.calfGap(d.sales[0], d.stats)); };
  assert.deepEqual(gap(sale()), { n: 5, diff: 49.5 });
  assert.equal(gap(sale({ m: '고창부안' })), null);
  assert.equal(gap(sale({ mo: 8 })), null);
  assert.equal(gap(sale(), [['20400410', '정읍', '수', '7', '1', '500']]), null);
});

test('주별 시세: 월·화 경매를 한 주로 묶고 빈 주는 비운다', () => {
  const { app } = makeApp();
  const twice = app.calfData(book([], [['20400412', '정읍', '수', '7', '3', '430'], ['20400410', '정읍', '수', '7', '3', '410']]));
  assert.equal(json(app.calfWeeks(twice.stats))[0].정읍, 430);
  // 2040-04-09 월, 04-10 화, 04-24 화
  const d = app.calfData(book([], [['20400409', '고창부안', '수', '7', '3', '400'], ['20400410', '정읍', '수', '7', '3', '410'], ['20400424', '정읍', '수', '7', '3', '420'], ['20400424', '정읍', '암', '7', '3', '300']]));
  assert.deepEqual(json(app.calfWeeks(d.stats)), [{ week: '2040-04-09', 고창부안: 400, 정읍: 410 }, { week: '2040-04-16' }, { week: '2040-04-23', 정읍: 420 }]);
});

test('화면: 농장별 합계·평균, 특수문자는 글자로', () => {
  const { app, els } = makeApp({ stored: { calfSales: { got: 1, url: 'u', data: book([sale(), sale({ f: '<b>농장', w: 401 })]) } } });
  app.renderCalf();
  assert.match(els.calfSummary.innerHTML, /901만[\s\S]*451만/);
  assert.doesNotMatch(els.calfList.innerHTML + els.calfFarms.innerHTML, /<b>/);
  assert.match(els.calfList.innerHTML, /▲ 시세보다 49\.5만 높음/); assert.match(els.calfList.innerHTML, /▼ 시세보다 49\.5만 낮음/);
  assert.match(els.calfNote.textContent, /2040-04-17 경매까지/);
  app.pick('가상농장'); app.renderCalf(); assert.match(els.calfSummary.innerHTML, /500만[\s\S]*500만/);
});

test('받기: 새 자료 저장, 6시간 안에는 다시 안 받음', async () => {
  const { app, calls, store, els } = makeApp({ reply: () => ({ ok: true, data: JSON.stringify(book()) }) });
  await app.refreshCalf(); await app.refreshCalf();
  assert.deepEqual(calls, [['stashGet', { name: 'calfsales' }]]);
  assert.equal(store.get('calfSales').data.sales.length, 1); assert.match(els.calfList.innerHTML, /00001/);
});

test('받기 실패·깨진 자료·빈 보관함이면 전에 받은 것을 그대로 둔다', async () => {
  for (const reply of [() => { throw new Error('끊김'); }, () => ({ data: '{"v":1,"sal' }), () => ({ data: JSON.stringify({ v: 1 }) }), () => ({ data: '' })]) {
    const old = { got: 1, url: 'u', data: book() }, { app, store, els } = makeApp({ reply, stored: { calfSales: old } });
    await app.refreshCalf();
    assert.deepEqual(json(store.get('calfSales')), old); assert.match(els.calfList.innerHTML, /00001/);
  }
});

test('다른 시트에서 받은 자료는 보이지 않고, 받는 사이 연결이 바뀌면 버린다', async () => {
  for (const url of ['', '다른주소']) { const { app, els } = makeApp({ url, stored: { calfSales: { got: Date.now(), url: 'u', data: book() } } }); app.renderCalf(); assert.equal(els.calfList.innerHTML, ''); }
  const m = makeApp({ reply: () => { m.store.set('url', '바뀜'); return { data: JSON.stringify(book()) }; } });
  await m.app.refreshCalf(); assert.equal(m.store.get('calfSales'), undefined);
});

test('본자리가 비었거나 깨졌으면 예비 자리를 읽는다', async () => {
  for (const main of ['', '{"v":1,']) {
    const { app, store } = makeApp({ reply: (a, { name }) => ({ data: name === 'calfsales' ? main : JSON.stringify(book()) }) });
    await app.refreshCalf(); assert.equal(store.get('calfSales').data.sales.length, 1);
  }
});

test('시트 미연결·오프라인이면 요청하지 않고 알려 준다', async () => {
  for (const o of [{ url: '' }, { online: false }]) { const { app, calls, els } = makeApp(o); await app.refreshCalf(); assert.equal(calls.length, 0); assert.match(els.calfNote.textContent, /시트|인터넷/); }
});
