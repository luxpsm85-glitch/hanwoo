// 분만 경계와 감정 상태(pstate): 분만 앞 발정의 임신이 분만 뒤 미감정 수정을 가리지 않는지: node tests/rounds.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const lines = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n').split('\n');
const grab = (name) => { const h = lines.filter((l) => l.startsWith(`const ${name} =`)); assert.equal(h.length, 1, name); return h[0]; };
const refreshLine = lines.find((l) => l.startsWith('function refreshLater('));
const all = lines.join('\n'), presumedSrc = all.slice(all.indexOf('function presumedCalved('), all.indexOf('// 날짜순 기록에서 i번째'));
function env(calvings, ext = {}) {
  const ctx = { extPregMap: () => ext, validExt: (e) => !!e, extDay: (e) => e.svc || e.at.slice(0, 10), LS: { get: (k, d) => (k === 'calvings' ? calvings : d) }, allRecs: () => [] };
  vm.createContext(ctx);
  vm.runInContext(['PREG_FROM', 'dayGap', 'crossesCalving', 'calvDay', 'heatStart', 'heatEnd', 'calvedLater', 'pstate', 'CALVED_GAP_DAY'].map(grab).join('\n') + '\nlet LATER = new Map(); let BYTAG = new Map(); let CALV = {};\n' + refreshLine + '\n' + presumedSrc + '\nthis.api = { pstate, refreshLater };', ctx);
  return ctx.api;
}
const R = (id, date, preg = null) => ({ id, tag: '002111111111', farmId: 'F1', farm: 'F1', date, preg, created: date + 'T09:00:00Z' });
test('분만 기록이 있으면 분만 뒤 미감정 수정은 앞 발정 임신과 무관하게 감정대기', () => {
  const rs = [R('a', '2026-10-17', 'Y'), R('b', '2026-10-18')];
  const api = env({ '002111111111': '2026-10-18' });
  api.refreshLater(rs);
  assert.equal(api.pstate(rs[1]), null);
  assert.equal(api.pstate(rs[0]), 'Y');
});
test('분만 기록이 없으면 같은 발정(연수정)으로 보아 임신을 따름 (기존 동작)', () => {
  const rs = [R('a', '2026-10-17', 'Y'), R('b', '2026-10-18')];
  const api = env({});
  api.refreshLater(rs);
  assert.equal(api.pstate(rs[1]), 'Y');
});
test('분만 당일 수정과 분만 전 연수정은 따로 취급, 분만 전끼리는 그대로 묶임', () => {
  const rs = [R('a', '2026-10-16', 'Y'), R('b', '2026-10-17'), R('c', '2026-10-18')];
  const api = env({ '002111111111': '2026-10-18' });
  api.refreshLater(rs);
  assert.equal(api.pstate(rs[1]), 'Y'); // 분만 전 같은 발정
  assert.equal(api.pstate(rs[2]), null); // 분만 당일 수정은 새 주기
});
test('300일 분만 추정: 앞 수정은 재수정 공태(R)가 아니라 분만 추정(C), 공태 기록·299일·앞 발정은 그대로', () => {
  const st = (rs, ext) => { const api = env({}, ext); api.refreshLater(rs); return rs.map((r) => api.pstate(r)); };
  assert.deepEqual(st([R('a', '2026-01-01'), R('b', '2026-10-28')]), ['C', null]);
  assert.deepEqual(st([R('a', '2026-01-01'), R('b', '2026-10-27')]), ['R', null]);
  assert.deepEqual(st([R('a', '2026-01-01', 'N'), R('b', '2026-10-28')]), ['N', null]);
  assert.deepEqual(st([R('a', '2026-01-01'), R('b', '2026-01-02', 'N'), R('c', '2026-12-01')]), ['R', 'N', null]);
  assert.deepEqual(st([R('a', '2026-01-01'), R('b', '2026-02-01'), R('c', '2026-12-15')]), ['R', 'C', null]);
});
test('300일 뒤 재수정: 연수정 한쪽의 임신 확인을 따르고(분만 추정 아님), 타사 수정이 있었으면 재수정 공태', () => {
  const st = (rs) => { const api = env({}); api.refreshLater(rs); return rs.map((r) => api.pstate(r)); };
  assert.deepEqual(st([R('a', '2026-01-01', 'Y'), R('b', '2026-01-02'), R('c', '2026-12-01')]), ['Y', 'Y', null]);
  assert.deepEqual(st([R('a', '2026-01-01'), { ...R('b', '2026-10-28'), otherSvc: '2026-06-01' }]), ['R', null]);
});
test('타사 수정으로 분만 추정이면 우리 앞 수정은 재수정 공태(R)', () => {
  const api = env({}), rs = [R('a', '2025-01-01'), { ...R('b', '2026-01-01'), otherSvc: '2025-02-01' }];
  api.refreshLater(rs);
  assert.deepEqual(rs.map((r) => api.pstate(r)), ['R', null]);
});
