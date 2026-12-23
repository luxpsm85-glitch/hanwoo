import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const from = html.indexOf('let calfMode = '), to = html.indexOf("$('calfFarms').addEventListener", from);
assert.ok(from > 0 && to > from);
const one = (name) => { const i = html.indexOf(`const ${name} = `); return html.slice(i, html.indexOf('\n', i)); };
const json = (v) => JSON.parse(JSON.stringify(v));
// 모두 가상 자료
const sale = (o = {}) => { const s = { d: '20400410', m: '정읍', f: '가상농장', t: '00001', x: '수', mo: 7, k: 'KPN1', p: '2', w: 500, ...o }; return [s.d, s.m, s.f, s.t, s.x, s.mo, s.k, s.p, s.w]; };
const book = (sales = [sale()], stats = [['20400410', '정읍', '수', '7', '5', '450.5']]) => ({ v: 1, at: 'x', last: '20400417', sales, cust: [], stats, market: null });

function makeApp({ reply, online = true, url = 'u', stored = {}, farms = {}, groups = {}, excluded = [] } = {}) {
  const els = {}, calls = [], store = new Map(Object.entries(stored));
  const $ = (id) => (els[id] ??= { innerHTML: '', textContent: '', value: '', classList: { add() {}, remove() {}, toggle() {} }, querySelector: () => null });
  const app = vm.runInNewContext([one('esc'), one('monthDay'), one('farmNameKey'), html.slice(from, to), '({ calfData, calfGap, calfWeeks, renderCalf, refreshCalf, pick: (f) => { calfFarm = f; }, mode: (m, id = "", scope = "") => { calfMode = m; calfCustId = id; calfScope = scope; }, market: (m) => { calfMarket = m; }, calfMarketKpn, calfByKpn, calfCustGroups, calfShareText })'].join('\n'), {
    $, curTab: 'calf', navigator: { onLine: online }, farmById: (id) => farms[id] && { id, ...farms[id] }, groupPrimaryId: (id) => groups[id] || id, isExcludedFarm: (id) => excluded.includes(id),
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

const custBook = (cust, stats) => ({ ...book([], stats), cust });
const farms = { F001: { name: '하늘', owner: '가상일' }, F002: { name: '하늘둘', owner: '가상이' }, F003: { name: '<b>들', owner: '' } };
const cached = (data) => ({ calfSales: { got: 1, url: 'u', data } });

test('거래농가: 묶음은 합치고, 제외·목록에 없는 농가는 뺀다', () => {
  const { app, els } = makeApp({ farms, groups: { F002: 'F001' }, excluded: ['F003'], stored: cached(custBook([sale({ f: 'F001' }), sale({ f: 'F002', w: 401 }), sale({ f: 'F003' }), sale({ f: 'F999' })])) });
  app.mode('cust'); app.renderCalf();
  assert.match(els.calfSummary.innerHTML, /1농가 · 2두/); assert.match(els.calfList.innerHTML, /하늘 \(가상일\)[\s\S]*451만/); assert.doesNotMatch(els.calfList.innerHTML, /F999|들/);
  app.mode('cust', 'F001'); app.renderCalf(); assert.match(els.calfSummary.innerHTML, /901만/); assert.match(els.calfList.innerHTML, /하늘둘/);
});

test('보낼 글에는 그 농가 소만 들어간다', () => {
  const { app } = makeApp({ farms });
  const d = app.calfData(custBook([sale({ f: 'F001', t: '11111' }), sale({ f: 'F002', t: '22222' })])), g = app.calfCustGroups(d).find((x) => x.id === 'F001'), text = app.calfShareText(g, 'F001');
  assert.match(text, /하늘\n4\/10 정읍 · 11111 · 7개월 수 · 500만\n모두 1두, 한 마리 평균 500만/); assert.doesNotMatch(text, /22222|하늘둘|시세/);
  const m = makeApp({ farms, groups: { F002: 'F001' }, stored: cached(custBook([sale({ f: 'F001', t: '11111' }), sale({ f: 'F002', t: '22222' })])) }), md = m.app.calfData(custBook([sale({ f: 'F001', t: '11111' }), sale({ f: 'F002', t: '22222' })], [['20400410', '정읍', '수', '7', '4', '450']]));
  const two = m.app.calfShareText(m.app.calfCustGroups(md)[0], 'F002');
  assert.match(two, /하늘둘\n[^\n]*22222[^\n]*500만\n모두 1두/); assert.doesNotMatch(two, /11111|시세보다/); // 묶어도 명의별, 시세 차이는 넣지 않음
  m.app.mode('cust', 'F001'); m.app.renderCalf(); assert.match(m.els.calfSummary.innerHTML, /data-calf-copy="F001"[\s\S]*data-calf-copy="F002"/); const o = makeApp({ farms, groups: { F002: 'F001' }, stored: cached(custBook([sale({ f: 'F002', t: '22222' })])) }); o.app.mode('cust', 'F001'); o.app.renderCalf(); assert.match(o.els.calfSummary.innerHTML, /data-calf-copy="F002">[^<]*하늘둘[^<]*글 복사/);
});

test('거래농가 자료가 없는 옛 자료도 열리고, 이상한 거래농가 자료는 통째로 거른다', () => {
  const { app } = makeApp(), { cust, ...older } = book(); assert.equal(app.calfData(older).cust.length, 0); assert.equal(app.calfData(custBook([sale({ w: 0 })])), null);
});

test('정액별: 수·암을 나누고 마리마다 같은 월령 시세와 비교해 평균낸다', () => {
  const { app } = makeApp(), st = [['20400410', '정읍', '수', '7', '5', '450'], ['20400410', '정읍', '수', '9', '5', '600'], ['20400410', '정읍', '암', '7', '5', '300']];
  const d = app.calfData(book([sale({ w: 500 }), sale({ mo: 9, w: 610 }), sale({ mo: 5, w: 400 }), sale({ x: '암', w: 280 }), sale({ k: 'KPN2', w: 460 }), sale({ k: '' })], st));
  assert.deepEqual(json(app.calfByKpn(d.sales, d.stats)), [
    { sex: '수', kpn: 'KPN1', n: 3, avg: 503, gapN: 2, gap: 30 }, { sex: '수', kpn: 'KPN2', n: 1, avg: 460, gapN: 1, gap: 10 }, { sex: '암', kpn: 'KPN1', n: 1, avg: 280, gapN: 1, gap: -20 }]);
});

test('정액별 화면: 내 농장·거래농가 고르기, 적은 두수는 따로', () => {
  const { app, els } = makeApp({ farms, stored: cached({ ...book([sale()]), cust: Array.from({ length: 5 }, () => sale({ f: 'F001', k: 'KPN9' })) }) });
  app.mode('kpn'); app.renderCalf(); assert.match(els.calfList.innerHTML, /수송아지 · 6두[\s\S]*KPN9[\s\S]*5두 미만 정액 1종[\s\S]*KPN1</);
  app.mode('kpn', '', 'own'); app.renderCalf(); assert.match(els.calfSummary.innerHTML, /1두/); assert.doesNotMatch(els.calfSummary.innerHTML, /제외/); assert.doesNotMatch(els.calfList.innerHTML, /KPN9/);
});

const mkt = (rows) => ({ from: '20400401', to: '20400417', rows });
test('시장 전체 정액: 시장을 합치고 평균·오차를 내며, 차이가 뚜렷한 것만 색을 넣는다', () => {
  const { app } = makeApp();
  const rows = [['', '*', '수', 100, 100, 50000, 0, 250000], ['', 'KPN1', '수', 40, 40, 21500, 1800, 102000], ['', 'KPN2', '수', 20, 20, 10000, 208, 62500], ['', 'KPN4', '수', 30, 30, 15000, 303, 62500], ['', 'KPN3', '수', 5, 0, 2000, 0, 0], ['고창부안', 'KPN1', '수', 10, 10, 5000, 300, 12000]];
  const d = app.calfData({ ...book(), market: mkt(rows) }), all = json(app.calfMarketKpn(d.market.rows, ''));
  assert.deepEqual(all.map((x) => [x.kpn, x.n, x.gap, x.clear]), [['KPN1', 40, 45, true], ['KPN2', 20, 10, false], ['KPN4', 30, 10, false], ['*', 100, 0, false], ['KPN3', 5, null, false]]); // 10.4가 10.1보다 앞
  // KPN1: 분산 (102000-81000)/39, 오차 1.96*sqrt(분산/40)
  assert.equal(all[0].err, Math.round(1.96 * Math.sqrt(21000 / 39 / 40))); assert.equal(all[0].avg, 538);
  assert.equal(json(app.calfMarketKpn(d.market.rows, '고창부안'))[0].gap, 30);
  for (const bad of [undefined, null, {}, mkt([]), mkt([['정읍', 'KPN1', '수', 0, 0, 0, 0, 0]]), mkt([['정읍', 'KPN1', '수', 3, 3, 'x', 0, 0]]), mkt([null])]) { const o = app.calfData({ ...book(), market: bad }); assert.equal(o.market, null); assert.equal(o.sales.length, 1); }
});

test('시장 전체 화면: 우리 두수, 시장 고르기, 적은 두수 접기, 정액 찾기', () => {
  const rows = [['', '*', '수', 100, 100, 50000, 0, 151000], ['', 'KPN1', '수', 30, 30, 16500, 1500, 90000], ['', '<b>9', '수', 6, 6, 3000, 60, 9000], ['', 'KPN7', '수', 31, 30, 15500, -900, 30000], ['고창부안', '*', '수', 40, 40, 20000, 0, 1000], ['고창부안', 'KPN1', '수', 7, 7, 3500, 70, 1000]];
  const { app, els } = makeApp({ stored: { calfSales: { got: 1, url: 'u', data: { ...book(), market: mkt(rows) } } } });
  app.mode('kpn', '', 'all'); app.renderCalf();
  assert.match(els.calfFarms.innerHTML, /시장 전체[\s\S]*우리 전체[\s\S]*내 농장[\s\S]*거래농가/);
  assert.match(els.calfList.innerHTML, /수송아지 · 100두[\s\S]*KPN1<br><small class="mut">우리 1두<[\s\S]*calf-up">▲ 50만[\s\S]*KPN7[\s\S]*calf-down">▼ 30만[\s\S]*>30두 비교<[\s\S]*비교 20두 미만 정액 1종[\s\S]*&lt;b&gt;9/); assert.doesNotMatch(els.calfList.innerHTML, /<b>|>\*</);
  assert.match(els.calfNote.textContent, /2040-04-17 경매까지/);
  const late = makeApp({ stored: { calfSales: { got: 1, url: 'u', data: { ...book([sale(), sale({ d: '20400501' })]), last: '20400501', market: mkt(rows) } } } }); late.app.mode('kpn', '', 'all'); late.app.renderCalf(); assert.match(late.els.calfList.innerHTML, /우리 1두/); assert.match(late.els.calfNote.textContent, /2040-04-17 경매까지/); // 성적표 기간 밖 소와 날짜는 섞지 않음
  app.market('고창부안'); app.renderCalf(); assert.match(els.calfList.innerHTML, /수송아지 · 40두[\s\S]*KPN1<\/td>[\s\S]*참고 · 7두 비교/); assert.doesNotMatch(els.calfList.innerHTML, /우리/); // 우리 소는 정읍에서 팔림
  app.market(''); els.calfSearch.value = 'kpn 7'; app.renderCalf(); assert.match(els.calfList.innerHTML, /KPN7/); assert.doesNotMatch(els.calfList.innerHTML, /KPN1</);
  const old = makeApp({ stored: { calfSales: { got: 1, url: 'u', data: book() } } }); old.app.mode('kpn', '', 'all'); old.app.renderCalf(); assert.match(old.els.calfSummary.innerHTML, /시장 전체 자료가 없습니다/);
});

test('값 차이 화면: 뚜렷한 것만 색, 월령 표, 이상한 자료는 값 차이만 뺀다', () => {
  const rows = [['', '*', '수', 100, 100, 50000, 0, 1000]], factors = [{ sex: '수', n: 1234, gaps: [['첫배', 300, -23, 6], ['친자일치', 400, 28, 8], ['7산 이상<b>', 40, -8, 16]], months: [[7, 900, 543, -6], [10, 31, 497, -44]] }, { sex: '암', n: 0, gaps: [], months: [] }];
  const show = (f) => { const m = makeApp({ stored: { calfSales: { got: 1, url: 'u', data: { ...book(), market: { ...mkt(rows), factors: f } } } } }); m.app.mode('why'); m.app.renderCalf(); return m.els; };
  const e = show(factors), h = e.calfList.innerHTML;
  assert.match(h, /수송아지 · 낙찰 1,234두[\s\S]*친자일치[\s\S]*calf-up">\+28만[\s\S]*class="mut">−8만[\s\S]*첫배[\s\S]*calf-down">−23만[\s\S]*7개월[\s\S]*543만[\s\S]*−6만[\s\S]*10개월[\s\S]*−44만/);
  assert.doesNotMatch(h, /암송아지|<b>/); assert.match(e.calfNote.textContent, /2040-04-17 경매까지/); assert.doesNotMatch(e.calfNote.textContent, /성별·월령/); assert.match(e.calfModes.innerHTML, /값 차이/);
  for (const bad of [undefined, null, [null], [{ ...factors[0], gaps: [['첫배', 1, 'x', 1]] }], [{ ...factors[0], months: [['7', 1, 2, 3]] }]]) { const b = show(bad); assert.match(b.calfSummary.innerHTML, /값 차이 자료가 없습니다/); assert.equal(b.calfList.innerHTML, ''); assert.doesNotMatch(b.calfNote.textContent, /계산|반영/); }
});
