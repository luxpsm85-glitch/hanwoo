// 시트 스크립트(Code.gs) upsert 의 메모 patch 시험: node --test tests/sheet_memo.test.mjs
// 진짜 시트에 연결하지 않고, 시트 읽기·쓰기만 가짜로 바꿔 upsert 로직을 시험한다. Code.gs 가 이 저장소 밖(../../sheet)에 있어 없으면 건너뜀.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'sheet', 'Code.gs');
const have = fs.existsSync(file);

function make(rows) {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(file, 'utf8') + '\nthis.api = { upsert, COL, ALL_COLS, REC_COLS };', ctx);
  const written = { data: null, idx: null }, logs = [];
  vm.runInContext('recSheet = () => ({}); ', ctx);
  ctx.readAll = () => rows.map((r) => r.slice());
  ctx.writeRows = (sh, data, idx) => { written.data = data; written.idx = [...idx]; };
  ctx.addLogs = (l) => logs.push(...l);
  return { api: ctx.api, written, logs };
}
const rowOf = (api, o) => { const r = api.ALL_COLS.map(() => ''); for (const [k, v] of Object.entries(o)) r[api.COL[k]] = String(v); return r; };

test('upsert patch:memo: 줄이 있으면 메모·시트반영일시만 바꾸고 단가·수금·감정은 시트 값 유지', { skip: !have }, () => {
  const probe = make([]).api;
  const old = rowOf(probe, { id: 'r-x', date: '2026-12-06', farmId: 'F1', farm: '농장', tag: 'T1', kpn: 'K1', price: 110000, received: 95000, paid: 'false', preg: 'Y', memo: '옛', aiState: '등록완료', aiKey: '2026-12-06|F1|농장|T1|K1', updated: 'old' });
  const { api, written, logs } = make([old]);
  const res = api.upsert([{ id: 'r-x', patch: 'memo', memo: '새 메모', price: 50000, received: 0, preg: null, kpn: 'ZZ', date: '2026-01-01' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(res.saved)), ['r-x']);
  assert.equal(res.states['r-x'], '등록완료');
  const row = written.data[0];
  assert.equal(row[api.COL.memo], '새 메모');
  assert.notEqual(row[api.COL.updated], 'old');
  for (const k of ['price', 'received', 'preg', 'kpn', 'date', 'aiState', 'aiKey', 'paid']) assert.equal(row[api.COL[k]], old[api.COL[k]], k);
  assert.deepEqual(written.idx, [0]);
  assert.equal(logs.length, 0);
});
test('upsert patch:memo: 줄이 없으면 지금처럼 새 줄 추가, 표시 없으면 전체 덮어씀(옛 동작)', { skip: !have }, () => {
  const probe = make([]).api;
  const a = make([]);
  const r1 = a.api.upsert([{ id: 'r-n', patch: 'memo', memo: 'm', date: '2026-12-06', farmId: 'F1', farm: '농장', tag: 'T1', kpn: 'K1', price: 50000 }]);
  assert.deepEqual(JSON.parse(JSON.stringify(r1.saved)), ['r-n']);
  assert.equal(a.written.data.length, 1);
  assert.equal(a.written.data[0][probe.COL.price], '50000'); assert.equal(a.written.data[0][probe.COL.aiState], '미등록');
  const old = rowOf(probe, { id: 'r-x', date: '2026-12-06', farmId: 'F1', farm: '농장', tag: 'T1', kpn: 'K1', price: 110000, memo: '옛', aiState: '미등록' });
  const b = make([old]);
  b.api.upsert([{ id: 'r-x', memo: '새', price: 50000, date: '2026-12-06', farmId: 'F1', farm: '농장', tag: 'T1', kpn: 'K1' }]);
  assert.equal(b.written.data[0][probe.COL.price], '50000'); assert.equal(b.written.data[0][probe.COL.memo], '새');
});
