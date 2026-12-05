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
function make({ records = [], calvings = {}, farms = [] } = {}) {
  const ctx = {
    LS: { get: (k, d) => (k === 'calvings' ? calvings : d) },
    records: () => records, FARMS: farms, PRESUMED_PREG_DAYS: PRESUMED,
    validDay: (t) => /^\d{4}-\d{2}-\d{2}$/.test(t || ''),
    cowTag: (c) => c.mid + c.nine,
  };
  vm.createContext(ctx);
  const src = ['dayGap', 'compareCowRecords', 'farmCowKey', 'crossesCalving'].map(line).join('\n') + '\nlet farmCowInseminationsCache;\n'
    + ['lastStintRows', 'calvingOf', 'nextCowRound', 'cowRounds', 'groupCowRecords', 'farmCowInseminations', 'supersededCows', 'conceptionOutcome', 'conceptionYearServices', 'conceptionStats'].map(fn).join('\n')
    + '\nthis.api = { lastStintRows, nextCowRound, cowRounds, groupCowRecords, farmCowInseminations, supersededCows, conceptionYearServices, conceptionStats };';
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
