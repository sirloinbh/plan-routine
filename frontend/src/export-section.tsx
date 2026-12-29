import { useRef, useState } from 'react';

import { downloadBlob } from './components/file-field/download-blob';
import { Button } from './components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card';
import { ConfirmDialog } from './components/ui/confirm-dialog';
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

/** Why the server refused, and the tables an older export has no data for when that is the reason (#577). */
async function refusal(response: Response, fallback: string) {
  const ended = 'Your sign-in has ended. Reload the page and sign in again';
  if (response.status === 401) return { message: ended, missing: [] };
  try {
    const body = (await response.json()) as { error?: unknown; missingTables?: unknown };
    return {
      message: typeof body.error === 'string' && body.error ? body.error : fallback,
      missing: Array.isArray(body.missingTables) ? body.missingTables.map(String) : [],
    };
  } catch {
    // An answer that is not JSON has no message to show.
    return { message: fallback, missing: [] };
  }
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
        error((await refusal(response, 'Could not download the file')).message);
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
  const restoreButton = useRef<HTMLButtonElement>(null);
  const [confirmation, setConfirmation] = useState('');
  // An older export that waits for the answer whether to go on without the tables it lacks.
  const [older, setOlder] = useState<{ content: string; missing: string[] }>();
  const [asking, setAsking] = useState(false);

  // #406: replaces every row with the file's, so the user types RESTORE first.
  const restore = async () => {
    const file = restoreFile.current?.files?.[0];
    if (busy || !file || confirmation !== 'RESTORE') return;
    await send(() => file.text());
  };

  const send = async (read: () => Promise<string>, keep: string[] = []) => {
    setBusy('restore');
    clear();
    try {
      const content = await read();
      const query = keep.length > 0 ? '?keepMissing=true' : '';
      const response = await fetch(`/api/export/import${query}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: content,
      });
      if (response.status === 413) {
        error('The file is larger than 50 MB, so it cannot be restored here');
        return;
      }
      if (!response.ok) {
        const { message, missing } = await refusal(response, 'Could not restore the file');
        if (missing.length > 0) {
          setOlder({ content, missing });
          setAsking(true);
        } else error(message);
        return;
      }
      const kept = keep.length > 0 ? `. Kept as they were: ${keep.join(', ')}` : '';
      status(`Restored${kept}. Reload the page to see the restored data`);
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
              ref={restoreButton}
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
        <ConfirmDialog
          open={asking}
          onOpenChange={setAsking}
          returnFocusRef={restoreButton}
          title="Restore an older export?"
          description={
            <>
              The file has no data for: <strong>{older?.missing.join(', ')}</strong>. These keep
              their current data. Everything else is replaced with the file&apos;s data.
            </>
          }
          confirmLabel="Restore"
          onConfirm={() => {
            if (older) void send(() => Promise.resolve(older.content), older.missing);
          }}
        />
        <Notice notice={notice} />
      </CardContent>
    </Card>
  );
}
