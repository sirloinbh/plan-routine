import { type APIRequestContext, expect } from '@playwright/test';

// The rows the accessibility and width scans look at (#556): without them the pages show their empty states only.
// It writes through the real API into the e2e test database. Running it again adds nothing.
const daily = 'E2E stretch for ten minutes before breakfast';
const measured = 'E2E read a book';
const weekly = 'E2E clean the kitchen';
const planTitle = 'E2E finish the first draft of the course notes';
const mandalartTitle = 'E2E a calm and healthy year';

async function answer<T>(response: Awaited<ReturnType<APIRequestContext['get']>>): Promise<T> {
  expect(response.ok(), `${response.url()} answered ${response.status()}`).toBe(true);
  return (await response.json()) as T;
}

type Named = { id: number; name: string };

async function routine(request: APIRequestContext, data: { name: string; [key: string]: unknown }) {
  const { routines } = await answer<{ routines: Named[] }>(await request.get('/api/routines'));
  const found = routines.find((row) => row.name === data.name);
  if (found) return found.id;
  const created = await answer<{ routine: Named }>(await request.post('/api/routines', { data }));
  return created.routine.id;
}

async function mandalart(request: APIRequestContext) {
  const list = await answer<{ mandalarts: { id: number; title: string }[] }>(
    await request.get('/api/mandalarts'),
  );
  const found = list.mandalarts.find((row) => row.title === mandalartTitle);
  if (found) return found.id;
  const { mandalart: created } = await answer<{ mandalart: { id: number } }>(
    await request.post('/api/mandalarts', { data: { title: mandalartTitle } }),
  );
  const cells = Array.from({ length: 9 }, (_, block) =>
    Array.from({ length: 9 }, (_, position) =>
      block === 4
        ? `Goal ${position + 1}`
        : position < 4
          ? `Step ${block + 1}.${position + 1}`
          : '',
    ),
  );
  await answer(await request.put(`/api/mandalarts/${created.id}/cells`, { data: { cells } }));
  return created.id;
}

/** Routines (one checked today), a plan and a Mandalart; answers the Mandalart's page. */
export async function seed(request: APIRequestContext) {
  const { today } = await answer<{ today: string }>(await request.get('/api/health'));
  const checked = await routine(request, { name: daily, cadence: 'daily', category: 'exercise' });
  await answer(await request.put(`/api/routines/${checked}/checks/${today}`));
  await routine(request, {
    name: measured,
    cadence: 'daily',
    category: 'study',
    unit: 'pages',
    targetAmount: 20,
  });
  await routine(request, { name: weekly, cadence: 'weekly', timesPerWeek: 3 });
  const { plans } = await answer<{ plans: { title: string }[] }>(
    await request.get('/api/plans?horizon=week'),
  );
  if (!plans.some((plan) => plan.title === planTitle))
    await answer(await request.post('/api/plans', { data: { horizon: 'week', title: planTitle } }));
  return { mandalartPath: `/mandalarts/${await mandalart(request)}` };
}
