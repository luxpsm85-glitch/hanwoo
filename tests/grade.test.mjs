import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const names = ['gradeBadgeHtml', 'gradeReason', 'rateBadgeHtml', 'cowLastInsemText'];
const esc = html.split('\n').find((line) => line.startsWith('const esc = '));
assert.ok(esc);
const functions = names.map((name) => {
  const start = html.indexOf(`function ${name}(`);
  const end = html.indexOf('\n}\n', start);
  assert.ok(start >= 0 && end > start, name);
  return html.slice(start, end + 2);
});
const { gradeBadgeHtml, gradeReason, rateBadgeHtml, cowLastInsemText } = vm.runInNewContext(
  [esc, ...functions, `({ ${names.join(', ')} })`].join('\n'),
  { OWN_TECH_NAME: '수정사갑' },
);

for (const [g, label] of Object.entries({
  green: '🟢 안정', yellow: '🟡 주의', red: '🔴 위험', black: '⚫ 이탈', sub: '🔵 서브',
})) {
  test(`관리등급 ${g}는 신호와 글자를 함께 표시한다`, () => {
    assert.ok(gradeBadgeHtml({ grade: { g } }).includes(label));
  });
}

test('gray는 우리와 다른 수정 건수를 표시한다', () => {
  assert.equal(gradeBadgeHtml({ grade: { g: 'gray', our: 3, oth: 0 } }),
    '<span class="farm-grade">우리 3·다른 0</span> ');
});

test('농가 등급 이유는 0건을 보존하고 없는 값은 생략한다', () => {
  assert.equal(gradeReason({ grade: { our: 20, oth: 8, othMonths: 3, sub: 2, ourPct: 71.4, asOf: '2026-12-21' } }),
    '12개월 우리 20 · 다른 8(3개월) · 대신 2 · 우리 71% · 기준 2026-12-21');
  assert.equal(gradeReason({ grade: { our: 0, oth: 0, ourPct: null } }), '12개월 우리 0 · 다른 0');
});

test('추정수태율의 65% 이상과 50% 미만에만 표시한다', () => {
  const badge = (rate) => rateBadgeHtml({ grade: { rate } });
  assert.match(badge(65), /good">👍수태 좋음 65%/);
  assert.match(badge(49.9), /low">⚠수태 낮음 49\.9%/);
  for (const rate of [64.9, 50, null, undefined]) assert.equal(badge(rate), '');
  assert.match(badge(0), /low">⚠수태 낮음 0%/);
});

test('선택 필드가 없으면 추가 표시가 비어 있다', () => {
  const farm = { name: '갑농장' };
  assert.equal(gradeBadgeHtml(farm), '');
  assert.equal(gradeReason(farm), '');
  assert.equal(rateBadgeHtml(farm), '');
  assert.equal(cowLastInsemText(farm, {}), '');
});

test('최근 수정사 이름을 이스케이프하고 다른 수정사를 표시한다', () => {
  const farm = { techs: ['수정사갑', '수정사을 <&"\'>'] };
  const ld = '2026-11-03';
  assert.equal(cowLastInsemText(farm, { ld, lt: 0 }), `최근 수정 ${ld} · 수정사 수정사갑`);
  assert.equal(cowLastInsemText(farm, { ld, lt: 1 }),
    `최근 수정 ${ld} · 수정사 수정사을 &lt;&amp;&quot;&#39;&gt; <small>다른 수정사</small>`);
});

test('수정사 목록이나 유효한 인덱스가 없으면 최근 수정일만 표시한다', () => {
  const ld = '2026-11-03';
  const farm = { techs: ['수정사갑'] };
  for (const lt of [undefined, null, -1, 1, '0']) {
    assert.equal(cowLastInsemText(farm, { ld, lt }), `최근 수정 ${ld}`);
  }
  assert.equal(cowLastInsemText({}, { ld, lt: 0 }), `최근 수정 ${ld}`);
});
