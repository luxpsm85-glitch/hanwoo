// insem-v53 9개 개선 항목 자동 시험: node tests/v53.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function sliceFn(name) {
  const a = html.indexOf(`function ${name}(`);
  assert.ok(a >= 0, `function ${name} 없음`);
  const b = html.indexOf('\n}\n', a);
  assert.ok(b > a, `function ${name} 끝 없음`);
  return html.slice(a, b + 3);
}

test('1~3. 일정: 하단 도크 배치 및 오늘(미완료)/내일(예약) 숫자 계산', () => {
  const sec = html.slice(html.indexOf('<section id="tab-schedule"'), html.indexOf('</section>', html.indexOf('<section id="tab-schedule"')));
  assert.ok(sec.indexOf('id="scheduleList"') < sec.indexOf('class="schedule-dock"'), '일정 목록이 하단 도크보다 위에 있어야 함');
  assert.ok(sec.includes('id="scheduleTodayBadge"'));
  assert.ok(sec.includes('id="scheduleTomorrowBadge"'));

  const isTodoLine = html.split('\n').find((l) => l.startsWith('const isTodoSchedule ='));
  const ctx = {};
  vm.runInNewContext(`${isTodoLine}\n${sliceFn('scheduleDayCounts')}\nthis.fn = scheduleDayCounts;`, ctx);
  const all = [
    { date: '2026-12-23', half: 'am', done: false },
    { date: '2026-12-23', half: 'pm', done: true },
    { date: '2026-12-23', half: 'pm', done: false },
    { date: '2026-12-24', half: 'am', done: false },
    { date: '2026-12-24', half: 'pm', done: true },
    { date: '', half: 'todo', done: false },
  ];
  assert.deepEqual({ ...ctx.fn(all, '2026-12-23', '2026-12-24') }, { todayOpen: 2, tomorrowTotal: 2 });
});

test('4~5. 입력 카드: 버튼 상단 고정 + 수정·임신·공태·보류 전환 시 메모 보존', () => {
  const batchBlock = html.slice(html.indexOf('function checkDup('), html.indexOf("$('batchList').addEventListener('focusout'"));
  assert.ok(batchBlock.indexOf('class="seg batch-act"') < batchBlock.indexOf('class="batch-semen"'), '결과 버튼이 정액 선택보다 위에 고정되어야 함');
  assert.ok(!batchBlock.includes("${!isIns ? '' : `<div class=\"batch-memo-row\">"), '메모란은 모든 결과 상태에서 유지되어야 함');

  const cardSrc = html.slice(html.indexOf('const ACTS ='), html.indexOf('function cardStatus('));
  const ctx = {
    st: { batch: [] }, cowTag: (c) => c.mid + c.nine, BYTAG: new Map(),
    crossesCalving: () => false, dayGap: () => 10, pstate: () => null, isNewR: () => false, RESP_FEE: 100000,
  };
  vm.runInNewContext(`${cardSrc}\nthis.api = { cardMemoText, setCardMemo, cardOk, saveSummary };`, ctx);
  const c = { mid: '002', nine: '123456789', act: 'hold', memo: '낭종 의심' };
  assert.equal(ctx.api.cardMemoText(c), '낭종 의심');
  assert.equal(ctx.api.cardOk(c, false), true);
  const sum = ctx.api.saveSummary([c], () => null, (x) => x.nine);
  assert.match(sum.lines[0], /보류: 낭종 의심/);

  // 옛 초안 회귀: memo가 빈 문자열이고 note만 있는 보류 카드 + 두 값이 공존하는 카드
  const legacyHold = { mid: '002', nine: '000000002', act: 'hold', memo: '', note: '낭종' };
  assert.equal(ctx.api.cardMemoText(legacyHold), '낭종');
  assert.equal(ctx.api.cardOk(legacyHold, false), true);
  const bothHold = { mid: '002', nine: '000000003', act: 'hold', memo: '수정메모', note: '보류사유' };
  assert.equal(ctx.api.cardMemoText(bothHold), '보류사유');
  assert.equal(ctx.api.cardMemoText({ ...bothHold, act: 'ins' }), '수정메모');
  ctx.api.setCardMemo(bothHold, '');
  assert.equal(ctx.api.cardMemoText(bothHold), '');
  assert.equal(bothHold.memo, '수정메모');
  ctx.api.setCardMemo(bothHold, '보류수정');
  assert.equal(bothHold.note, '보류수정');
  assert.equal(bothHold.memo, '수정메모');
  bothHold.act = 'ins';
  assert.equal(ctx.api.cardMemoText(bothHold), '수정메모');
  const fresh = { mid: '002', nine: '000000004', act: 'ins', memo: '', note: '' };
  ctx.api.setCardMemo(fresh, '공통메모');
  fresh.act = 'hold';
  assert.equal(ctx.api.cardMemoText(fresh), '공통메모');
});

test('6. 수정대기: 분만예정일 +285일 계산 및 분만+N일 표시', () => {
  const ctx = {};
  const shiftLine = html.split('\n').find((l) => l.startsWith('const shiftDay ='));
  const expLine = html.split('\n').find((l) => l.startsWith('const expectedCalvingDay ='));
  const bwLine = html.split('\n').find((l) => l.startsWith('const BREED_WAIT_DAY ='));
  vm.runInNewContext(`${sliceFn('calvingDate')}\n${shiftLine}\n${expLine}\n${bwLine}\nthis.api = { calvingDate, expectedCalvingDay, BREED_WAIT_DAY };`, ctx);
  assert.equal(ctx.api.BREED_WAIT_DAY, 285);
  assert.equal(ctx.api.expectedCalvingDay('2026-01-01'), '2026-10-13');
  assert.equal(ctx.api.calvingDate('2026-01-01'), '10/13');
  assert.ok(html.includes('분만+${esc(Math.round(row.days))}일'));
});

test('7. 근친도: 근친도 N.NN% 및 (미등록 1대·2대·3대) 형식', () => {
  const ctx = { INB: { t: { A: [1.56] } }, INB_IDX: new Map([['X', 0]]), esc: String };
  const src = html.slice(html.indexOf('function cowChain('), html.indexOf('async function loadData('))
    + html.slice(html.indexOf('function batchInb('), html.indexOf('// 카드 결과'));
  vm.runInNewContext(src, ctx);
  assert.equal(ctx.batchInb({ a: ['A'], kpn: 'X' }), '근친도 1.56% (미등록 2대·3대)');
  assert.equal(ctx.inbLabel('X', ['A'], false), '근친도 1.56% (미등록 2대·3대)');
  assert.equal(ctx.batchInb({ a: ['A', 'A', 'A'], kpn: 'X' }), '근친도 2.73%');
  assert.equal(ctx.batchInb({ a: [], kpn: 'X' }), '아비 미상 (미등록 1대·2대·3대)');
});

test('8. 농가 선택 하단 줄: 12개월 본사N회 타사N회 대타N회 본사NN.N%', () => {
  const escLine = html.split('\n').find((l) => l.startsWith('const esc ='));
  const ctx = {};
  vm.runInNewContext(`${escLine}\n${sliceFn('gradeReason')}\nthis.fn = gradeReason;`, ctx);
  assert.equal(ctx.fn({ grade: { our: 10, oth: 2, sub: 1, ourPct: 76.9 } }), '12개월 본사10회 타사2회 대타1회 본사76.9%');
});

test('9. 감정대기: 줄 끝 본사수정 / 타사수정 판별 및 표시', () => {
  const farms = [
    { id: 'F1', techs: ['박상민', '다른수정사'], cows: [
      { mid: '002', nine: '000000001', ld: '2026-11-01', lt: 0 },
      { mid: '002', nine: '000000002', ld: '2026-11-01', lt: 1 },
      { mid: '002', nine: '000000004', ld: '2026-11-20', lt: 1 },
    ] },
  ];
  const ctx = {
    OWN_TECH_NAME: '박상민',
    farmById: (id) => farms.find((f) => f.id === id),
    cowTag: (c) => c.mid + c.nine,
  };
  vm.runInNewContext(`${sliceFn('pregTechLabel')}\nthis.fn = pregTechLabel;`, ctx);
  assert.equal(ctx.fn({ farmId: 'F1', tag: '002000000001', date: '2026-11-01' }), '본사수정');
  assert.equal(ctx.fn({ farmId: 'F1', tag: '002000000002', date: '2026-11-01' }), '타사수정');
  assert.equal(ctx.fn({ farmId: 'F1', tag: '002000000004', date: '2026-11-01' }), '본사수정');
  assert.equal(ctx.fn({ farmId: 'F1', tag: '002000000002', date: '2026-11-01', tech: '박상민' }), '본사수정');
  assert.equal(ctx.fn({ farmId: 'F1', tag: '002000000003', date: '2026-11-01', ext: true }), '타사수정');
  assert.ok(html.includes('· ${esc(pregTechLabel(r))}'));
});
