import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { ExportSection } from './export-section';
import { getLive } from './test/live';
import { render } from './test/render';

const file = (name: string) =>
  Promise.resolve({
    ok: true,
    status: 200,
    headers: new Headers({ 'content-disposition': `attachment; filename="${name}"` }),
    blob: () => Promise.resolve(new Blob(['data'])),
  });

const refusal = (status: number, body: unknown) =>
  Promise.resolve({
    ok: false,
    status,
    headers: new Headers(),
    json: () => Promise.resolve(body),
  });

const saved: string[] = [];

function setup(fetchMock: (path: string) => Promise<unknown>) {
  saved.length = 0;
  vi.stubGlobal('fetch', vi.fn(fetchMock));
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(this.download);
  });
}

afterEach(() => vi.restoreAllMocks());

test('each button downloads its file under the name the server gave', async () => {
  setup((path) => file(`name-of${path.replaceAll('/', '-')}`));
  render(<ExportSection />);
  fireEvent.click(screen.getByRole('button', { name: 'Checks (CSV)' }));
  await waitFor(() => expect(saved).toEqual(['name-of-api-export-checks.csv']));
  expect(getLive('status')).toHaveTextContent('Downloaded name-of-api-export-checks.csv');
  fireEvent.click(screen.getByRole('button', { name: 'All data (JSON)' }));
  await waitFor(() => expect(saved).toHaveLength(2));
  expect(fetch).toHaveBeenLastCalledWith('/api/export');
});

test('a refused download saves nothing and says why', async () => {
  setup(() => refusal(500, { error: 'A server error occurred' }));
  render(<ExportSection />);
  fireEvent.click(screen.getByRole('button', { name: 'Diary (CSV)' }));
  expect(await screen.findByText('A server error occurred')).toBeInTheDocument();
  expect(saved).toEqual([]);
});

test('an ended sign-in is named', async () => {
  setup(() => refusal(401, { error: 'unauthorized' }));
  render(<ExportSection />);
  fireEvent.click(screen.getByRole('button', { name: 'Diary (CSV)' }));
  expect(await screen.findByText(/sign-in has ended/)).toBeInTheDocument();
});

test('an unreachable server is reported and the buttons work again', async () => {
  setup(() => Promise.reject(new TypeError('failed')));
  render(<ExportSection />);
  fireEvent.click(screen.getByRole('button', { name: 'Checks (CSV)' }));
  expect(await screen.findByText('Cannot reach the server')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Checks (CSV)' })).toBeEnabled();
});

const jsonFile = (content: string) => {
  const created = new File([content], 'export.json', { type: 'application/json' });
  Object.defineProperty(created, 'text', { value: () => Promise.resolve(content) });
  return created;
};

test('a restore needs RESTORE typed, then sends the file and reports the result', async () => {
  setup(() => Promise.resolve({ ok: true, status: 200, headers: new Headers() }));
  render(<ExportSection />);
  const content = '{"version":1,"tables":{}}';
  fireEvent.change(screen.getByLabelText('JSON file to restore'), {
    target: { files: [jsonFile(content)] },
  });
  const button = screen.getByRole('button', { name: 'Restore' });
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Type RESTORE to confirm'), {
    target: { value: 'RESTORE' },
  });
  expect(button).toBeEnabled();
  fireEvent.click(button);
  await waitFor(() =>
    expect(fetch).toHaveBeenCalledWith(
      '/api/export/import',
      expect.objectContaining({ method: 'POST', body: content }),
    ),
  );
  await waitFor(() => expect(getLive('status')).toHaveTextContent('Restored'));
});

test('a refused restore shows the server message', async () => {
  setup(() => refusal(400, { error: 'Unknown table "x"' }));
  render(<ExportSection />);
  fireEvent.change(screen.getByLabelText('JSON file to restore'), {
    target: { files: [jsonFile('{}')] },
  });
  fireEvent.change(screen.getByLabelText('Type RESTORE to confirm'), {
    target: { value: 'RESTORE' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
  await waitFor(() => expect(getLive('alert')).toHaveTextContent('Unknown table "x"'));
});

test('an older export names the tables it lacks, and restores only after a yes (#577)', async () => {
  const answers = [
    refusal(400, { error: 'No data for these tables', missingTables: ['user_settings', 'plans'] }),
    refusal(400, { error: 'No data for these tables', missingTables: ['user_settings', 'plans'] }),
    Promise.resolve({ ok: true, status: 200, headers: new Headers() }),
  ];
  setup(() => answers.shift()!);
  render(<ExportSection />);
  const content = '{"version":1,"tables":{"routines":[]}}';
  fireEvent.change(screen.getByLabelText('JSON file to restore'), {
    target: { files: [jsonFile(content)] },
  });
  fireEvent.change(screen.getByLabelText('Type RESTORE to confirm'), {
    target: { value: 'RESTORE' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
  const question = { name: 'Restore an older export?' };
  let dialog = await screen.findByRole('dialog', question);
  expect(dialog).toHaveTextContent('user_settings, plans');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(fetch).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
  dialog = await screen.findByRole('dialog', question);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Restore' }));
  await waitFor(() =>
    expect(getLive('status')).toHaveTextContent('Kept as they were: user_settings, plans'),
  );
  expect(fetch).toHaveBeenLastCalledWith(
    '/api/export/import?keepMissing=true',
    expect.objectContaining({ method: 'POST', body: content }),
  );
});

test.each([
  [413, /larger than 50 MB/],
  [502, /Could not restore the file/],
])(
  'a restore the web server refuses with %i and no JSON says what happened',
  async (code, message) => {
    setup(() =>
      Promise.resolve({
        ok: false,
        status: code,
        headers: new Headers(),
        json: () => Promise.reject(new SyntaxError('html')),
      }),
    );
    render(<ExportSection />);
    fireEvent.change(screen.getByLabelText('JSON file to restore'), {
      target: { files: [jsonFile('{}')] },
    });
    fireEvent.change(screen.getByLabelText('Type RESTORE to confirm'), {
      target: { value: 'RESTORE' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(getLive('alert')).toHaveTextContent(message));
  },
);
