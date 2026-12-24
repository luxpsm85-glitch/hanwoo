// 다른 수정사 감정 자동 시험: node tests/extpreg.test.mjs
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
  return html.slice(a, html.indexOf('\n}\n', a) + 3);
}
function line(name) {
  const hits = html.split('\n').filter((l) => l.startsWith(`const ${name} =`));
  assert.equal(hits.length, 1, `const ${name} 한 줄을 찾지 못함`);
  return hits[0];
}
function make({ ext = {}, cows = [], calvings = {} } = {}) {
  const store = { extPreg: JSON.stringify(ext) };
  const ctx = {
    localStorage: { getItem: (k) => store[k] ?? null },
    LS: { get: (k, d) => (k === 'calvings' ? calvings : d) },
    farmCowInseminations: () => cows, otherServices: () => new Map(),
    validDay: (t) => /^\d{4}-\d{2}-\d{2}$/.test(t || '') && !Number.isNaN(Date.parse(t)),
    localDay: (iso) => String(iso).slice(0, 10),
    today: () => '2026-12-09',
  };
  vm.createContext(ctx);
  vm.runInContext([line('validExt'), line('extDay'), line('extPregMap')].join('\n') + '\n'
    + ['extPregRead', 'calvingOf', 'currentExt', 'extEffective', 'parseSvcDay'].map(fn).join('\n')
    + '\nthis.api = { extEffective, parseSvcDay };', ctx);
  return ctx.api;
}
const TAG = '002111111111';
const E = (o) => ({ farmId: 'F1', tag: TAG, result: 'Y', at: '2026-12-09T01:00:00Z', svc: '', ...o });
const cow = (lastDate, tag = TAG) => ({ cow: { tag, lastDate } });

test('수정일 입력 형식', () => {
  const { parseSvcDay } = make();
  const day = '2026-12-09';
  assert.equal(parseSvcDay('', day), '');
  assert.equal(parseSvcDay('1105', day), '2026-11-05');
  assert.equal(parseSvcDay('11/5', day), '2026-11-05');
  assert.equal(parseSvcDay('20261105', day), '2026-11-05');
  assert.equal(parseSvcDay('1231', day), '2025-12-31'); // 연도 없이 오늘 뒤면 작년
  assert.equal(parseSvcDay('2027-01-01', day), undefined); // 미래
  assert.equal(parseSvcDay('0230', day), undefined); // 없는 날
  assert.equal(parseSvcDay('abc', day), undefined);
});

test('앱 기록이 없는 소: 다른 수정사 감정이 그대로 쓰임', () => {
  const m = make({ ext: { a: E() } }).extEffective('2026-12-09');
  assert.equal(m.get(TAG).result, 'Y');
  assert.equal(m.get(TAG).d, '2026-12-09'); // 수정일 모르면 감정한 날이 기준
});

test('앱 수정 기록이 더 늦으면 다른 수정사 감정은 무시', () => {
  const m = make({ ext: { a: E({ svc: '2026-10-01' }) }, cows: [cow('2026-11-20')] }).extEffective('2026-12-09');
  assert.equal(m.has(TAG), false);
});

test('같은 날 농가 목록 날짜(다른 수정사 수정일)는 감정이 덮음', () => {
  const m = make({ ext: { a: E({ svc: '2026-10-01' }) }, cows: [cow('2026-10-01')] }).extEffective('2026-12-09');
  assert.equal(m.get(TAG).svc, '2026-10-01');
});

test('가장 최근 감정 1건만 · 지운 감정은 빠짐', () => {
  const ext = { a: E({ at: '2026-11-01T01:00:00Z' }), b: E({ result: 'N', at: '2026-12-01T01:00:00Z' }), c: { deleted: true, at: '2026-12-08T00:00:00Z' } };
  assert.equal(make({ ext }).extEffective('2026-12-09').get(TAG).result, 'N');
});

test('임신 뒤 분만 기록: calved 표시, 공태 감정은 분만 뒤 무시', () => {
  const y = make({ ext: { a: E({ svc: '2026-01-05' }) }, calvings: { [TAG]: '2026-10-15' } }).extEffective('2026-12-09');
  assert.equal(y.get(TAG).calved, '2026-10-15');
  const n = make({ ext: { a: E({ result: 'N', at: '2026-03-01T00:00:00Z' }) }, calvings: { [TAG]: '2026-10-15' } }).extEffective('2026-12-09');
  assert.equal(n.has(TAG), false);
});

test('수정일을 모르면 감정한 날 분만도 분만으로 인정', () => {
  const m = make({ ext: { a: E() }, calvings: { [TAG]: '2026-12-09' } }).extEffective('2026-12-09');
  assert.equal(m.get(TAG).calved, '2026-12-09');
});

test('불완전한 날짜는 거부', () => {
  const { parseSvcDay } = make();
  assert.equal(parseSvcDay('2026-112', '2026-12-09'), undefined);
  assert.equal(parseSvcDay('2026.11.2', '2026-12-09'), '2026-11-02');
});
