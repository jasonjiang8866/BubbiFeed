import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';

const values = new Map();
const profiles = '@feedmybaby_profiles_v1';
const logs = '@feedmybaby_logs_v1';
let failWrite = false;
let failRemove = false;
globalThis.testStorage = {
  async getItem(key) { return values.get(key) ?? null; },
  async setItem(key, value) {
    if (failWrite) throw new Error('disk full');
    values.set(key, value);
  },
  async removeItem(key) {
    if (failRemove) throw new Error('interrupted cleanup');
    values.delete(key);
  },
  async multiSet(entries) {
    for (const [key, value] of entries) await this.setItem(key, value);
  },
};
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@react-native-async-storage/async-storage') {
      return { url: 'data:text/javascript,export default globalThis.testStorage', shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const { StorageService: store, nursingDurations } = await import('../src/utils/storage.ts');
const feed = (id, babyId = 'A') => ({
  id, babyId, timestamp: '2026-11-21T04:00:00Z', type: 'bottle',
  details: { bottle: { amount: 120, bottleType: 'formula' } },
});
beforeEach(async () => {
  values.clear();
  failWrite = false;
  failRemove = false;
  values.set(profiles, JSON.stringify(['A', 'B'].map(id => ({
    id, name: id, gender: 'other', birthDate: '2026-06-01', birthWeight: 3200,
  }))));
  await store.saveSettings({ activeBabyId: 'A' });
});

test('overlapping writes and deletes preserve all unrelated v1 records', async () => {
  values.set(logs, JSON.stringify([feed('old')]));
  await Promise.all([store.saveLog(feed('first')), store.deleteLog('old'), store.saveLog(feed('second'))]);
  assert.deepEqual((await store.getAllLogs()).map(log => log.id), ['first', 'second']);
});

test('a failed write rejects and retrying the same id leaves one entry', async () => {
  failWrite = true;
  await assert.rejects(store.saveLog(feed('pending')), /disk full/);
  assert.deepEqual(await store.getAllLogs(), []);
  failWrite = false;
  await store.saveLog(feed('pending'));
  await store.saveLog(feed('pending'));
  assert.deepEqual(await store.getAllLogs(), [feed('pending')]);
});

test('a failed read cannot overwrite existing history with an empty list', async () => {
  values.set(logs, 'damaged existing data');
  await assert.rejects(store.saveLog(feed('new')), SyntaxError);
  assert.equal(values.get(logs), 'damaged existing data');
});

test('a queued switch blocks a stale form, and unit changes preserve the selection', async () => {
  const switchBaby = store.saveSettings({ activeBabyId: 'B' });
  const changeUnit = store.saveSettings({ volumeUnit: 'oz' });
  await assert.rejects(store.saveLog(feed('stale', 'A'), { requireActiveBaby: true }), /active baby changed/);
  await Promise.all([switchBaby, changeUnit]);
  assert.deepEqual(await store.getAllLogs(), []);
  await store.saveLog(feed('fresh', 'B'), { requireActiveBaby: true });
  assert.equal((await store.getSettings()).activeBabyId, 'B');
  assert.deepEqual(await store.getLogsForBaby('B'), [feed('fresh', 'B')]);
});

test('a restored running timer includes elapsed wall time and paused time is excluded', async () => {
  const started = await store.setNursingSide('A', null, 'left', 1000);
  const restored = await store.getNursingSession('A');
  assert.deepEqual(restored, started);
  assert.equal(nursingDurations(restored, 301000).leftDuration, 300);
  const paused = await store.setNursingSide('A', restored, null, 301400);
  assert.equal(nursingDurations(paused, 900000).leftDuration, 300);
  const resumed = await store.setNursingSide('A', paused, 'left', 900000);
  const right = await store.setNursingSide('A', resumed, 'right', 900600);
  const timestamp = '2026-11-21T05:00:00Z';
  await store.finishNursing(right, timestamp, 'night feed', 921600);
  assert.deepEqual(await store.getLogsForBaby('A'), [{
    id: started.id, babyId: 'A', type: 'breast', timestamp, notes: 'night feed',
    details: { breast: { leftDuration: 301, rightDuration: 21, lastBreastUsed: 'right' } },
  }]);
  assert.equal(await store.getNursingSession('A'), null);
});

test('babies have independent timers and stale actions cannot overwrite them', async () => {
  const a = await store.setNursingSide('A', null, 'right', 1000);
  await store.saveSettings({ activeBabyId: 'B' });
  assert.equal(await store.getNursingSession('B'), null);
  await assert.rejects(store.finishNursing(a, 'unused'), /active baby changed/);
  await assert.rejects(store.setNursingSide('A', a, null), /active baby changed/);
  const b = await store.setNursingSide('B', null, 'left', 2000);
  const paused = await store.setNursingSide('B', b, null, 5000);
  await assert.rejects(store.setNursingSide('B', b, 'right', 9000), /timer changed/);
  await assert.rejects(store.discardNursing(b), /timer changed/);
  await assert.rejects(store.finishNursing(b, 'unused'), /timer changed/);
  await store.discardNursing(paused);
  assert.equal(await store.getNursingSession('B'), null);
  assert.deepEqual(await store.getNursingSession('A'), a);
  await store.deleteProfile('A');
  assert.equal(await store.getNursingSession('A'), null);
});

test('failed writes are retryable and interrupted cleanup cannot duplicate or revive a feed', async () => {
  const original = await store.setNursingSide('A', null, 'left', 1000);
  const timestamp = '2026-11-21T06:00:00Z';
  failWrite = true;
  await assert.rejects(store.finishNursing(original, timestamp, 'original', 6000), /disk full/);
  assert.deepEqual(await store.getNursingSession('A'), original);
  failWrite = false;
  failRemove = true;
  await store.finishNursing(original, timestamp, 'original', 6000);
  assert.equal(await store.getNursingSession('A'), null);
  failRemove = false;
  assert.equal(await store.getNursingSession('A'), null);
  const next = await store.setNursingSide('A', null, 'right', 9000);
  assert.deepEqual(await store.finishNursing(original, timestamp, 'retry', 12000), next);
  const [log] = await store.getAllLogs();
  assert.equal((await store.getAllLogs()).length, 1);
  assert.equal(log.notes, 'original');
  assert.equal(log.details.breast.leftDuration, 5);
  assert.deepEqual(await store.getNursingSession('A'), next);
  failRemove = true;
  await store.finishNursing(next, timestamp, '', 15000);
  failRemove = false;
  await store.deleteLog(next.id);
  assert.equal(await store.getNursingSession('A'), null);
});

test('editing a bottle is scoped to its baby, retryable and cannot restore a deleted or changed record', async () => {
  const original = { ...feed('night'), notes: 'first' };
  const other = feed('other', 'B');
  await store.saveLog(original);
  await store.saveLog(other);
  const correction = { amount: 90, timestamp: '2026-11-20T15:50:00.000Z', notes: 'corrected' };
  await store.saveSettings({ activeBabyId: 'B' });
  await assert.rejects(store.updateBottle(original, correction));
  await store.saveSettings({ activeBabyId: 'A' });
  failWrite = true;
  await assert.rejects(store.updateBottle(original, correction), /disk full/);
  failWrite = false;
  await store.updateBottle(original, correction);
  await store.updateBottle(original, correction);
  await assert.rejects(store.updateBottle(original, { ...correction, notes: 'stale' }), /changed/);
  const saved = await store.getAllLogs();
  assert.equal(saved.length, 2);
  assert.deepEqual(saved.find(x => x.id === 'other'), other);
  assert.deepEqual(saved.find(x => x.id === 'night'), { ...original, notes: correction.notes,
    timestamp: correction.timestamp, details: { bottle: { ...original.details.bottle, amount: 90 } } });
  await store.deleteLog('night');
  await assert.rejects(store.updateBottle(original, correction), /no longer/);
  assert.deepEqual(await store.getAllLogs(), [other]);
});

test('appearance upgrades old settings and shares the profile/settings write queue', async () => {
  const key = '@feedmybaby_settings_v1';
  for (const [legacy, expected] of [[{}, 'system'], [{ isDarkMode: false }, 'system'], [{ isDarkMode: true }, 'dark'],
    [{ isDarkMode: true, colorMode: 'system' }, 'system'], [{ colorMode: 'broken', themeStyle: 'broken' }, 'system']]) {
    values.set(key, JSON.stringify({ activeBabyId: 'B', volumeUnit: 'oz', ...legacy }));
    assert.deepEqual(await store.getSettings(), { activeBabyId: 'B', volumeUnit: 'oz', colorMode: expected, themeStyle: 'classic' });
  }
  await Promise.all([store.saveSettings({ themeStyle: 'nyonya' }), store.saveSettings({ colorMode: 'dark' }),
    store.saveSettings({ activeBabyId: 'A' })]);
  assert.deepEqual(await store.getSettings(), { activeBabyId: 'A', volumeUnit: 'oz', colorMode: 'dark', themeStyle: 'nyonya' });
});

test('nursing and solids revisions are isolated, retryable and preserve untouched details', async () => {
  const timestamp = '2026-12-08T15:55:00.000Z';
  const breast = { id: 'nurse', babyId: 'A', type: 'breast', timestamp,
    details: { breast: { leftDuration: 77, rightDuration: 9, lastBreastUsed: 'right' } } };
  const solid = { id: 'solid', babyId: 'A', type: 'solid', timestamp,
    details: { solid: { foodDescription: 'Pear', amountCategory: 'few_bites' } } };
  const other = { ...breast, id: 'other', babyId: 'B' };
  await Promise.all([breast, solid, other].map(log => store.saveLog(log)));
  const timer = await store.setNursingSide('A', null, 'left', 1000);
  const edit = { type: 'breast', timestamp, notes: 'overnight', leftDuration: 77, rightDuration: 9 };
  for (const values of [[0, 0], [-1, 9], [1.2, 9], [Infinity, 9]]) {
    await assert.rejects(store.updateFeeding(breast, { ...edit, leftDuration: values[0], rightDuration: values[1] }));
  }
  await store.saveSettings({ activeBabyId: 'B' });
  await assert.rejects(store.updateFeeding(breast, edit));
  await store.saveSettings({ activeBabyId: 'A' });
  failWrite = true;
  await assert.rejects(store.updateFeeding(breast, edit), /disk full/);
  failWrite = false;
  await store.updateFeeding(breast, edit);
  await store.updateFeeding(breast, edit);
  await assert.rejects(store.updateFeeding(breast, { ...edit, leftDuration: 123 }), /changed/);

  const correction = { type: 'solid', timestamp, foodDescription: '  Oats  ', amountCategory: 'medium_bowl' };
  await assert.rejects(store.updateFeeding(solid, { ...correction, foodDescription: ' ' }));
  await assert.rejects(store.updateFeeding(solid, { ...correction, amountCategory: 'other' }));
  await store.updateFeeding(solid, correction);
  await assert.rejects(store.updateFeeding(solid, { ...correction, foodDescription: 'Rice' }), /changed/);
  assert.deepEqual(await store.getAllLogs(), [{ ...breast, notes: 'overnight' },
    { ...solid, details: { solid: { foodDescription: 'Oats', amountCategory: 'medium_bowl' } } }, other]);
  assert.deepEqual(await store.getNursingSession('A'), timer);
  await store.deleteLog(solid.id);
  await assert.rejects(store.updateFeeding(solid, correction), /no longer/);
});
