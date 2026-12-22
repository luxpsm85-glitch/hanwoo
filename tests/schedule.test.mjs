// 일정 날짜 미정 할 일 자동 시험: node tests/schedule.test.mjs
// index.html 의 실제 코드를 잘라 vm 에서 평가한다 (함수를 복사해 두지 않음).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const html = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
function between(start, end) {
  const a = html.indexOf(start), b = html.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `index.html 에서 ${start} ~ ${end} 를 찾지 못함`);
  return html.slice(a, b);
}

const src = between('const SCHEDULE_TODO =', 'function tomorrow()');

function env() {
  const ctx = { LS: { get: () => [] } };
  vm.createContext(ctx);
  vm.runInContext(`${src}\nthis.api = { SCHEDULE_TODO, isTodoSchedule, scheduleSorted, todoCounts, moveScheduleItem, clearDoneTodos };`, ctx);
  return ctx.api;
}

test('isTodoSchedule: 날짜가 비었거나 half가 todo면 날짜 미정으로 판별', () => {
  const api = env();
  assert.equal(api.isTodoSchedule({ date: '', half: 'todo', text: '가농장 감정' }), true);
  assert.equal(api.isTodoSchedule({ date: '', half: 'am', text: '나농장 감정' }), true);
  assert.equal(api.isTodoSchedule({ date: '2026-12-22', half: 'todo', text: '다농장 감정' }), true);
  assert.equal(api.isTodoSchedule({ date: '2026-12-22', half: 'am', text: '가농장 수정' }), false);
  assert.equal(api.isTodoSchedule({ date: '2026-12-22', half: 'pm', text: '나농장 수정' }), false);
});

test('scheduleSorted: 날짜 미정 할 일은 미완료 먼저, order→created 순 정렬', () => {
  const api = env();
  const all = [
    { id: '1', date: '', half: 'todo', text: '가농장 감정', done: true, order: 0, created: '2026-12-22T01:00:00Z' },
    { id: '2', date: '', half: 'todo', text: '나농장 감정', done: false, order: 2, created: '2026-12-22T02:00:00Z' },
    { id: '3', date: '', half: 'todo', text: '다농장 감정', done: false, order: 1, created: '2026-12-22T03:00:00Z' },
    { id: '4', date: '2026-12-22', half: 'am', text: '라농장 수정', done: false, order: 0, created: '2026-12-22T00:00:00Z' },
  ];
  assert.deepEqual(api.scheduleSorted(all, '', 'todo').map((r) => r.id), ['3', '2', '1']);
  assert.deepEqual(api.scheduleSorted(all, '2026-12-22', 'am').map((r) => r.id), ['4']);
});

test('todoCounts: 날짜 미정 할 일만 세고 일반 날짜 일정은 제외', () => {
  const api = env();
  const all = [
    { id: '1', date: '', half: 'todo', text: '가농장 감정', done: false, order: 0 },
    { id: '2', date: '', half: 'todo', text: '나농장 감정', done: true, order: 1 },
    { id: '3', date: '', half: 'todo', text: '다농장 감정', done: false, order: 2 },
    { id: '4', date: '2026-12-22', half: 'am', text: '라농장 수정', done: false, order: 0 },
  ];
  assert.deepEqual({ ...api.todoCounts(all) }, { total: 3, open: 2, done: 1 });
});

test('moveScheduleItem: 날짜 미정 → 특정 날짜 오전/오후 이동 및 order 재정렬', () => {
  const api = env();
  const all = [
    { id: 't1', date: '', half: 'todo', text: '가농장 감정', done: false, order: 0, created: '2026-12-22T01:00:00Z' },
    { id: 't2', date: '', half: 'todo', text: '나농장 감정', done: false, order: 1, created: '2026-12-22T02:00:00Z' },
    { id: 'd1', date: '2026-12-23', half: 'am', text: '다농장 수정', done: false, order: 0, created: '2026-12-22T00:00:00Z' },
  ];
  const moved = api.moveScheduleItem(all, 't1', '2026-12-23', 'am');
  assert.equal(moved.date, '2026-12-23');
  assert.equal(moved.half, 'am');
  assert.deepEqual(api.scheduleSorted(all, '2026-12-23', 'am').map((r) => [r.id, r.order]), [['d1', 0], ['t1', 1]]);
  assert.deepEqual(api.scheduleSorted(all, '', 'todo').map((r) => [r.id, r.order]), [['t2', 0]]);
});

test('moveScheduleItem: 날짜 일정 → 날짜 미정으로 미루기 및 내부 순서 이동', () => {
  const api = env();
  const all = [
    { id: 'd1', date: '2026-12-22', half: 'am', text: '가농장 감정', done: false, order: 0, created: '2026-12-22T01:00:00Z' },
    { id: 'd2', date: '2026-12-22', half: 'am', text: '나농장 수정', done: false, order: 1, created: '2026-12-22T02:00:00Z' },
    { id: 't1', date: '', half: 'todo', text: '다농장 감정', done: false, order: 0, created: '2026-12-22T00:00:00Z' },
  ];
  api.moveScheduleItem(all, 'd1', '', 'todo', 't1');
  assert.deepEqual(api.scheduleSorted(all, '', 'todo').map((r) => [r.id, r.order]), [['d1', 0], ['t1', 1]]);
  assert.deepEqual(api.scheduleSorted(all, '2026-12-22', 'am').map((r) => [r.id, r.order]), [['d2', 0]]);
  assert.equal(api.moveScheduleItem(all, 'missing', '2026-12-22', 'pm'), null);
});

test('clearDoneTodos: 완료된 날짜 미정 할 일만 지우고 일반 날짜 완료 일정은 유지', () => {
  const api = env();
  const all = [
    { id: 't1', date: '', half: 'todo', text: '가농장 감정', done: true, order: 0 },
    { id: 't2', date: '', half: 'todo', text: '나농장 감정', done: false, order: 1 },
    { id: 'd1', date: '2026-12-22', half: 'am', text: '다농장 수정', done: true, order: 0 },
  ];
  const removed = api.clearDoneTodos(all);
  assert.equal(removed, 1);
  assert.deepEqual(all.map((r) => r.id), ['t2', 'd1']);
});

test('index.html <script> 문법 오류가 없다', () => {
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m, '<script> 태그를 찾지 못함');
  new Function(m[1]);
});
