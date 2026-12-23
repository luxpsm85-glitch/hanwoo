// insem-v54 스와이프 모션 개선 및 설정 메뉴 분할 자동 시험: node tests/v54.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function sectionOf(id) {
  const start = html.indexOf(`<section id="${id}"`);
  assert.ok(start >= 0, `section ${id} 없음`);
  const end = html.indexOf('</section>', start);
  assert.ok(end > start, `section ${id} 끝 없음`);
  return html.slice(start, end + 10);
}

function sliceFn(name) {
  const a = html.indexOf(`function ${name}(`);
  assert.ok(a >= 0, `function ${name} 없음`);
  const b = html.indexOf('\n}\n', a);
  assert.ok(b > a, `function ${name} 끝 없음`);
  return html.slice(a, b + 3);
}

test('버전 일치: APP_VER 와 sw.js CACHE 가 모두 insem-v54', () => {
  assert.ok(html.includes("APP_VER = 'insem-v54'"));
  assert.ok(sw.includes("const CACHE = 'insem-v54'"));
});

test('상단 메뉴 분할: 농가관리·매출·설정 각각 독립 섹션과 메뉴 항목 존재', () => {
  const menu = html.slice(html.indexOf('id="headerMenu"'), html.indexOf('</div>', html.indexOf('id="headerMenu"')));
  assert.ok(menu.includes('data-tab="farm-manage">농가관리</button>'));
  assert.ok(menu.includes('data-tab="revenue">매출</button>'));
  assert.ok(menu.includes('data-tab="settings">설정</button>'));

  const fm = sectionOf('tab-farm-manage');
  assert.ok(fm.includes('id="farmGroupRows"'));
  assert.ok(fm.includes('id="excludedFarmRows"'));
  assert.ok(fm.includes('id="farmRoster"'));

  const rev = sectionOf('tab-revenue');
  assert.ok(rev.includes('id="revenueCard"'));
  assert.ok(rev.includes('id="revenuePlot"'));

  const set = sectionOf('tab-settings');
  assert.ok(set.includes('id="payAccount"'));
  assert.ok(set.includes('id="sheetUrl"'));
  assert.ok(set.includes('id="bkRestore"'));
  assert.ok(!set.includes('id="farmGroupRows"'), '농가 묶기는 농가관리로 이동해야 함');
  assert.ok(!set.includes('id="revenueCard"'), '매출 카드는 매출 탭으로 이동해야 함');
});

test('tabNames 및 renderTab 연결 확인', () => {
  const tabLine = html.split('\n').find((l) => l.startsWith('const tabNames ='));
  assert.ok(tabLine.includes("'farm-manage'") && tabLine.includes("'revenue'"));
  assert.ok(html.includes("if (t === 'farm-manage') renderFarmSettings();"));
  assert.ok(html.includes("if (t === 'revenue') renderRevenue();"));
});

test('스와이프 고무줄 저항(swipeRubberBand)과 전환 판정(swipeShouldCommit)', () => {
  const ctx = {};
  vm.runInNewContext(`${sliceFn('swipeRubberBand')}\n${sliceFn('swipeShouldCommit')}\nthis.api = { swipeRubberBand, swipeShouldCommit };`, ctx);
  const { swipeRubberBand, swipeShouldCommit } = ctx.api;

  assert.equal(swipeRubberBand(0, 400), 0);
  const rb1 = swipeRubberBand(100, 400), rb2 = swipeRubberBand(400, 400);
  assert.ok(rb1 > 0 && rb2 > rb1 && rb2 < 400 * 0.24, '비선형 감속 증가 및 상한 유지');
  assert.ok(swipeRubberBand(-100, 400) < 0);

  // 거리 임계치 (400 * 0.28 = 112)
  assert.equal(swipeShouldCommit(-120, -0.1, 400), true);
  assert.equal(swipeShouldCommit(-80, -0.1, 400), false);
  // 빠른 플릭 (속도 > 0.35, 거리 > 24, 방향 일치)
  assert.equal(swipeShouldCommit(-40, -0.5, 400), true);
  // 끄는 방향과 반대 방향으로 되돌리는 빠른 플릭은 전환하지 않음
  assert.equal(swipeShouldCommit(-40, 0.6, 400), false);
  // 너무 짧은 터치는 빠른 속도여도 전환하지 않음
  assert.equal(swipeShouldCommit(-15, -0.8, 400), false);
});
