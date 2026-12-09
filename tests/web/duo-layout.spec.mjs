import { expect, test } from '@playwright/test';

test('resizing Home and an open bottle draft preserves the layout, baby and single save', async ({page}) => {
  const closed = {width: 466, height: 678};
  const open = {width: 951, height: 669};
  const text = label => page.getByText(label, {exact: true}).filter({visible: true});
  const bounds = async () => {
    const a = await page.getByTestId('feeding-overview').boundingBox();
    const b = await page.getByTestId('feeding-actions').boundingBox();
    if (!a || !b) return 'loading';
    if (b.x >= a.x + a.width - 1 && Math.abs(a.y - b.y) < 2) return 'columns';
    if (b.y >= a.y + a.height - 1) return 'stacked';
    return 'overlap';
  };
  await page.setViewportSize({width: 852, height: 393});
  await page.goto('/');
  await expect.poll(bounds).toBe('stacked');
  await page.setViewportSize(closed);
  await expect.poll(bounds).toBe('stacked');
  await page.setViewportSize(open);
  await expect.poll(bounds).toBe('columns');
  await text('Log Manual Feed').click();
  await text('BOTTLE').click();
  await text('90 ml').click();
  const notes = page.getByPlaceholder('Spit up slightly, very hungry, fell asleep...');
  await notes.fill('Opened then folded');
  await page.setViewportSize(closed);
  await expect(notes).toHaveValue('Opened then folded');
  await text('SAVE FEEDING SESSION').click();
  await expect(text('Feeding logged')).toBeVisible();
  await text('Home').click();
  await expect.poll(bounds).toBe('stacked');
  await page.setViewportSize(open);
  await expect.poll(bounds).toBe('columns');
  await page.getByRole('button', {name:'Care handoff'}).click();
  await expect(text('Care handoff for Little Sweetheart')).toBeVisible();
  await expect(text('1 bottle · 90 ml')).toBeVisible();
});
