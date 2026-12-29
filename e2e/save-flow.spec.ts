import { expect, test } from '@playwright/test';

// #556: one user's day through the browser, the API and the database. The names are new on every run, so a retry or the
// other project (desktop, mobile) finds nothing left over, and nothing depends on which day it is.
test('a new daily routine can be checked and a diary entry saved, and both are there after a reload', async ({
  page,
  request,
}) => {
  const mark = Date.now().toString(36);
  const name = `E2E flow ${mark}`;
  const entry = `Wrote this in the browser test ${mark}`;

  await page.goto('/routines');
  const form = page.getByRole('form', { name: 'Add an exercise routine' });
  await form.getByRole('textbox', { name: 'New exercise routine name' }).fill(name);
  await form.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('button', { name: `Rename ${name}` })).toBeVisible();

  try {
    await page.goto('/today');
    const box = page.getByRole('checkbox', { name });
    await expect(box).not.toBeChecked();
    const checked = page.waitForResponse(
      (response) => response.url().includes('/checks/') && response.request().method() === 'PUT',
    );
    await box.click();
    expect((await checked).ok()).toBe(true);
    await page.reload();
    await expect(box).toBeChecked();

    await page.goto('/diary');
    const body = page.getByRole('textbox', { name: 'Looking back on the day' });
    await body.fill(entry);
    const saved = page.waitForResponse(
      (response) => response.url().includes('/api/diary/') && response.request().method() === 'PUT',
    );
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await saved).ok()).toBe(true);
    // The page keeps a draft in the browser, so the reload alone would not prove that the server has the entry.
    const stored = (await (await request.get('/api/diary')).json()) as {
      entry: { body: string } | null;
    };
    expect(stored.entry?.body).toBe(entry);
    await page.reload();
    await expect(body).toHaveValue(entry);
  } finally {
    // The routine leaves the lists, so the other specs do not see it.
    const { routines } = (await (await request.get('/api/routines')).json()) as {
      routines: { id: number; name: string }[];
    };
    const mine = routines.find((routine) => routine.name === name);
    if (mine) await request.post(`/api/routines/${mine.id}/archive`);
  }
});
