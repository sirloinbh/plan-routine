import { seed } from './seed';
import { expect, test } from './support/overflow';

// #398 (project-standards#1314): every menu page fits the screen width, so none scrolls sideways on a phone.
// `test` from support/overflow checks the final page of each test by itself. The `mobile` project (a 375x812 touch
// screen, once features.mobileE2e is on) runs this file too; the desktop project keeps it honest.
const pages = [
  '/',
  '/today',
  '/weekly',
  '/twelve-week',
  '/plans',
  '/mandalarts',
  '/diary',
  '/routines',
  '/four-week',
  '/records',
  '/review',
  '/stats',
  '/level',
  '/settings',
];

let mandalartPath = '';
test.beforeAll(async ({ request }) => {
  ({ mandalartPath } = await seed(request));
});

for (const path of pages) {
  test(`${path} fits the screen width`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
  });
}

test('one Mandalart fits the screen width', async ({ page }) => {
  await page.goto(mandalartPath);
  await expect(page.getByText('Goal 5').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
});
