import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// #547: a month with every shade of the heatmap passes the contrast rule in light and dark. A new routine makes only full
// days in the past, so the month is a fixed answer here; the other scans use what the API stores.
const bands = [
  { checked: 0, total: 3 },
  { checked: 1, total: 5 },
  { checked: 1, total: 2 },
  { checked: 3, total: 4 },
  { checked: 4, total: 4 },
];
const day = (number: number) => `2026-10-${String(number).padStart(2, '0')}`;
const month = {
  today: day(31),
  month: '2026-10',
  previousMonth: '2026-09',
  nextMonth: null,
  days: Array.from({ length: 31 }, (_, index) => ({
    date: day(index + 1),
    ...(bands[index] ?? { checked: 0, total: 0 }),
    hasDiary: index < bands.length,
  })),
};

for (const colorScheme of ['light', 'dark'] as const) {
  test(`every shade of the Records month is readable in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.route('**/api/records', (route) => route.fulfill({ json: month }));
    await page.goto('/records');
    const fullDay = page.getByRole('button', { name: /^Mon, Oct 5: daily routines 4\/4 done/ });
    await expect(fullDay).toBeVisible();
    const scan = async () => {
      const { violations } = await new AxeBuilder({ page })
        .include('ol')
        .withRules(['color-contrast'])
        .analyze();
      return violations.flatMap(({ nodes }) => nodes.map((node) => node.html));
    };
    expect(await scan()).toEqual([]);
    // The full day keeps its dark shade under the pointer.
    await fullDay.hover();
    await page.waitForTimeout(300);
    expect(await scan()).toEqual([]);
  });
}
