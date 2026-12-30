// 수태율 계산 자동 시험 (분만 경계 · 농가 이동): node tests/conception.test.mjs
// index.html 의 실제 함수를 잘라 vm 에서 평가한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const html = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
function fn(name) {
  const a = html.indexOf(`function ${name}(`);
  assert.ok(a >= 0, `function ${name} 를 찾지 못함`);
  const b = html.indexOf('\n}\n', a);
  return html.slice(a, b + 3);
}
function line(name) {
  const hits = html.split('\n').filter((l) => l.startsWith(`const ${name} =`));
  assert.equal(hits.length, 1, `const ${name} 한 줄을 찾지 못함`);
  return hits[0];
}

const PRESUMED = 120;
function make({ records = [], calvings = {}, farms = [], ext = {} } = {}) {
  const ctx = {
    extPregMap: () => ext, validExt: (e) => !!e, extDay: (e) => e.svc || e.at.slice(0, 10),
    localStorage: { getItem: () => null },
    LS: { get: (k, d) => (k === 'calvings' ? calvings : d) },
    records: () => records, FARMS: farms, PRESUMED_PREG_DAYS: PRESUMED, BREED_WAIT_DAY: 300,
    validDay: (t) => /^\d{4}-\d{2}-\d{2}$/.test(t || ''),
    cowTag: (c) => c.mid + c.nine,
  };
  vm.createContext(ctx);
  const groupSrc = html.slice(html.indexOf('const farmIdOk ='), html.indexOf('// ---------- 데이터 ----------'));
  const src = groupSrc + "\n" + ['dayGap', 'compareCowRecords', 'farmCowKey', 'crossesCalving', 'CALVED_GAP_DAY', 'shiftDay', 'expectedCalvingDay'].map(line).join('\n') + '\nlet farmCowInseminationsCache;\n'
    + ['lastStintRows', 'calvingOf', 'presumedCalved', 'heatPreg', 'heatFirst', 'presumedPrev', 'nextCowRound', 'cowRounds', 'groupCowRecords', 'farmCowInseminations', 'supersededCows', 'conceptionOutcome', 'conceptionYearServices', 'conceptionStats', 'performanceOutcome', 'performanceYear', 'performanceStats', 'performanceStatus'].map(fn).join('\n')
    + '\nthis.api = { presumedPrev, lastStintRows, nextCowRound, cowRounds, groupCowRecords, farmCowInseminations, supersededCows, conceptionYearServices, conceptionStats, performanceOutcome, performanceYear, performanceStats, performanceStatus };';
  vm.runInContext(src, ctx);
  return ctx.api;
}
const TAG = '002111111111';
let seq = 0;
const R = (farmId, date, preg = null, tag = TAG) => ({ id: `r${++seq}`, farmId, farm: farmId, owner: '', tag, date, created: `${date}T09:00:00Z`, preg });
// 화면과 같은 방식으로 한 해 집계 (옮겨 간 소는 뺌). 반환: 농가별 {확정,추정,회차합,뺀 건수}
function yearStats(api, year, now, farmId) {
  const cows = api.farmCowInseminations(), moved = api.supersededCows(cows), list = [];
  let movedOut = 0;
  for (const entry of cows) {
    if (entry.cow.farm.id !== farmId) continue;
    const period = api.conceptionYearServices(entry.services, year, now);
    if (moved.has(entry)) { movedOut += period.conceptions.length; continue; }
    list.push(...period.conceptions);
  }
  return { a: api.conceptionStats(list, true), b: api.conceptionStats(list, false), movedOut, list };
}
const NOW = Date.parse('2026-12-05');

test('분만: 1/1 미감정 → 10/18 분만 → 12/5 조회: 추정임신 0건', () => {
  const api = make({ records: [R('F1', '2026-01-01')], calvings: { [TAG]: '2026-10-18' } });
  const s = yearStats(api, '2026', NOW, 'F1');
  assert.equal(s.a.pregnancies, 0);
  assert.equal(s.a.rounds, 0);
});
test('분만 없으면 같은 입력은 추정임신 1건 (기존 동작 유지)', () => {
  const api = make({ records: [R('F1', '2026-01-01')] });
  assert.equal(yearStats(api, '2026', NOW, 'F1').a.presumed, 1);
});
test('분만: 1/1 Y → 8/1 N → 10/18 분만 → 11/1 Y: 11월은 1회차, 확정 2건 · 회차합 2', () => {
  const api = make({
    records: [R('F1', '2026-01-01', 'Y'), R('F1', '2026-08-01', 'N'), R('F1', '2026-11-01', 'Y')],
    calvings: { [TAG]: '2026-10-18' },
  });
  const s = yearStats(api, '2026', NOW, 'F1');
  assert.deepEqual(s.list.map((x) => x.round), [1, 1]);
  assert.equal(s.b.confirmed, 2);
  assert.equal(s.b.rounds, 2);
  assert.equal(s.b.rate, 100);
  // 분만 경계가 없으면 11월이 2회차가 되던 옛 계산
  const old = make({ records: [R('F1', '2026-01-01', 'Y'), R('F1', '2026-08-01', 'N'), R('F1', '2026-11-01', 'Y')] });
  assert.deepEqual(yearStats(old, '2026', NOW, 'F1').list.map((x) => x.round).sort(), [1, 2]);
});
test('분만 전 이미 임신(Y) 확정된 수정은 그대로 확정 1건', () => {
  const api = make({ records: [R('F1', '2026-01-01', 'Y')], calvings: { [TAG]: '2026-10-18' } });
  const s = yearStats(api, '2026', NOW, 'F1');
  assert.equal(s.b.confirmed, 1);
});
test('nextCowRound: 분만 경계가 앞 주기 회차를 잇지 않음, 201일 예외 규칙은 그대로', () => {
  const api = make();
  assert.equal(api.nextCowRound('2026-11-01', { date: '2026-08-01', preg: 'N' }, 2, '2026-10-18'), 1);
  assert.equal(api.nextCowRound('2026-11-01', { date: '2026-08-01', preg: 'N' }, 2, null), 3);
  assert.equal(api.nextCowRound('2026-03-01', { date: '2026-01-01', preg: null }, 1, '2026-10-18'), 2); // 분만 전끼리는 이어짐
  assert.equal(api.nextCowRound('2026-08-01', { date: '2026-01-01', preg: null }, 1, null), 2); // 200일 넘게 비어도 재수정 (유산 추정, 회차 이어짐)
  assert.equal(api.nextCowRound('2026-03-01', { date: '2026-01-01', preg: 'Y' }, 1, null), 1); // 임신 확인 뒤는 1회차
});
test('cowRounds(감정리스트 회차)도 분만 뒤 첫 수정은 1회차', () => {
  const rows = [R('F1', '2026-01-01'), R('F1', '2026-02-10'), R('F1', '2026-11-01')];
  const api = make({ calvings: { [TAG]: '2026-10-18' } });
  const rounds = api.cowRounds(api.groupCowRecords(rows, (r) => r.tag));
  assert.deepEqual(rows.map((r) => rounds.get(r.id)), [1, 2, 1]);
});
test('농가 이동: F1 1/1 미감정 + F2 1/2 Y → F2 확정 1건·1회차, F1은 0건 (뺀 건수 1)', () => {
  for (const f2 of ['2026-01-02', '2026-01-03']) {
    const api = make({ records: [R('F1', '2026-01-01'), R('F2', f2, 'Y')] });
    const s1 = yearStats(api, '2026', NOW, 'F1'), s2 = yearStats(api, '2026', NOW, 'F2');
    assert.equal(s1.a.pregnancies, 0);
    assert.equal(s1.movedOut, 1);
    assert.equal(s2.b.confirmed, 1);
    assert.equal(s2.list[0].round, 1);
  }
});
test('농가 이동: 앞 농가에서 Y 확정된 건도 뺌', () => {
  const api = make({ records: [R('F1', '2026-01-01', 'Y'), R('F2', '2026-06-01')] });
  const s1 = yearStats(api, '2026', NOW, 'F1');
  assert.equal(s1.b.confirmed, 0);
  assert.equal(s1.movedOut, 1);
});
test('농가 이동: 같은 날 두 농가에 기록이 있으면 둘 다 둠, 다른 소는 영향 없음', () => {
  const api = make({ records: [R('F1', '2026-01-01', 'Y'), R('F2', '2026-01-01', 'Y'), R('F1', '2026-02-01', 'Y', '002222222222')] });
  assert.equal(api.supersededCows(api.farmCowInseminations()).size, 0);
});
test('200일 넘게 비었다 재수정: 앞 수정은 공태(유산 추정), 추정임신 아님', () => {
  const api = make({ records: [R('F1', '2026-01-01'), R('F1', '2026-08-01', 'Y')] });
  const s = yearStats(api, '2026', NOW, 'F1');
  assert.equal(s.a.pregnancies, 1);
  assert.equal(s.a.presumed, 0);
  assert.equal(s.list[0].round, 2);
});
test('D) 분만 경계가 연수정에 묻히지 않음: 1/1 N, 10/17 N, 10/18 분만 뒤 10/18 Y → 확정 1건 ÷ 회차 1 = 100%', () => {
  const api = make({ records: [R('F1', '2026-01-01', 'N'), R('F1', '2026-10-17', 'N'), R('F1', '2026-10-18', 'Y')], calvings: { [TAG]: '2026-10-18' } });
  const s = yearStats(api, '2026', NOW, 'F1');
  assert.equal(s.b.confirmed, 1);
  assert.equal(s.b.rounds, 1);
  assert.equal(s.b.rate, 100);
  // 분만 경계가 없으면 10/17·10/18이 한 회로 합쳐져 (연수정) 회차가 달라짐
  const old = make({ records: [R('F1', '2026-01-01', 'N'), R('F1', '2026-10-17', 'N'), R('F1', '2026-10-18', 'Y')] });
  assert.equal(yearStats(old, '2026', NOW, 'F1').b.rounds, 2);
});
test('D) nextCowRound: 분만이 하루 간격 연수정보다 먼저 경계', () => {
  const api = make();
  assert.equal(api.nextCowRound('2026-10-18', { date: '2026-10-17', preg: null }, 3, '2026-10-18'), 1);
  assert.equal(api.nextCowRound('2026-10-18', { date: '2026-10-17', preg: null }, 3, null), 3);
});
test('E) 농가 복귀 A→B→A: A 1/1 N → B 2/1 Y → A 3/1 Y 는 A 확정 1건·1회차 (50%가 아님)', () => {
  const api = make({ records: [R('A', '2026-01-01', 'N'), R('B', '2026-02-01', 'Y'), R('A', '2026-03-01', 'Y')] });
  const a = yearStats(api, '2026', NOW, 'A'), b = yearStats(api, '2026', NOW, 'B');
  assert.equal(a.b.confirmed, 1);
  assert.equal(a.b.rounds, 1);
  assert.equal(a.b.rate, 100);
  assert.equal(b.b.confirmed, 0); // 앞 농가 쪽 (옮겨 갔다 해도 마지막이 아님)
  assert.equal(b.movedOut, 1);
});
test('E) 옮기지 않은 소는 그대로 (A 1/1 N → A 3/1 Y = 2회차 50%)', () => {
  const api = make({ records: [R('A', '2026-01-01', 'N'), R('A', '2026-03-01', 'Y')] });
  const a = yearStats(api, '2026', NOW, 'A');
  assert.equal(a.b.rounds, 2);
});
// ---- 3차: 분만 뒤 회차 한 기준 · 같은 날 두 농가 ----
test('1) 10/17 임신 → 10/18 분만·미감정 수정 → 11/1 임신: 수태율과 농가 회차(cowRounds)가 둘 다 11/1을 2회차로', () => {
  const rows = [R('F1', '2026-10-17', 'Y'), R('F1', '2026-10-18'), R('F1', '2026-11-01', 'Y')];
  const api = make({ records: rows, calvings: { [TAG]: '2026-10-18' } });
  const rounds = api.cowRounds(api.groupCowRecords(rows, (r) => r.tag));
  assert.equal(JSON.stringify(rows.map((r) => rounds.get(r.id))), '[1,1,2]');
  const s = yearStats(api, '2026', NOW, 'F1');
  assert.equal(s.list.find((x) => x.date === '2026-11-01').round, 2);
  assert.equal(s.list.find((x) => x.date === '2026-10-17').round, 1);
});
test('1) 분만 없는 정상 소는 회차 불변 (같은 발정 Y 승계, 일반 재수정)', () => {
  const same = [R('F1', '2026-10-17', 'Y'), R('F1', '2026-10-18'), R('F1', '2026-11-01', 'Y')];
  const api = make();
  const r1 = api.cowRounds(api.groupCowRecords(same, (r) => r.tag));
  assert.equal(JSON.stringify(same.map((r) => r1.get(r.id))), '[1,1,1]');
  const plain = [R('F1', '2026-01-01', 'N'), R('F1', '2026-02-10')];
  const r2 = api.cowRounds(api.groupCowRecords(plain, (r) => r.tag));
  assert.equal(JSON.stringify(plain.map((r) => r2.get(r.id))), '[1,2]');
});
test('2) 같은 날 두 농가: A 1/1 공태, B 3/1 임신, A 3/1 임신 → A는 2회차·50% 유지, 두 농가 모두 남음 (저장 순서와 무관)', () => {
  for (const order of [['B', 'A'], ['A', 'B']]) {
    const mk = (f) => R(f, '2026-03-01', 'Y');
    const recs = [R('A', '2026-01-01', 'N'), ...order.map(mk)];
    recs.forEach((r, i) => { r.created = `2026-03-01T0${i + 1}:00:00Z`; });
    const api = make({ records: recs });
    assert.equal(api.lastStintRows(recs).length, 3);
    const a = yearStats(api, '2026', NOW, 'A'), b = yearStats(api, '2026', NOW, 'B');
    assert.equal(a.b.rounds, 2);
    assert.equal(a.b.rate, 50);
    assert.equal(b.b.confirmed, 1);
    assert.equal(api.supersededCows(api.farmCowInseminations()).size, 0);
  }
});
test('2) 더 늦은 수정일의 다른 농가 기록이 있을 때만 이동 (A→B→A 는 그대로 앞 A 구간이 빠짐)', () => {
  const recs = [R('A', '2026-01-01', 'N'), R('B', '2026-02-01', 'Y'), R('A', '2026-03-01', 'Y')];
  const api = make({ records: recs });
  assert.equal(api.lastStintRows(recs).length, 2);
});

// ---- 성과지표 (대표 결정 2026-12-08): 감정 기준일(라이트 60일 · 헤비 30일), 확정 중심, 미확인 U ----
test('성과지표: 기준일 전은 대기(W), 기준일 지나고 결과 없으면 미확인(U), 라이트 60/헤비 30', () => {
  const api = make({ records: [R('F1', '2026-10-01')] });
  const [svc] = api.farmCowInseminations()[0].services;
  const at = (day) => Date.parse(day);
  assert.equal(api.performanceOutcome(svc, undefined, at('2026-11-15'), 60).s, 'W'); // 45일: 라이트는 아직
  assert.equal(api.performanceOutcome(svc, undefined, at('2026-11-15'), 30).s, 'U'); // 헤비는 기한 지남
  assert.equal(api.performanceOutcome(svc, undefined, at('2026-11-15'), 30).late, 15);
  assert.equal(api.performanceOutcome(svc, undefined, at('2026-12-02'), 60).why, 'overdue'); // 62일
});
test('성과지표: 추정임신(120일↑)과 분만 기록만 있는 수정은 임신 확인(P)이 아니라 미확인(U)', () => {
  const api = make({ records: [R('F1', '2026-06-01')] });
  const [svc] = api.farmCowInseminations()[0].services;
  const o = api.performanceOutcome(svc, undefined, Date.parse('2026-12-05'), 60);
  assert.equal(o.s, 'U'); assert.equal(o.why, 'presumed');
  const b = make({ records: [R('F1', '2026-01-01')], calvings: { [TAG]: '2026-10-18' } });
  const [calved] = b.farmCowInseminations()[0].services;
  const c = b.performanceOutcome(calved, undefined, NOW, 60);
  assert.equal(c.s, 'U'); assert.equal(c.why, 'calved');
});
test('성과지표: 임신 확인=P, 공태·재수정=F, 15번 예: 10/6/4 → 62.5% · 추적률 80% · 민감도 50~70%', () => {
  const api = make();
  const list = [...Array(10).fill({ s: 'P', round: 1 }), ...Array(6).fill({ s: 'F', round: 1 }), ...Array(4).fill({ s: 'U', why: 'overdue', round: 1 })];
  const s = api.performanceStats(list);
  assert.equal(s.judged, 16); assert.equal(s.n, 20);
  assert.equal(s.rate, 62.5); assert.equal(s.track, 80);
  assert.equal(s.low, 50); assert.equal(s.high, 70);
});
test('성과지표: 분모 0이면 0%가 아니라 산출 불가(null)', () => {
  const s = make().performanceStats([{ s: 'W', round: 1 }]);
  assert.equal(s.rate, null); assert.equal(s.track, null); assert.equal(s.n, 0); assert.equal(s.W, 1);
});
test('성과지표: 첫 수정(1회차)만 따로 센다, 2회차는 전체에만', () => {
  const api = make({ records: [R('F1', '2026-08-01'), R('F1', '2026-08-25', 'Y')] });
  const list = api.performanceYear(api.farmCowInseminations()[0].services, '2026', NOW, 60);
  assert.equal(list.length, 2);
  assert.equal(list[0].s, 'F'); assert.equal(list[1].s, 'P');
  assert.equal(api.performanceStats(list, true).n, 1);
  assert.equal(api.performanceStats(list).n, 2);
});
test('성과지표 현황: 확정 임신·결과 대기·확인 필요·공태를 겹치지 않게 센다 (라이트 60일 / 헤비 30일)', () => {
  const tg = (n) => '00200000000' + n;
  const api = make({ records: [
    R('F1', '2026-10-20', 'Y', tg(1)),   // 임신 확인
    R('F1', '2026-11-20', null, tg(2)),  // 15일: 둘 다 대기
    R('F1', '2026-09-20', null, tg(3)),  // 76일: 둘 다 확인 필요
    R('F1', '2026-10-01', 'N', tg(4)),   // 공태
    R('F1', '2026-10-20', null, tg(5)),  // 46일: 라이트는 대기, 헤비(30일)는 확인 필요
  ] });
  const light = api.performanceStatus('F1', NOW, '2026-12-05', 60);
  assert.equal(light.total, 5);
  assert.deepEqual([light.pregnant, light.wait, light.check, light.open], [1, 2, 1, 1]);
  assert.equal(light.maxLate, 16);
  const heavy = api.performanceStatus('F1', NOW, '2026-12-05', 30, 120);
  assert.deepEqual([heavy.pregnant, heavy.wait, heavy.check, heavy.open], [1, 1, 2, 1]);
  assert.equal(heavy.recheck, 0); // 임신 확인 소(10/20)는 아직 120일 전
});

// ---- 검수 반영 (가늠·네온 2026-12-08) ----
test('성과지표: 1/1 미감정 → 2/1 재수정(Y) → 11/18 분만: 1/1은 공태(F), 2/1은 임신(P)', () => {
  const api = make({ records: [R('F1', '2026-01-01'), R('F1', '2026-02-01', 'Y')], calvings: { [TAG]: '2026-11-18' } });
  const list = api.performanceYear(api.farmCowInseminations()[0].services, '2026', NOW, 60);
  assert.equal(list.map((x) => x.s).join(), 'F,P');
});
test('성과지표: 1/1 미감정 → 2/1 미감정 재수정 → 11/18 분만: 1/1은 공태(F), 마지막 2/1만 분만 기록만 있는 미확인(U)', () => {
  const api = make({ records: [R('F1', '2026-01-01'), R('F1', '2026-02-01')], calvings: { [TAG]: '2026-11-18' } });
  const list = api.performanceYear(api.farmCowInseminations()[0].services, '2026', NOW, 60);
  assert.equal(list.map((x) => `${x.s}${x.why || ''}`).join(), 'F,Ucalved');
});
test('성과지표: 기준일 당일(late=0)은 미확인, 하루 전은 대기', () => {
  const api = make({ records: [R('F1', '2026-10-07')] }); // 12/5 기준 59일째
  const [svc] = api.farmCowInseminations()[0].services;
  assert.equal(api.performanceOutcome(svc, undefined, Date.parse('2026-12-05'), 60).s, 'W'); // 기준일(60일)은 내일
  assert.equal(api.performanceOutcome(svc, undefined, Date.parse('2026-12-05'), 59).late, 0);
  assert.equal(api.performanceOutcome(svc, undefined, Date.parse('2026-12-05'), 59).s, 'U');
});
test('성과지표(재검수): 기준일 전 재수정은 대기(W)로 분모 제외, 감정 결과 N은 바로 공태(F)', () => {
  const api = make({ records: [R('F1', '2026-12-01'), R('F1', '2026-12-05'), R('F1', '2026-11-20', 'N', '002222222222')] });
  const cows = api.farmCowInseminations();
  const a = cows.find((c) => c.cow.tag === TAG), b = cows.find((c) => c.cow.tag === '002222222222');
  const la = api.performanceYear(a.services, '2026', Date.parse('2026-12-08'), 60);
  assert.equal(la.map((x) => x.s).join(), 'W,W'); // 12/1 은 재수정이 있어도 60일 전이라 아직 판정 대상 아님
  assert.equal(api.performanceStats(la).n, 0);
  assert.equal(api.performanceYear(b.services, '2026', Date.parse('2026-12-08'), 60)[0].s, 'F');
  const later = api.performanceYear(a.services, '2026', Date.parse('2027-02-10'), 60); // 12/1 +60일 지남
  assert.equal(later[0].s, 'F');
});

// ---- 300일 분만 추정 (대표 결정 2026-12-30) ----
const roundsOf = (rows, o = {}) => { const api = make({ records: rows, ...o }), m = api.cowRounds(api.groupCowRecords(rows, (r) => r.tag)); return [rows.map((r) => m.get(r.id)), api.farmCowInseminations()[0]]; };
test('분만 추정: 299일은 2회차, 300일부터 1회차, 공태 기록이 있으면 이어짐', () => {
  assert.deepEqual(roundsOf([R('F1', '2026-01-01'), R('F1', '2026-10-27')])[0], [1, 2]); // 299일
  assert.deepEqual(roundsOf([R('F1', '2026-01-01'), R('F1', '2026-10-28')])[0], [1, 1]); // 300일
  assert.deepEqual(roundsOf([R('F1', '2026-01-01', 'N'), R('F1', '2026-10-28')])[0], [1, 2]);
  assert.deepEqual(roundsOf([R('F1', '2026-01-01'), R('F1', '2026-02-01'), R('F1', '2026-12-01'), R('F1', '2026-12-22')])[0], [1, 2, 1, 2]);
});
test('분만 추정: 연수정 어느 날에 적은 공태도 따르고, 300일은 연수정 마지막 날부터 센다', () => {
  for (const pregs of [['N', null], [null, 'N']]) {
    const [m, cow] = roundsOf([R('F1', '2026-01-01', pregs[0]), R('F1', '2026-01-02', pregs[1]), R('F1', '2026-12-01')]);
    assert.deepEqual(m, [1, 1, 2]);
    assert.equal(cow.cow.round, 2);
  }
  assert.deepEqual(roundsOf([R('F1', '2026-01-01'), R('F1', '2026-01-02'), R('F1', '2026-10-28')])[0], [1, 1, 2]);
});
test('분만 추정: 그 사이 다른 수정사의 공태 감정·수정이 있으면 추정하지 않음', () => {
  const rows = () => [R('F1', '2026-01-01'), R('F1', '2026-12-01')];
  const x = (o) => ({ ext: { x: { tag: TAG, at: '2026-05-01T09:00:00Z', ...o } } });
  assert.deepEqual(roundsOf(rows(), x({ result: 'N', svc: '' }))[0], [1, 2]);
  assert.deepEqual(roundsOf(rows(), x({ result: 'Y', svc: '2026-04-01' }))[0], [1, 2]);
  assert.deepEqual(roundsOf(rows(), x({ result: 'Y', svc: '' }))[0], [1, 1]);
  assert.deepEqual(roundsOf(rows(), x({ result: 'N', svc: '', tag: '002999999999' }))[0], [1, 1]);
});
test('분만 추정은 확정·추정 임신으로 세지 않고, 성과지표에서는 공태가 아니라 미확인', () => {
  const rows = [R('F1', '2025-11-01'), R('F1', '2025-12-01'), R('F1', '2026-11-01', 'Y')];
  const api = make({ records: rows }), sv = api.farmCowInseminations()[0].services;
  const y25 = api.conceptionYearServices(sv, '2025', Date.parse('2026-12-30')).conceptions;
  assert.equal(y25.length, 0);
  const y26 = api.conceptionYearServices(sv, '2026', Date.parse('2026-12-30')).conceptions;
  assert.equal(JSON.stringify(y26.map((s) => [s.outcome, s.round])), '[["confirmed",1]]');
  assert.equal(JSON.stringify(api.performanceYear(sv, '2025', Date.parse('2026-12-30'), 60).map((s) => s.s + (s.why || ''))), '["F","Ucalved"]');
});
test('분만 추정이 두 번 이어져도 앞 수정이 공태로 바뀌지 않음', () => {
  const api = make({ records: [R('F1', '2025-01-01'), R('F1', '2025-12-01'), R('F1', '2026-12-01')] }), sv = api.farmCowInseminations()[0].services;
  assert.equal(JSON.stringify(api.performanceYear(sv, '2025', Date.parse('2026-12-30'), 60).map((s) => s.s)), '["U","U"]');
  assert.deepEqual([...sv].map((s) => s.round), [1, 1, 1]);
});
test('presumedPrev: 단추가 가리키는 앞 수정. 임신 확인·분만 기록·공태면 없음', () => {
  const api = make(), a = R('F1', '2026-01-01');
  assert.equal(api.presumedPrev(TAG, [a], '2026-12-01')?.id, a.id);
  assert.equal(api.presumedPrev(TAG, [{ ...a, preg: 'Y' }], '2026-12-01'), null);
  assert.equal(api.presumedPrev(TAG, [{ ...a, preg: 'N' }], '2026-12-01'), null);
  assert.equal(api.presumedPrev(TAG, [a], '2026-12-01', '2026-10-10'), null);
  assert.equal(api.presumedPrev(TAG, [a], '2026-06-01'), null);
  assert.equal(api.presumedPrev(TAG, [], '2026-06-01'), null);
});
test('분만 추정: 저장할 때 남긴 타사 수정일(otherSvc)이 있으면 저장 뒤에도 회차가 이어지고, 그 수정에서도 300일이 지났으면 분만 추정', () => {
  assert.deepEqual(roundsOf([R('F1', '2026-01-01'), { ...R('F1', '2026-10-28'), otherSvc: '2026-06-01' }]).flatMap((x, i) => (i ? x.cow.round : [x])), [[1, 2], 2]);
  assert.deepEqual(roundsOf([R('F1', '2026-01-01'), { ...R('F1', '2026-12-20'), otherSvc: '2026-02-01' }])[0], [1, 1]);
  assert.deepEqual(roundsOf([R('F1', '2026-01-01'), R('F1', '2026-10-28')], { ext: { x: { tag: TAG, result: 'N', svc: '2026-01-01', at: '2026-12-01T00:00:00Z' } } })[0], [1, 2]);
});
test('성과지표: 실제 분만으로 끝난 앞 수정은 다음 산차가 분만 추정이어도 공태가 아님, 당일 적은 타사 공태(수정일 모름)도 추정을 막음', () => {
  const api = make({ records: [R('F1', '2024-02-01'), R('F1', '2025-01-01', 'Y'), R('F1', '2025-12-01')], calvings: { [TAG]: '2024-12-01' } }), sv = api.farmCowInseminations()[0].services;
  assert.equal(api.performanceYear(sv, '2024', Date.parse('2026-12-30'), 60)[0].s, 'U');
  assert.deepEqual(roundsOf([R('F1', '2026-01-01'), R('F1', '2026-10-28')], { ext: { x: { tag: TAG, result: 'N', svc: '', at: '2026-10-28T00:00:00Z' } } })[0], [1, 2]);
});
test('분만 추정: 타사 수정으로 분만한 것으로 보면 우리 앞 수정은 공태, 단추도 없음', () => {
  for (const preg of [null, 'N']) {
    const rows = [R('F1', '2025-01-01', preg), { ...R('F1', '2026-01-01'), otherSvc: '2025-02-01' }], [m, cow] = roundsOf(rows);
    assert.deepEqual(m, [1, 1]);
    const api = make({ records: rows });
    assert.equal(api.performanceYear(cow.services, '2025', Date.parse('2026-12-30'), 60)[0].s, 'F');
    assert.equal(api.presumedPrev(TAG, rows, '2026-01-01', null, '2025-02-01'), null);
  }
  assert.deepEqual(roundsOf([R('F1', '2026-01-01'), R('F1', '2026-01-02'), R('F1', '2026-01-03'), R('F1', '2026-12-01')], { ext: { x: { tag: TAG, result: 'N', svc: '2026-01-01', at: '2026-03-01T00:00:00Z' } } })[0], [1, 1, 1, 2]);
});
test('분만 추정: 타사 연수정 첫날 공태, 같은 수정일의 나중 감정, 긴 연수정 첫날 공태도 추정을 막음 (3차 검수)', () => {
  const x = (result, svc, at) => ({ tag: TAG, result, svc, at: at + 'T00:00:00Z' });
  const two = [R('F1', '2025-01-01'), { ...R('F1', '2026-01-01'), otherSvc: '2025-02-02' }];
  assert.deepEqual(roundsOf(two)[0], [1, 1]);
  assert.deepEqual(roundsOf(two, { ext: { a: x('N', '2025-02-01', '2025-03-01') } })[0], [1, 2]);
  const one = [R('F1', '2025-01-01'), R('F1', '2026-01-01')];
  assert.deepEqual(roundsOf(one, { ext: { a: x('Y', '2025-02-01', '2025-03-01'), b: x('N', '2025-02-01', '2025-04-01') } })[0], [1, 2]);
  assert.deepEqual(roundsOf(one, { ext: { a: x('N', '2025-02-01', '2025-03-01'), b: x('Y', '2025-02-01', '2025-04-01') } })[0], [1, 1]);
  const five = ['01', '02', '03', '04', '05'].map((d) => R('F1', '2026-01-' + d));
  assert.deepEqual(roundsOf([...five, R('F1', '2026-12-01')], { ext: { a: x('N', '2026-01-01', '2026-03-01') } })[0], [1, 1, 1, 1, 1, 2]);
  // 사흘 앞 다른 발정의 공태는 막지 않음
  assert.deepEqual(roundsOf([R('F1', '2026-01-01'), R('F1', '2026-01-04'), R('F1', '2026-12-01')], { ext: { a: x('N', '2026-01-01', '2026-01-03') } })[0], [1, 2, 1]);
  // 우리 수정 다음 날의 타사 수정이면 그날부터 센다
  assert.deepEqual(roundsOf([R('F1', '2026-01-01'), { ...R('F1', '2026-10-28'), otherSvc: '2026-01-02' }])[0], [1, 2]);
});
