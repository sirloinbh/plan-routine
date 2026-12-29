import assert from 'node:assert/strict';
import { test } from 'node:test';

import { operations } from '../src/openapi.js';
import { url, withClient } from './db-helpers.js';
import { withApi } from './helpers.js';
import { must } from './must.js';
import { expectResponse } from './standard/response.js';

// Rows of every table are counted as the export sees them, so this holds for a table added later too.
test(
  'the JSON export holds every row of every table, checked against seeded data',
  { skip: !url, timeout: 30_000 },
  () =>
    withClient(async (client, pool) => {
      await client.query('BEGIN');
      try {
        const { rows } = await client.query<{ id: number }>(
          `INSERT INTO routines (name, cadence, category) VALUES ('Export test', 'daily', 'care') RETURNING id`,
        );
        await client.query(
          `INSERT INTO routine_checks (routine_id, period_start) VALUES ($1, '2001-02-03')`,
          [must(rows[0]).id],
        );
        await client.query(
          `INSERT INTO diary_entries (entry_date, body, mood) VALUES ('2001-02-03', 'Export diary', 3)`,
        );
        // The test API uses its own pool, so it cannot see this transaction: commit, then clean up.
        await client.query('COMMIT');
        await withApi(pool, async (call) => {
          const { status, data } = await call('/api/export');
          assert.equal(status, 200);
          const tables = data['tables'] as Record<string, Record<string, unknown>[]>;
          const names = await client.query<{ name: string }>(
            `SELECT table_name AS name FROM information_schema.tables
             WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
               AND table_name NOT IN ('schema_migrations', 'idempotency_keys')`,
          );
          assert.deepEqual(Object.keys(tables).sort(), names.rows.map((row) => row.name).sort());
          // Tables other work added must be there too.
          for (const name of ['weekly_reviews', 'routine_skips', 'mandalarts', 'mandalart_cells'])
            assert.ok(name in tables, name);
          for (const { name } of names.rows) {
            const count = await client.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM "${name}"`,
            );
            assert.equal(must(tables[name]).length, must(count.rows[0]).n, name);
          }
          assert.ok(must(tables['routines']).some((row) => row['name'] === 'Export test'));
          assert.ok(
            must(tables['diary_entries']).some(
              (row) => row['body'] === 'Export diary' && row['mood'] === 3,
            ),
          );
        });
      } finally {
        await client.query('ROLLBACK').catch(() => undefined);
        await client.query(`DELETE FROM routine_checks WHERE period_start = '2001-02-03'`);
        await client.query(`DELETE FROM diary_entries WHERE entry_date = '2001-02-03'`);
        await client.query(`DELETE FROM routines WHERE name = 'Export test'`);
      }
    }),
);

test(
  'checks.csv holds amounts with their unit and skipped periods with their reason',
  { skip: !url, timeout: 30_000 },
  () =>
    withClient(async (client, pool) => {
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO routines (name, cadence, category, unit) VALUES ('Export csv test', 'daily', 'study', 'pages') RETURNING id`,
      );
      const id = must(rows[0]).id;
      try {
        await client.query(
          `INSERT INTO routine_checks (routine_id, period_start, amount) VALUES ($1, '2001-02-03', 12.5)`,
          [id],
        );
        await client.query(
          `INSERT INTO routine_skips (routine_id, period_start, reason) VALUES ($1, '2001-02-04', 'Sick')`,
          [id],
        );
        await withApi(pool, async (call) => {
          const { status, text } = await call('/api/export/checks.csv');
          assert.equal(status, 200);
          // fetch's text() drops the byte order mark, which the route test checks.
          const lines = text.split('\r\n');
          assert.equal(
            lines[0],
            'date,routine,cadence,category,checked_at,status,amount,unit,skip_reason',
          );
          const mine = lines.filter((line) => line.includes('Export csv test'));
          assert.equal(mine.length, 2);
          assert.match(
            must(mine[0]),
            /^2001-02-03,Export csv test,daily,study,[^,]+,done,12\.5,pages,$/,
          );
          assert.equal(mine[1], '2001-02-04,Export csv test,daily,study,,skipped,,pages,Sick');
        });
      } finally {
        await client.query('DELETE FROM routine_skips WHERE routine_id = $1', [id]);
        await client.query('DELETE FROM routine_checks WHERE routine_id = $1', [id]);
        await client.query('DELETE FROM routines WHERE id = $1', [id]);
      }
    }),
);

// #406: the restore empties every table, so this runs against the dedicated test DB only.
test(
  'a restore brings back an export exactly, keeps the next id free, and a bad file changes nothing',
  { skip: !url, timeout: 60_000 },
  () =>
    withClient(async (client, pool) => {
      // Audit rows other tests leave belong to their own users; a restore makes every row the caller’s (#525).
      await client.query(`TRUNCATE routines, diary_entries, audit_log RESTART IDENTITY CASCADE`);
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO routines (name, cadence, category) VALUES ('Round trip', 'daily', 'care') RETURNING id`,
      );
      await client.query(
        `INSERT INTO routine_checks (routine_id, period_start) VALUES ($1, '2001-02-03')`,
        [must(rows[0]).id],
      );
      await client.query(
        `INSERT INTO diary_entries (entry_date, body, mood) VALUES ('2001-02-03', 'Round trip diary', 4)`,
      );
      await withApi(pool, async (call) => {
        const before = await call('/api/export');
        assert.equal(before.status, 200);
        const tables = before.data['tables'] as Record<string, unknown[]>;

        // A bad file is refused and leaves the data alone.
        const bad = await call('/api/export/import', {
          method: 'POST',
          body: { version: 1, tables: { routines: [{ nope: 1 }] } },
        });
        assert.equal(bad.status, 400);
        assert.deepEqual((await call('/api/export')).data['tables'], tables);
        const wrongVersion = await call('/api/export/import', {
          method: 'POST',
          body: { version: 2, tables: {} },
        });
        assert.equal(wrongVersion.status, 400);

        // #524: a file that names no tables, or lacks some, would empty them; it is refused and changes nothing.
        const noTables = await call('/api/export/import', {
          method: 'POST',
          body: { version: 1, tables: {} },
        });
        assert.equal(noTables.status, 400);
        assert.deepEqual((await call('/api/export')).data['tables'], tables);
        const levelKey = 'restore_missing_table';
        await client.query(
          `INSERT INTO goal_metrics (key, label, kind) VALUES ($1, 'Restore test', 'milestone')`,
          [levelKey],
        );
        try {
          const older = Object.fromEntries(
            Object.entries(tables).filter(([name]) => name !== 'goal_metrics'),
          );
          const lacking = await call('/api/export/import', {
            method: 'POST',
            body: { version: 1, tables: older },
          });
          assert.equal(lacking.status, 400);
          assert.deepEqual(lacking.data['missingTables'], ['goal_metrics']);
          const metric = async () =>
            (await client.query('SELECT * FROM goal_metrics WHERE key = $1', [levelKey])).rows;
          const current = await metric();
          assert.equal(current.length, 1);

          // #577: told to keep them, the same file restores and the metric stays exactly as it was.
          const kept = await call('/api/export/import?keepMissing=true', {
            method: 'POST',
            body: { version: 1, tables: older },
          });
          assert.equal(kept.status, 200, JSON.stringify(kept.data));
          assert.deepEqual(kept.data['kept'], ['goal_metrics']);
          assert.deepEqual(await metric(), current);

          // Checks without their routines cannot come from an export.
          const { routines: _, ...damaged } = tables;
          const broken = await call('/api/export/import?keepMissing=true', {
            method: 'POST',
            body: { version: 1, tables: damaged },
          });
          assert.equal(broken.status, 400);
          assert.match(String(broken.data['error']), /not complete/);

          // The kept checks belong to a routine the file does not have: refused, and nothing changes.
          const orphaned = await call('/api/export/import?keepMissing=true', {
            method: 'POST',
            body: {
              version: 1,
              tables: Object.fromEntries(
                Object.entries(tables)
                  .filter(([name]) => name !== 'routine_checks')
                  .map(([name, list]) => [name, name === 'routines' ? [] : list]),
              ),
            },
          });
          assert.equal(orphaned.status, 400);
          assert.match(String(orphaned.data['error']), /routine_checks.*cannot be kept/);
          const now = (await call('/api/export')).data['tables'] as Record<string, unknown[]>;
          assert.deepEqual(now['routines'], tables['routines']);
          assert.deepEqual(now['routine_checks'], tables['routine_checks']);
        } finally {
          await client.query('DELETE FROM goal_metrics WHERE key = $1', [levelKey]);
        }

        // Change the data, then restore the earlier export.
        await client.query(`DELETE FROM diary_entries`);
        await client.query(`UPDATE routines SET name = 'Changed'`);
        const restored = await call('/api/export/import', { method: 'POST', body: before.data });
        expectResponse(operations, 'POST /api/export/import', restored);
        assert.equal(restored.status, 200);
        assert.deepEqual((await call('/api/export')).data['tables'], tables);

        // The id sequence moved past the restored rows, so a new routine does not collide.
        const next = await client.query<{ id: number }>(
          `INSERT INTO routines (name, cadence, category) VALUES ('After restore', 'daily', 'care') RETURNING id`,
        );
        assert.ok(must(next.rows[0]).id > must(rows[0]).id);
      });
      await client.query(`TRUNCATE routines, diary_entries RESTART IDENTITY CASCADE`);
    }),
);
