import { expect, test } from '@playwright/test';

test.use({ timezoneId: 'Asia/Singapore' });

test('correct a midnight nursing feed, then edit notes without losing seconds or another baby’s records', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-09T00:05:30+08:00'));
  await page.addInitScript(() => {
    if (localStorage.getItem('@feedmybaby_profiles_v1')) return;
    const profiles = ['Aster', 'Basil'].map(id => ({ id, name: id, gender: 'other', birthDate: '2026-06-01', birthWeight: 3200 }));
    const log = { id: 'overnight', babyId: 'Aster', type: 'breast', timestamp: '2026-12-08T16:05:07.000Z',
      details: { breast: { leftDuration: 77, rightDuration: 9, lastBreastUsed: 'right' } } };
    localStorage.setItem('@feedmybaby_profiles_v1', JSON.stringify(profiles));
    localStorage.setItem('@feedmybaby_settings_v1', JSON.stringify({ activeBabyId: 'Aster', volumeUnit: 'ml' }));
    localStorage.setItem('@feedmybaby_logs_v1', JSON.stringify([log, { ...log, id: 'other', babyId: 'Basil' }]));
  });
  await page.goto('/');
  const text = name => page.getByText(name, { exact: true }).filter({ visible: true });
  const button = name => page.getByRole('button', { name });
  const field = name => page.getByRole('textbox', { name, exact: true });
  const readLogs = () => page.evaluate(() => JSON.parse(localStorage.getItem('@feedmybaby_logs_v1')));
  const other = (await readLogs())[1];

  await text('History').click();
  await button(/^Edit nursing at/).click();
  await expect(field('Left nursing duration')).toHaveValue('01:17');
  await field('Right nursing duration').fill('00:13');
  await button('Change feeding time').click();
  await button('Yesterday').click();
  await field('Feeding time in 24-hour format').fill('23:55');
  await button('Save changes').click();
  await expect(text('Yesterday')).toBeVisible();
  await button(/^Edit nursing at/).click();
  await field('Nursing notes').fill('Settled after nursing');
  await page.setViewportSize({ width: 870, height: 650 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(field('Nursing notes')).toHaveValue('Settled after nursing');
  await button('Save changes').click();
  await expect(text('"Settled after nursing"')).toBeVisible();
  await page.goto('/');
  await expect(text('0m')).toBeVisible();
  await button('Care handoff').click();
  await expect(text('Nursing · L 1 min 17 sec · R 13 sec')).toBeVisible();
  await expect(page.getByTestId('handoff-recent')).toContainText(/11:55|23:55/);
  await button('Close handoff').click();
  await text('Insights').click();
  await expect(text('Total nursing time').locator('..')).toContainText('2 min');
  await expect(text('Nursing Sessions').locator('..')).toContainText('1');
  const logs = await readLogs();
  expect(logs).toHaveLength(2);
  expect(logs[0]).toMatchObject({ id: 'overnight', timestamp: '2026-12-08T15:55:00.000Z', notes: 'Settled after nursing',
    details: { breast: { leftDuration: 77, rightDuration: 13, lastBreastUsed: 'right' } } });
  expect(logs[1]).toEqual(other);
});

test('solid edits retain the draft after a failed write and refresh history and handoff', async ({ page }) => {
  await page.goto('/');
  const text = name => page.getByText(name, { exact: true }).filter({ visible: true });
  const button = name => page.getByRole('button', { name });
  await text('Log Feed').click();
  await text('SOLID').click();
  await text('Oatmeal').click();
  await text('SAVE FEEDING SESSION').click();
  await expect(text('Feeding logged')).toBeVisible();
  await text('History').click();
  await button(/^Edit solids at/).click();
  await page.getByRole('textbox', { name: 'Food eaten' }).fill('Pumpkin');
  await page.getByRole('radio', { name: 'Medium Bowl' }).click();
  await page.getByRole('textbox', { name: 'Solids notes' }).fill('Lunch');
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === '@feedmybaby_logs_v1') {
        Storage.prototype.setItem = write;
        throw new Error('Storage interrupted');
      }
      return write.call(this, key, value);
    };
  });
  await button('Save changes').click();
  await expect(text('Storage interrupted')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Food eaten' })).toHaveValue('Pumpkin');
  await button('Save changes').click();
  await expect(text('Pumpkin')).toBeVisible();
  await page.goto('/');
  await button('Care handoff').click();
  await expect(text('Solids · Pumpkin')).toBeVisible();
  await expect(text('1 solid feed')).toBeVisible();
  const logs = await page.evaluate(() => JSON.parse(localStorage.getItem('@feedmybaby_logs_v1')));
  expect(logs).toHaveLength(1);
  expect(logs[0]).toMatchObject({ notes: 'Lunch', details: { solid: { foodDescription: 'Pumpkin', amountCategory: 'medium_bowl' } } });
});
