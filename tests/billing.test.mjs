// 돈 계산 자동 시험: node tests/billing.test.mjs
// index.html 의 실제 코드를 읽어 vm 에서 평가한다 (함수를 복사해 두지 않음).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const html = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
const lines = html.split(/\r?\n/);
// 한 줄짜리 `const NAME = ...;` 선언을 실제 파일에서 가져온다
function grab(name) {
  const hits = lines.filter((l) => l.startsWith(`const ${name} =`));
  assert.equal(hits.length, 1, `index.html 에서 const ${name} 한 줄을 찾지 못함 (${hits.length}개)`);
  assert.ok(/;\s*(\/\/.*)?$/.test(hits[0]), `${name} 선언이 한 줄로 끝나지 않음: 시험 코드를 고쳐야 함`);
  return hits[0];
}
const refreshLine = lines.find((l) => l.startsWith('function refreshLater('));
assert.ok(refreshLine, 'refreshLater 를 찾지 못함');

// 가짜 저장소: 설정만 채운다
const presumedSrc = lines.join('\n').match(/function presumedCalved\([\s\S]*?\n\}/)[0];
function makeEnv(settings = {}, recs = []) {
  const store = { ...settings };
  const ctx = {
    LS: { get: (k, d) => (k in store ? store[k] : d) },
    allRecs: () => recs, extPregMap: () => ({}),
    won: (n) => String(n),
  };
  vm.createContext(ctx);
  const src = ['PREG_FROM', 'respFee', 'respStartOf', 'isNewR', 'billable', 'remainingDue', 'due', 'dayGap', 'crossesCalving', 'calvDay', 'heatStart', 'heatEnd', 'calvedLater', 'CALVED_GAP_DAY', 'pstate', 'canFirst', 'records']
    .map(grab).join('\n')
    + '\nlet LATER = new Map(); let BYTAG = new Map();\n' + refreshLine + '\n' + presumedSrc
    + '\nthis.api = { respFee, respStartOf, isNewR, billable, remainingDue, due, pstate, canFirst, records, refreshLater, PREG_FROM };';
  vm.runInContext(src, ctx);
  return ctx.api;
}
const R = (o) => ({ id: 'x', farm: 'A', tag: '123456789', date: '2026-10-10', price: 0, discount: 0, received: 0, paid: false, resp: false, preg: null, ...o });

// ---------- 일반 수정 ----------
test('일반: 단가>0 이면 청구', () => {
  const a = makeEnv();
  assert.equal(a.due(R({ price: 60000 })), 60000);
  assert.equal(a.billable(R({ price: 60000 })), true);
});
test('일반: 단가 0 이면 청구 0', () => assert.equal(makeEnv().due(R({ price: 0 })), 0));
test('일반: 수금(paid)하면 미수 0', () => assert.equal(makeEnv().due(R({ price: 60000, paid: true })), 0));
test('일반: 할인 차감', () => assert.equal(makeEnv().due(R({ price: 60000, discount: 10000 })), 50000));
test('일반: 받은 금액 차감', () => assert.equal(makeEnv().due(R({ price: 60000, received: 20000 })), 40000));
test('일반: 할인+받은금액 함께 차감', () => assert.equal(makeEnv().due(R({ price: 60000, discount: 10000, received: 20000 })), 30000));
test('일반: 차감이 단가보다 커도 음수 없음', () => {
  const a = makeEnv();
  assert.equal(a.remainingDue(R({ price: 60000, discount: 50000, received: 50000 })), 0);
  assert.equal(a.due(R({ price: 60000, received: 70000 })), 0);
});
test('일반: 숫자 아닌 칸(undefined, 문자열)도 안전하게 처리', () => {
  const a = makeEnv();
  assert.equal(a.remainingDue({ price: '60000', discount: undefined, received: '' }), 60000);
  assert.equal(a.remainingDue({}), 0);
});

// ---------- 옛 방식 책임수정 ----------
test('옛 책임수정: 임신 Y 일 때만 청구', () => {
  const a = makeEnv();
  assert.equal(a.due(R({ resp: true, preg: 'Y', price: 100000 })), 100000);
  for (const p of ['N', 'R', 'O', null]) assert.equal(a.due(R({ resp: true, preg: p, price: 100000 })), 0, `preg=${p}`);
});
test('옛 책임수정: 임신 Y 라도 수금하면 0, 받은금액·할인 차감', () => {
  const a = makeEnv();
  assert.equal(a.due(R({ resp: true, preg: 'Y', price: 100000, paid: true })), 0);
  assert.equal(a.due(R({ resp: true, preg: 'Y', price: 100000, received: 30000, discount: 10000 })), 60000);
});
test('옛 책임수정: 설정이 없는 농가는 날짜가 미래여도 옛 방식', () => {
  const a = makeEnv();
  assert.equal(a.isNewR(R({ resp: true, date: '2030-01-01', price: 120000 })), false);
  assert.equal(a.due(R({ resp: true, date: '2030-01-01', price: 120000 })), 0);
});

// ---------- 새 방식 책임수정 ----------
const NEW = { respFees: { A: 120000 }, respStart: { A: '2026-11-01' } };
test('새 책임수정: 시작일 이후, 단가>0 이면 청구 (임신 여부 무관)', () => {
  const a = makeEnv(NEW);
  const r = R({ resp: true, date: '2026-11-05', price: 120000, preg: null });
  assert.equal(a.isNewR(r), true);
  assert.equal(a.due(r), 120000);
});
test('새 책임수정: 시작일 당일도 새 방식', () => {
  const a = makeEnv(NEW);
  assert.equal(a.isNewR(R({ resp: true, date: '2026-11-01' })), true);
  assert.equal(a.due(R({ resp: true, date: '2026-11-01', price: 120000 })), 120000);
});
test('새 책임수정: 시작일 전날은 옛 방식 (임신 Y 만 청구)', () => {
  const a = makeEnv(NEW);
  assert.equal(a.isNewR(R({ resp: true, date: '2026-10-31' })), false);
  assert.equal(a.due(R({ resp: true, date: '2026-10-31', price: 100000, preg: null })), 0);
  assert.equal(a.due(R({ resp: true, date: '2026-10-31', price: 100000, preg: 'Y' })), 100000);
});
test('새 책임수정: 재수정(price 0)은 따로 받지 않음, 임신 Y 여도 0', () => {
  const a = makeEnv(NEW);
  assert.equal(a.due(R({ resp: true, date: '2026-11-10', price: 0 })), 0);
  assert.equal(a.due(R({ resp: true, date: '2026-11-10', price: 0, preg: 'Y' })), 0);
});
test('새 책임수정: 임신 Y 여도 저장된 금액만 청구 (100,000 으로 안 바뀜)', () => {
  const a = makeEnv(NEW);
  assert.equal(a.due(R({ resp: true, date: '2026-11-10', price: 120000, preg: 'Y' })), 120000);
});
test('새 책임수정: respMode new 는 시작일 전·설정 없이도 새 방식', () => {
  const a = makeEnv();
  const r = R({ resp: true, respMode: 'new', date: '2020-01-01', price: 120000 });
  assert.equal(a.isNewR(r), true);
  assert.equal(a.due(r), 120000);
  assert.equal(a.due(R({ resp: true, respMode: 'new', price: 0, preg: 'Y' })), 0);
});
test('새 책임수정: 수금·받은 금액·할인 차감', () => {
  const a = makeEnv(NEW);
  const base = { resp: true, date: '2026-11-10', price: 120000 };
  assert.equal(a.due(R({ ...base, paid: true })), 0);
  assert.equal(a.due(R({ ...base, received: 50000, discount: 10000 })), 60000);
});
test('새 책임수정: 책임수정이 아닌 기록은 시작일 이후여도 일반 수정', () => {
  const a = makeEnv(NEW);
  assert.equal(a.isNewR(R({ resp: false, date: '2026-11-10' })), false);
  assert.equal(a.due(R({ resp: false, date: '2026-11-10', price: 60000 })), 60000);
});

// ---------- 경계: 설정 ----------
test('경계: 금액 0 인 설정은 단가 없음 -> 옛 방식', () => {
  const a = makeEnv({ respFees: { A: 0 }, respStart: { A: '2026-11-01' } });
  assert.equal(a.respFee('A'), 0);
  assert.equal(a.isNewR(R({ resp: true, date: '2026-11-10' })), false);
});
test('경계: 단가는 있으나 시작일이 없으면 옛 방식', () => {
  const a = makeEnv({ respFees: { A: 120000 } });
  assert.equal(a.respStartOf('A'), '');
  assert.equal(a.isNewR(R({ resp: true, date: '2026-11-10' })), false);
});
test('경계: 농가명 공백·쉼표·한글이 있어도 이름이 같으면 설정을 찾음', () => {
  for (const name of ['한울 농장', '김,박농장', ' 앞공백']) {
    const a = makeEnv({ respFees: { [name]: 120000 }, respStart: { [name]: '2026-11-01' } });
    assert.equal(a.respFee(name), 120000, name);
    assert.equal(a.isNewR(R({ farm: name, resp: true, date: '2026-11-02' })), true, name);
    assert.equal(a.respFee(name + 'x'), 0);
  }
});
test('경계: 설정 금액이 문자열/이상한 값이어도 안전', () => {
  const a = makeEnv({ respFees: { A: '120000', B: 'abc', C: -5 } });
  assert.equal(a.respFee('A'), 120000);
  assert.equal(a.respFee('B'), 0);
  assert.equal(a.respFee('C'), 0);
});
test('경계: 삭제된 기록은 records() 에서 빠져 계산 대상이 아님', () => {
  const recs = [R({ id: '1', price: 60000 }), R({ id: '2', price: 60000, deleted: true })];
  const a = makeEnv({}, recs);
  assert.deepEqual(a.records().map((r) => r.id), ['1']);
  assert.equal(a.records().reduce((s, r) => s + a.due(r), 0), 60000);
});

// ---------- 감정 상태 pstate ----------
test('pstate: 직접 입력(Y/N) 우선', () => {
  const a = makeEnv();
  a.refreshLater([]);
  assert.equal(a.pstate(R({ preg: 'Y' })), 'Y');
  assert.equal(a.pstate(R({ preg: 'N' })), 'N');
});
test('pstate: 같은 소에 뒤 수정 기록이 있으면 R (재수정 자동 공태)', () => {
  const a = makeEnv();
  const r1 = R({ id: '1', date: '2026-10-01' }), r2 = R({ id: '2', date: '2026-10-22' });
  a.refreshLater([r1, r2]);
  assert.equal(a.pstate(r1), 'R');
  assert.equal(a.pstate(r2), null);
});
test('pstate: 오래된 일반 기록(hist, PREG_FROM 이전)은 O, 당일 경계는 대기(null)', () => {
  const a = makeEnv();
  a.refreshLater([]);
  assert.equal(a.pstate(R({ hist: true, date: '2026-08-26' })), 'O');
  assert.equal(a.pstate(R({ hist: true, date: a.PREG_FROM })), null);
});
test('pstate: 책임수정 기록, hist 아닌 기록은 오래돼도 O 가 아님', () => {
  const a = makeEnv();
  a.refreshLater([]);
  assert.equal(a.pstate(R({ hist: true, resp: true, date: '2026-08-01' })), null);
  assert.equal(a.pstate(R({ hist: false, date: '2026-08-01' })), null);
});

test('pstate: 다음 날 연수정은 같은 발정 (R 아님), 2일 뒤 수정이 있으면 R (2026-12-01 대표 결정)', () => {
  const a = makeEnv();
  const r1 = R({ id: '1', date: '2026-10-01' }), r2 = R({ id: '2', date: '2026-10-02' }), r3 = R({ id: '3', date: '2026-10-03' });
  a.refreshLater([r1, r2]);
  assert.equal(a.pstate(r1), null);
  assert.equal(a.pstate(r2), null);
  a.refreshLater([r1, r3]);
  assert.equal(a.pstate(r1), 'R');
});
test('pstate: 1·2·3일 이어진 연수정은 한 발정 (첫 건도 R 아님)', () => {
  const a = makeEnv();
  const r1 = R({ id: '1', date: '2026-10-01' }), r2 = R({ id: '2', date: '2026-10-02' }), r3 = R({ id: '3', date: '2026-10-03' }), r4 = R({ id: '4', date: '2026-10-21' });
  a.refreshLater([r1, r2, r3]);
  assert.equal(a.pstate(r1), null);
  a.refreshLater([r1, r2, r3, r4]);
  assert.equal(a.pstate(r1), 'R');
  assert.equal(a.pstate(r3), 'R');
});
test('pstate: 1일차 감정(Y)은 이어진 3일차까지 따름', () => {
  const a = makeEnv();
  const r1 = R({ id: '1', date: '2026-10-01', preg: 'Y' }), r2 = R({ id: '2', date: '2026-10-02' }), r3 = R({ id: '3', date: '2026-10-03' });
  a.refreshLater([r1, r2, r3]);
  assert.equal(a.pstate(r2), 'Y');
  assert.equal(a.pstate(r3), 'Y');
});
test('pstate: 같은 발정에 임신·공태가 섞이면 미판정 기록은 임신을 따름 (수태율과 같은 규칙)', () => {
  const a = makeEnv();
  const r1 = R({ id: '1', date: '2026-10-01', preg: 'Y' }), r2 = R({ id: '2', date: '2026-10-02', preg: 'N' }), r3 = R({ id: '3', date: '2026-10-03' });
  a.refreshLater([r2, r1, r3]);
  assert.equal(a.pstate(r3), 'Y');
  a.refreshLater([r1, r2, r3]);
  assert.equal(a.pstate(r3), 'Y');
});
test('pstate: 같은 발정의 다른 기록에 감정이 있으면 그 결과를 따름, 청구는 각 기록의 preg만', () => {
  const a = makeEnv();
  const r1 = R({ id: '1', date: '2026-10-01', resp: true, price: 0 }), r2 = R({ id: '2', date: '2026-10-02', preg: 'Y', resp: true, price: 100000 });
  a.refreshLater([r1, r2]);
  assert.equal(a.pstate(r1), 'Y');
  assert.equal(a.billable(r1), false);
});

// ---------- [첫 수정 120,000으로] 버튼 (canFirst) ----------
const SET_AT = '2026-11-01T00:00:00.000Z';
const FIRST = { ...NEW, respSetAt: { A: SET_AT } };
const fr = (o = {}) => R({ resp: true, date: '2026-11-05', created: '2026-10-31T12:00:00.000Z', price: 0, ...o });
test('첫수정 버튼: 모든 조건이 맞으면 보임', () => assert.ok(makeEnv(FIRST).canFirst(fr())));
test('첫수정 버튼: 시작일 전 기록은 안 보임, 당일은 보임', () => {
  const a = makeEnv(FIRST);
  assert.ok(!a.canFirst(fr({ date: '2026-10-31' })));
  assert.ok(a.canFirst(fr({ date: '2026-11-01' })));
});
test('첫수정 버튼: 단가가 0 이 아니면 안 보임', () => assert.ok(!makeEnv(FIRST).canFirst(fr({ price: 120000 }))));
test('첫수정 버튼: 받은 돈/할인/분할수금/수금완료가 있으면 안 보임', () => {
  const a = makeEnv(FIRST);
  assert.ok(!a.canFirst(fr({ received: 1 })));
  assert.ok(!a.canFirst(fr({ discount: 1 })));
  assert.ok(!a.canFirst(fr({ pays: [{ amount: 1 }] })));
  assert.ok(!a.canFirst(fr({ paid: true })));
});
test('첫수정 버튼: created 가 설정 시각 이후이거나 없으면 안 보임', () => {
  const a = makeEnv(FIRST);
  assert.ok(!a.canFirst(fr({ created: '2026-11-02T00:00:00.000Z' })));
  assert.ok(!a.canFirst(fr({ created: SET_AT })));
  assert.ok(!a.canFirst(fr({ created: undefined })));
});
test('첫수정 버튼: 임신 Y 이거나 respMode new 이면 안 보임', () => {
  const a = makeEnv(FIRST);
  assert.ok(!a.canFirst(fr({ preg: 'Y' })));
  assert.ok(!a.canFirst(fr({ respMode: 'new' })));
  assert.ok(a.canFirst(fr({ preg: 'N' })));
});
test('첫수정 버튼: 책임수정이 아니거나 설정 시각·시작일·단가 없으면 안 보임', () => {
  assert.ok(!makeEnv(FIRST).canFirst(fr({ resp: false })));
  assert.ok(!makeEnv({ ...FIRST, respSetAt: {} }).canFirst(fr()));
  assert.ok(!makeEnv({ ...FIRST, respStart: {} }).canFirst(fr()));
  assert.ok(!makeEnv({ ...FIRST, respFees: { A: 0 } }).canFirst(fr()));
});

test('pstate: 분만 전 연수정은 분만 뒤 수정 때문에 재수정(R)이 되지 않음', () => {
  const a = makeEnv({ calvings: { '123456789': '2026-10-18' } });
  const r16 = R({ id: '16', date: '2026-10-16', preg: 'Y' }), r17 = R({ id: '17', date: '2026-10-17' }), r18 = R({ id: '18', date: '2026-10-18' }), r19 = R({ id: '19', date: '2026-10-19' });
  a.refreshLater([r16, r17, r18, r19]);
  assert.equal(a.pstate(r16), 'Y');
  assert.equal(a.pstate(r17), 'Y'); // 같은 발정의 임신을 따름 (공태·재수정 아님)
  assert.equal(a.pstate(r19), null);
  // 감정이 없어도 분만 앞 기록은 R 이 아님
  const n16 = R({ id: '16', date: '2026-10-16' });
  a.refreshLater([n16, r17, r18, r19]);
  assert.equal(a.pstate(r17), null); assert.equal(a.pstate(n16), null);
  // 분만 기록이 없으면 옛 규칙 그대로
  const b = makeEnv();
  b.refreshLater([r17, r19]);
  assert.equal(b.pstate(r17), 'R');
});
