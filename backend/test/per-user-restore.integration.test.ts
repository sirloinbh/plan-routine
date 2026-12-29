import assert from 'node:assert/strict';
import { test } from 'node:test';

import { withApi } from './helpers.js';
import { must } from './must.js';
import { as, asHeader, scratchSchema, twoPools } from './scratch-schema.js';

// #525 The JSON backup and restore cover the signed-in user's rows and write them under that user's id.
const skip = !process.env['TEST_DATABASE_URL'];
const SCHEMA = 'test_per_user_restore';
type Rows = Record<string, unknown>[];
type Tables = Record<string, Rows>;

const day = '2001-02-03';
const diary = (body: string) => ({
  body,
  goodNote: '',
  regretNote: '',
  tomorrowNote: '',
  mood: null,
  energy: null,
});

test(
  'on a role that obeys row-level security, the owner’s backup and restore leave another user’s rows alone',
  { skip, timeout: 60_000 },
  async (t) => {
    const admin = await scratchSchema(t, SCHEMA);
    const { rolePool } = await twoPools(admin, SCHEMA);
    await withApi(
      rolePool,
      async (call) => {
        const send = async (user: string, path: string, method: string, body?: object) => {
          const answer = await call(path, { method, headers: as(user), ...(body ? { body } : {}) });
          assert.ok(answer.status < 300, `${method} ${path}: ${JSON.stringify(answer.data)}`);
          return answer.data;
        };
        const backup = async () => send('owner', '/api/export', 'GET');
        // Each user has a checked routine and a diary day; the ids come from one sequence, so they alternate.
        for (const user of ['owner', 'user-b', 'owner', 'user-b']) {
          const { routine } = (await send(user, '/api/routines', 'POST', {
            name: `Routine of ${user}`,
            cadence: 'daily',
            category: 'wake',
          })) as { routine: { id: number } };
          await admin.query(
            'INSERT INTO routine_checks (routine_id, period_start, user_id) VALUES ($1, $2, $3)',
            [routine.id, day, user],
          );
          await send(user, `/api/diary/${day}`, 'PUT', diary(`Day of ${user}`));
        }
        const ofB = async () => {
          const all: Tables = {};
          for (const name of ['routines', 'routine_checks', 'diary_entries', 'app_settings'])
            all[name] = (
              await admin.query(`SELECT * FROM ${name} WHERE user_id = 'user-b' ORDER BY ctid`)
            ).rows as Rows;
          return all;
        };
        const before = await ofB();
        assert.equal(must(before['routines']).length, 2);
        const file = await backup();
        const tables = file['tables'] as Tables;
        assert.deepEqual(
          must(tables['routines']).map((row) => row['name']),
          ['Routine of owner', 'Routine of owner'],
        );
        assert.equal(JSON.stringify(tables).includes('user-b'), false, 'the file is the owner’s');

        await send('owner', `/api/diary/${day}`, 'PUT', diary('Changed'));
        await send('owner', '/api/export/import', 'POST', file);
        assert.deepEqual((await backup())['tables'], tables);
        assert.deepEqual(await ofB(), before);

        // The same with tables the file lacks: the owner's rows stay, and no one else's are touched.
        const { diary_entries: _, ...older } = tables;
        const kept = await send('owner', '/api/export/import?keepMissing=true', 'POST', {
          version: 1,
          tables: older,
        });
        assert.deepEqual(kept['kept'], ['diary_entries']);
        assert.deepEqual((await backup())['tables'], tables);
        assert.deepEqual(await ofB(), before);

        // An empty backup empties the owner's tables only, and the ids of user B are not given out again.
        await send('owner', '/api/export/import', 'POST', {
          version: 1,
          tables: Object.fromEntries(Object.keys(tables).map((name) => [name, []])),
        });
        assert.deepEqual(must(((await backup())['tables'] as Tables)['routines']), []);
        assert.deepEqual(await ofB(), before);
        await send('owner', '/api/routines', 'POST', {
          name: 'After restore',
          cadence: 'daily',
          category: 'wake',
        });

        // Rows whose id another user has by now are refused, and nothing changes.
        const taken = await call('/api/export/import', {
          method: 'POST',
          headers: as('owner'),
          body: { version: 1, tables: { ...tables, routines: must(before['routines']) } },
        });
        assert.equal(taken.status, 400, JSON.stringify(taken.data));
        assert.deepEqual(await ofB(), before);
      },
      { auth: asHeader, access: { ownerUserId: 'owner', isolated: true } },
    );
  },
);

test(
  'a file from an install without a sign-in restores as the signed-in user’s, so saving finds its rows',
  { skip, timeout: 60_000 },
  async (t) => {
    const admin = await scratchSchema(t, SCHEMA);
    const { rolePool, ownerPool } = await twoPools(admin, SCHEMA);
    // The install without a sign-in: every row says 'local'.
    let file: Record<string, unknown> = {};
    await withApi(ownerPool, async (call) => {
      const saved = await call(`/api/diary/${day}`, { method: 'PUT', body: diary('Local day') });
      assert.equal(saved.status, 200, JSON.stringify(saved.data));
      file = (await call('/api/export')).data;
    });
    const tables = file['tables'] as Tables;
    assert.equal(must(must(tables['diary_entries'])[0])['user_id'], 'local');
    assert.equal('idempotency_keys' in tables, false);
    // An older export has the stored answers too; they are passed over.
    tables['idempotency_keys'] = [{ user_id: 'local', scope: 'x', key: 'y', request_hash: 'z' }];

    for (const [pool, isolated] of [
      [ownerPool, false],
      [rolePool, true],
    ] as const) {
      await admin.query('TRUNCATE diary_entries, routines CASCADE');
      await withApi(
        pool,
        async (call) => {
          const headers = as('owner');
          const restored = await call('/api/export/import', {
            method: 'POST',
            headers,
            body: file,
          });
          assert.equal(restored.status, 200, JSON.stringify(restored.data));
          const edited = await call(`/api/diary/${day}`, {
            method: 'PUT',
            headers,
            body: diary('Edited'),
          });
          assert.equal(edited.status, 200);
          const { rows } = await admin.query('SELECT user_id, body FROM diary_entries');
          assert.deepEqual(rows, [{ user_id: 'owner', body: 'Edited' }], `isolated: ${isolated}`);
        },
        { auth: asHeader, access: { ownerUserId: 'owner', isolated } },
      );
    }
    const stored = await admin.query('SELECT 1 FROM idempotency_keys');
    assert.equal(stored.rows.length, 0);
  },
);
