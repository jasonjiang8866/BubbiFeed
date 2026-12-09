import { test, expect } from '@playwright/test';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const radio = (page, name) => page.getByRole('radio', { name, exact: true });
const tab = (page, name) => page.getByText(name, { exact: true }).last().click();

test('System tracks changes, both themes support overrides, and the chosen look survives reopening', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const root = page.locator('html');
  await expect(root).toHaveCSS('background-color', 'rgb(31, 25, 22)');
  await tab(page, 'Settings');
  await expect(radio(page, 'System')).toBeChecked();
  await radio(page, 'Nyonya').click();
  await expect(root).toHaveCSS('background-color', 'rgb(16, 41, 35)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveCSS('background-color', 'rgb(248, 246, 235)');
  await radio(page, 'Dark').click();
  await tab(page, 'Home');
  const preset = page.getByText('90 ml', { exact: true }).first();
  await expect(preset).toHaveCSS('color', 'rgb(20, 41, 33)');
  await button(page, 'Care handoff').click();
  await expect(page.getByText('Last feed', { exact: true }).last()).toHaveCSS('color', 'rgb(192, 209, 194)');
  await button(page, 'Close handoff').click();
  await page.reload();
  await expect(root).toHaveCSS('background-color', 'rgb(16, 41, 35)');
  await tab(page, 'Settings');
  await expect(radio(page, 'Nyonya')).toBeChecked();
  await expect(radio(page, 'Dark')).toBeChecked();
  await radio(page, 'Light').click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveCSS('background-color', 'rgb(248, 246, 235)');
  await radio(page, 'Classic').click();
  await expect(root).toHaveCSS('background-color', 'rgb(255, 249, 246)');
  await radio(page, 'System').click();
  await expect(radio(page, 'System')).toBeChecked();
  await expect.poll(() => page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)).toBe(true);
  await expect(root).toHaveCSS('background-color', 'rgb(31, 25, 22)');
});

test('a failed appearance write keeps the current theme and supports retry', async ({ page }) => {
  await page.goto('/');
  await tab(page, 'Settings');
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === '@feedmybaby_settings_v1') {
        Storage.prototype.setItem = setItem;
        throw new Error('storage unavailable');
      }
      return setItem.call(this, key, value);
    };
  });
  await radio(page, 'Nyonya').click();
  await expect(page.getByText('Appearance not saved')).toBeVisible();
  await expect(radio(page, 'Classic')).toBeChecked();
  await radio(page, 'Nyonya').click();
  await expect(radio(page, 'Nyonya')).toBeChecked();
});

for (const [mode, ink, control] of [
  ['Light', 'rgb(20, 61, 54)', 'rgb(23, 45, 39)'],
  ['Dark', 'rgb(245, 241, 223)', 'rgb(20, 41, 33)'],
]) {
  test(`Nyonya ${mode} carries through logging, history, bottle editing, and insights`, async ({ page }) => {
    await page.goto('/');
    await tab(page, 'Settings');
    await radio(page, 'Nyonya').click();
    await radio(page, mode).click();
    await tab(page, 'Log Feed');
    await page.getByText('BOTTLE', { exact: true }).click();
    const save = page.getByText('SAVE FEEDING SESSION');
    await expect(save).toHaveCSS('color', control);
    await save.click();
    await expect(page.getByText('Feeding logged')).toBeVisible();
    await tab(page, 'History');
    await page.getByRole('button', { name: /^Edit bottle / }).click();
    await expect(page.getByRole('textbox', { name: 'Bottle volume in ml' })).toHaveCSS('color', ink);
    await expect(page.getByText('Save changes')).toHaveCSS('color', control);
    await button(page, 'Cancel').click();
    await tab(page, 'Insights');
    await expect(page.getByText('Daily bottle volume')).toHaveCSS('color', ink);
  });
}
