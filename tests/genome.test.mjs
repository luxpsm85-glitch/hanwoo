import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
const app = vm.runInNewContext(`${cut('const esc =', '\n')}
const validDay = (d) => /^\\d{4}-\\d{2}-\\d{2}$/.test(d);
${cut('const birthDay =', '\n')}
${cut('let COWGEN =', 'function cowMarkText(')}
({ parseGenome, genTier, genomeCard, openGens, set: (m) => { COWGEN = m; } })`);

test('유전체 칸을 읽고, 모양이 틀리면 카드를 만들지 않는다', () => {
  const g = app.parseGenome('103.8,18,50.0,11.5,-0.4,1.2,261117');
  assert.deepEqual([g.index, g.top, [...g.traits], g.day], ['103.8', 18, ['50.0', '11.5', '-0.4', '1.2'], '2026-11-17']);
  for (const bad of [undefined, '', '103.8', '103.8,0,1,1,1,1,261117', '103.8,101,1,1,1,1,261117', '<b>,18,1,1,1,1,261117', '103.8,18,1,x,1,1,261117']) assert.equal(app.parseGenome(bad), null);
});

test('색은 10·25·48%에서 나뉘고 49%부터 도태 검토 색이다', () => {
  assert.deepEqual([1, 10, 11, 25, 26, 48, 49, 100].map(app.genTier), [1, 1, 2, 2, 3, 3, 4, 4]);
});

test('카드: 값이 있는 소만, 펼친 소는 다시 그려도 펼친 채로', () => {
  app.set(new Map([['002000000001', app.parseGenome('103.8,18,50.0,,-0.4,0.0,261117')]]));
  assert.equal(app.genomeCard('002000000002'), '');
  const card = app.genomeCard('002000000001');
  assert.match(card, /103\.8<\/b><span class="gen-top t2">상위 18%/);
  assert.match(card, /\+50\.0/); assert.match(card, /등심<\/i><b>–/); assert.match(card, /−0\.4/); assert.match(card, /<b>0\.0/);
  assert.doesNotMatch(card, / open>/);
  app.openGens.add('002000000001');
  assert.match(app.genomeCard('002000000001'), / open>/);
});

test('소 목록 화면과 입력 카드에 붙어 있다', () => {
  for (const name of ['cowStatusGroupHtml', 'extStatusRowHtml', 'pregQueueRows', 'otherQueueRows', 'renderPresumedSearch', 'renderPregLog', 'checkDup']) {
    assert.match(cut(`function ${name}(`, '\n}\n'), /genomeCard\(/, name);
  }
});
