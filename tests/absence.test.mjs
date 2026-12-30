import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const functions = ['normalizeAbsence', 'renderAbsence', 'addAbsencePeriod', 'deleteAbsencePeriod', 'bkRead', 'backupSnapshot', 'applyBackup', 'noTagFixMap'];
const source = [
  ...['BK_KEYS', 'LS', 'validDay', 'esc', 'DEFAULT_ABSENCE_AFTER_DAYS'].map((name) => {
    const start = html.indexOf(`const ${name} = `);
    assert.ok(start >= 0, name);
    const end = html.indexOf(name === 'LS' || name === 'validDay' ? '\n};\n' : '\n', start);
    return html.slice(start, end + (name === 'LS' || name === 'validDay' ? 3 : 0));
  }),
  ...functions.map((name) => {
    const start = html.indexOf(`function ${name}(`);
    assert.ok(start >= 0, name);
    return html.slice(start, html.indexOf('\n}\n', start) + 2);
  }),
  '({ addAbsencePeriod, deleteAbsencePeriod, backupSnapshot, applyBackup, BK_KEYS })',
].join('\n');

const later = { from: '2040-04-05', to: '2040-04-07', why: '<가상 일정> "시험"' };
const earlier = { from: '2040-04-04', to: '2040-04-06', why: '' };
const settings = (...periods) => ({ afterDays: 3, periods });
const json = (value) => JSON.parse(JSON.stringify(value));

function makeApp() {
  const stored = new Map();
  const fields = Object.fromEntries(['absenceFrom', 'absenceTo', 'absenceWhy', 'absenceForm', 'absenceList', 'absenceError', 'absenceRule'].map((id) => [id, {}]));
  fields.absenceForm.reset = () => {
    for (const id of ['absenceFrom', 'absenceTo', 'absenceWhy']) fields[id].value = '';
  };
  let backups = 0;
  const app = vm.runInNewContext(source, {
    $: (id) => fields[id],
    localStorage: {
      get length() { return stored.size; },
      key: (index) => [...stored.keys()][index],
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
    },
    backupSoon: () => backups++,
    brokenKeys: new Set(), storageWarn: () => {}, toast: () => {},
    validExt: () => false, allRecs: () => JSON.parse(stored.get('records') || '[]'), invalidateCowHistory: () => {}, saveAll: (rows) => { stored.set('records', JSON.stringify(rows)); return true; },
  });
  return {
    ...app, fields, stored,
    get backups() { return backups; },
    submit({ from, to, why }) {
      fields.absenceFrom.value = from;
      fields.absenceTo.value = to;
      fields.absenceWhy.value = why;
      app.addAbsencePeriod({ preventDefault() {} });
    },
    remove(period) {
      app.deleteAbsencePeriod({ target: { closest: () => ({ dataset: { absenceDelete: JSON.stringify(period) } }) } });
    },
  };
}

test('부재 기간을 추가하면 겹치는 기간도 날짜순으로 저장하고 사유를 이스케이프한다', () => {
  const app = makeApp();
  app.submit(later);
  app.submit(earlier);
  assert.deepEqual(JSON.parse(app.stored.get('absence')), settings(earlier, later));
  assert.ok(app.BK_KEYS.includes('absence'));
  assert.equal(app.backups, 2);
  assert.equal(app.fields.absenceFrom.value, '');
  assert.match(app.fields.absenceList.innerHTML, /&lt;가상 일정&gt; &quot;시험&quot;/);
  assert.doesNotMatch(app.fields.absenceList.innerHTML, /<가상 일정>/);
});

test('빠진 날짜, 실제 없는 날짜, 뒤집힌 기간은 거부하고 당일 부재는 저장한다', () => {
  const app = makeApp();
  for (const from of ['', '2040-02-30', '2040-04-08']) {
    app.submit({ ...later, from });
    assert.ok(app.fields.absenceError.textContent);
    assert.equal(app.stored.has('absence'), false);
  }
  assert.equal(app.backups, 0);
  const singleDay = { ...later, from: later.to, why: '' };
  app.submit(singleDay);
  assert.deepEqual(JSON.parse(app.stored.get('absence')), settings(singleDay));
  assert.equal(app.fields.absenceError.textContent, '');
});

test('한 기간씩 삭제하고 모두 지운 결과도 시트 백업에 남긴다', () => {
  const app = makeApp();
  app.submit(later);
  app.submit(earlier);
  app.remove(later);
  assert.deepEqual(JSON.parse(app.stored.get('absence')), settings(earlier));
  app.remove(earlier);
  assert.deepEqual(json(app.backupSnapshot().absence), settings());
  assert.match(app.fields.absenceList.innerHTML, /저장한 부재 기간이 없습니다/);
  assert.equal(app.backups, 4);
});

test('시트 백업만으로 부재 기간을 복원하고 이미 저장한 빈 목록도 보존한다', () => {
  const original = makeApp(), restored = makeApp();
  original.submit(later);
  const backup = json(original.backupSnapshot());
  assert.deepEqual(backup.absence, settings(later));
  assert.equal(restored.backupSnapshot(), null);
  restored.applyBackup({ v: 1 }); // 부재 기간이 없는 옛 백업
  restored.applyBackup({ absence: settings({ ...later, to: '2040-04-01' }) });
  assert.equal(restored.stored.has('absence'), false);
  assert.equal(restored.applyBackup(backup).absence, 1);
  assert.deepEqual(JSON.parse(restored.stored.get('absence')), settings(later));
  restored.remove(later);
  restored.applyBackup(backup);
  assert.deepEqual(JSON.parse(restored.stored.get('absence')), settings());
});

test('복원한 부재 적용 일수는 기간을 추가하거나 삭제해도 유지된다', () => {
  for (const afterDays of [0, 5]) {
    const app = makeApp();
    app.applyBackup({ absence: { afterDays, periods: [later] } });
    app.submit(earlier);
    assert.deepEqual(json(app.backupSnapshot().absence), { afterDays, periods: [earlier, later] });
    app.remove(later);
    assert.deepEqual(json(app.backupSnapshot().absence), { afterDays, periods: [earlier] });
    if (afterDays === 0) assert.doesNotMatch(app.fields.absenceRule.textContent, /끝일 뒤/);
    else assert.match(app.fields.absenceRule.textContent, /끝일 뒤 5일/);
  }
});

test('부재 적용 일수가 없으면 3일을 쓰고 잘못된 값은 거부한다', () => {
  const app = makeApp();
  for (const afterDays of [-1, 1.5, '3', Number.MAX_SAFE_INTEGER + 1]) {
    app.applyBackup({ absence: { afterDays, periods: [later] } });
    assert.equal(app.stored.has('absence'), false);
  }
  app.applyBackup({ absence: { periods: [later] } });
  assert.deepEqual(json(app.backupSnapshot().absence), settings(later));
});

test('형식이 깨진 부재 기간은 백업을 중단하고 폰의 원본을 보존한다', () => {
  const app = makeApp();
  const damaged = JSON.stringify({ afterDays: 3, periods: [null] });
  app.stored.set('absence', damaged);
  assert.equal(app.backupSnapshot(), null);
  app.applyBackup({ absence: settings(later) });
  app.submit(later);
  assert.equal(app.stored.get('absence'), damaged);
  assert.equal(app.backups, 0);
});
test('타사 수정일(otherSvc)만 있어도 백업하고, 기록을 받기 전에 되살려도 잃지 않음', () => {
  const a = makeApp(), b = makeApp();
  a.stored.set('records', JSON.stringify([{ id: 'r1', otherSvc: '2026-06-01' }, { id: 'r2' }]));
  const snap = json(a.backupSnapshot());
  assert.deepEqual(snap.otherSvcs, { r1: '2026-06-01' });
  b.applyBackup(snap); // 기록이 아직 없는 새 폰
  assert.deepEqual(json(b.backupSnapshot()).otherSvcs, { r1: '2026-06-01' });
  b.stored.set('records', JSON.stringify([{ id: 'r1' }]));
  b.applyBackup(snap);
  assert.equal(JSON.parse(b.stored.get('records'))[0].otherSvc, '2026-06-01');
});
