import { useRef, useState } from 'react';

import { downloadBlob } from './components/file-field/download-blob';
import { Button } from './components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card';
import { Input } from './components/ui/input';
import { Notice } from './components/ui/notice';
import { Spinner } from './components/ui/spinner';
import { useNotice } from './lib/use-notice';

const files = [
  {
    key: 'json',
    label: 'All data (JSON)',
    path: '/api/export',
    fallback: 'plan-routine-export.json',
  },
  {
    key: 'checks',
    label: 'Checks (CSV)',
    path: '/api/export/checks.csv',
    fallback: 'plan-routine-checks.csv',
  },
  {
    key: 'diary',
    label: 'Diary (CSV)',
    path: '/api/export/diary.csv',
    fallback: 'plan-routine-diary.csv',
  },
] as const;

const fileName = (response: Response, fallback: string) =>
  /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? fallback;

async function failure(response: Response, fallback = 'Could not download the file') {
  if (response.status === 401) return 'Your sign-in has ended. Reload the page and sign in again';
  try {
    const { error } = (await response.json()) as { error?: unknown };
    if (typeof error === 'string' && error) return error;
  } catch {
    // An answer that is not JSON has no message to show.
  }
  return fallback;
}

// Downloads of the user's own data. A plain link would save an error page as the file when the request
// fails, so the file is fetched first and saved only when the server answered it.
export function ExportSection() {
  const [busy, setBusy] = useState<string | null>(null);
  const { notice, status, error, clear } = useNotice();

  const download = async (file: (typeof files)[number]) => {
    if (busy) return;
    setBusy(file.key);
    clear();
    try {
      const response = await fetch(file.path);
      if (!response.ok) {
        error(await failure(response));
        return;
      }
      const blob = await response.blob();
      const name = fileName(response, file.fallback);
      downloadBlob(name, blob.type, blob);
      status(`Downloaded ${name}`);
    } catch {
      error('Cannot reach the server');
    } finally {
      setBusy(null);
    }
  };

  const restoreFile = useRef<HTMLInputElement>(null);
  const [confirmation, setConfirmation] = useState('');

  // #406: replaces every row with the file's, so the user types RESTORE first.
  const restore = async () => {
    const file = restoreFile.current?.files?.[0];
    if (busy || !file || confirmation !== 'RESTORE') return;
    setBusy('restore');
    clear();
    try {
      const response = await fetch('/api/export/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: await file.text(),
      });
      if (response.status === 413) {
        error('The file is larger than 50 MB, so it cannot be restored here');
        return;
      }
      if (!response.ok) {
        error(await failure(response, 'Could not restore the file'));
        return;
      }
      status('Restored. Reload the page to see the restored data');
      setConfirmation('');
      if (restoreFile.current) restoreFile.current.value = '';
    } catch {
      error('Cannot reach the server');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card role="region" aria-label="Download your data">
      <CardHeader>
        <CardTitle>Download your data</CardTitle>
        <CardDescription>
          Your data lives only in the database volume, and <code>docker compose down -v</code>{' '}
          deletes it. Keep a copy somewhere safe. The files hold your real diary and checks, so do
          not share them.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {files.map((file) => (
            <Button
              key={file.key}
              type="button"
              variant="outline"
              disabled={busy !== null}
              onClick={() => void download(file)}
            >
              {busy === file.key && <Spinner size="sm" label="Downloading" />}
              {file.label}
            </Button>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-body-sm font-semibold">Restore from a JSON file</p>
          <p className="text-body-sm">
            This <strong>replaces all your data</strong> with the file&apos;s. Download a copy
            first. The file can be up to 50 MB. Type <code>RESTORE</code> to confirm.
          </p>
          <Input
            ref={restoreFile}
            type="file"
            accept="application/json,.json"
            aria-label="JSON file to restore"
          />
          <Input
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            aria-label="Type RESTORE to confirm"
            autoComplete="off"
          />
          <div>
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null || confirmation !== 'RESTORE'}
              onClick={() => void restore()}
            >
              {busy === 'restore' && <Spinner size="sm" label="Restoring" />}
              Restore
            </Button>
          </div>
        </div>
        <Notice notice={notice} />
      </CardContent>
    </Card>
  );
}
