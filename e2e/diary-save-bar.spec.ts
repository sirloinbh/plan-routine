import { expect, test } from './support/overflow';

// #548: the tab bar is on screen up to 768px, so the diary's sticky Save bar has to stay above it at every such width.
for (const width of [390, 700, 767]) {
  test(`the diary Save bar is above the tab bar at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/diary');
    const saveBar = page.getByRole('group', { name: 'Save the entry' });
    await expect(saveBar).toBeVisible();
    const tabs = await page.getByRole('navigation', { name: 'Main tabs' }).boundingBox();
    const save = await saveBar.getByRole('button', { name: 'Save' }).boundingBox();
    expect(save!.y + save!.height).toBeLessThanOrEqual(tabs!.y);
  });
}
