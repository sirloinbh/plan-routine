-- Per-user data (#399, epic sirloinbh/project-standards#1321). Every table of user data gets a user_id and a row-level
-- security policy: a request sees and writes only the rows of app.user_id, the user the API sets per connection.
--
-- The rows that exist today belong to the owner. Their id is the database setting app.owner_id, set once on the server
-- (ALTER DATABASE ... SET app.owner_id = '<shared-auth user id>'); this file fails, and changes nothing, when rows exist
-- and it is not set. The default of user_id is the connection's app.user_id, so an INSERT needs no change; outside a
-- request (tests, local runs) the default is 'local'; the evening reminder job runs as the owner.
--
-- Shared on purpose, no user_id: the Level module tables (central module). idempotency_keys already carries the user id the
-- API gives it. Closed to other users in the API: the Level module and the whole-database backup and restore (they read
-- and replace every table).
DO $$
DECLARE
  owner text := nullif(current_setting('app.owner_id', true), '');
  assign text;
  tbl text;
  missing bigint;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'app_settings', 'routines', 'routine_checks', 'diary_entries', 'project_links', 'audit_log', 'weekly_reviews', 'routine_skips', 'push_subscriptions', 'plans', 'mandalarts', 'mandalart_cells', 'plan_routines'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS user_id text', tbl);
    EXECUTE format('SELECT count(*) FROM %I WHERE user_id IS NULL', tbl) INTO missing;
    assign := owner;
    IF missing > 0 AND owner IS NULL THEN
      -- A new database holds only the checklist item migration 004 adds; it belongs to no one yet ('local').
      IF tbl = 'routines' AND NOT EXISTS (
        SELECT 1 FROM routines WHERE user_id IS NULL
          AND NOT (cadence = 'twelve_week' AND name = U&'\BAA9\D45C \C7AC\C124\C815')
      ) THEN
        assign := 'local';
      ELSE
        RAISE EXCEPTION 'app.owner_id is not set, but % has % rows to give to the owner', tbl, missing;
      END IF;
    END IF;
    EXECUTE format('UPDATE %I SET user_id = $1 WHERE user_id IS NULL', tbl) USING assign;
    EXECUTE format(
      'ALTER TABLE %I ALTER COLUMN user_id SET DEFAULT coalesce(nullif(current_setting(''app.user_id'', true), ''''), ''local'')',
      tbl);
    EXECUTE format('ALTER TABLE %I ALTER COLUMN user_id SET NOT NULL', tbl);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (user_id)', tbl || '_user_id_idx', tbl);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', tbl || '_user_isolation', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (user_id = current_setting(''app.user_id'', true)) WITH CHECK (user_id = current_setting(''app.user_id'', true))',
      tbl || '_user_isolation', tbl);
  END LOOP;
END
$$;

-- "One per person" keys now include the person.
ALTER TABLE app_settings DROP CONSTRAINT app_settings_pkey;
ALTER TABLE app_settings ADD PRIMARY KEY (user_id, key);
ALTER TABLE diary_entries DROP CONSTRAINT diary_entries_pkey;
ALTER TABLE diary_entries ADD PRIMARY KEY (user_id, entry_date);
ALTER TABLE weekly_reviews DROP CONSTRAINT weekly_reviews_pkey;
ALTER TABLE weekly_reviews ADD PRIMARY KEY (user_id, week_start);
ALTER TABLE push_subscriptions DROP CONSTRAINT push_subscriptions_pkey;
ALTER TABLE push_subscriptions ADD PRIMARY KEY (user_id, endpoint);
DROP INDEX project_links_name_idx;
CREATE UNIQUE INDEX project_links_name_idx ON project_links (user_id, lower(name));
