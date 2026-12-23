// insem-v55 임신·수정대기 본사/타사 표시 자동 시험: node tests/v55.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function sliceFn(name) {
  const a = html.indexOf(`function ${name}(`);
  assert.ok(a >= 0, `function ${name} 없음`);
  const b = html.indexOf('\n}\n', a);
  assert.ok(b > a, `function ${name} 끝 없음`);
  return html.slice(a, b + 3);
}

test('버전 일치: APP_VER 와 sw.js CACHE 가 같은 번호', () => {
  const appVer = html.match(/APP_VER = '(insem-v\d+)'/)?.[1];
  const swVer = sw.match(/const CACHE = '(insem-v\d+)'/)?.[1];
  assert.ok(appVer && swVer && appVer === swVer, `APP_VER(${appVer}) !== CACHE(${swVer})`);
});

test('cowStatusTechLabel: 임신·수정대기 본사수정/타사수정/미확인 판별', () => {
  const farms = [
    { id: 'F1', techs: ['박상민', '다른수정사', '미등록'], cows: [
      { mid: '002', nine: '000000001', ld: '2026-06-01', lt: 0 },
      { mid: '002', nine: '000000002', ld: '2026-06-01', lt: 1 },
      { mid: '002', nine: '000000003', ld: '2026-07-01', lt: 1 },
      { mid: '002', nine: '000000004', ld: '2026-06-01', lt: 2 },
    ] },
  ];
  const ctx = {
    OWN_TECH_NAME: '박상민',
    farmById: (id) => farms.find((f) => f.id === id),
    cowTag: (c) => c.mid + c.nine,
  };
  vm.runInNewContext(`${sliceFn('cowStatusTechLabel')}\nthis.fn = cowStatusTechLabel;`, ctx);
  const fn = ctx.fn;

  // 1. 다른 수정사 감정(ext)은 항상 타사수정
  assert.equal(fn({ ext: { result: 'Y' } }), '타사수정');
  // 2. 우리 앱 기록(lastRec)은 본사수정 (다른 날 타사 기록이 있어도 유지)
  assert.equal(fn({ farm: farms[0], tag: '002000000003', lastDate: '2026-06-01', lastRec: { date: '2026-06-01' } }), '본사수정');
  // 3. 같은 날 타사 기록이 일치하면 타사수정
  assert.equal(fn({ farm: farms[0], tag: '002000000002', lastDate: '2026-06-01', lastRec: { date: '2026-06-01' } }), '타사수정');
  // 4. lastRec.tech 명시 시 최우선
  assert.equal(fn({ farm: farms[0], tag: '002000000002', lastDate: '2026-06-01', lastRec: { date: '2026-06-01', tech: '박상민' } }), '본사수정');
  // 5. 농가 목록(lastRec 없음)에서 온 소: 본사/타사/미등록(타사)/정보없음(빈 문자열)
  assert.equal(fn({ farm: farms[0], tag: '002000000001', lastDate: '2026-06-01' }), '본사수정');
  assert.equal(fn({ farm: farms[0], tag: '002000000002', lastDate: '2026-06-01' }), '타사수정');
  assert.equal(fn({ farm: farms[0], tag: '002000000004', lastDate: '2026-06-01' }), '타사수정');
  assert.equal(fn({ farm: farms[0], tag: '002999999999', lastDate: '2026-06-01' }), '');
});

test('cowStatusGroupHtml · extStatusRowHtml 수정일자 옆 본사/타사 표시 포함', () => {
  assert.ok(html.includes("${esc(row.lastDate)}${tech ? ' ' + esc(tech) : ''}"));
  assert.ok(html.includes('수정 ${e.svc} 타사수정'));
});
