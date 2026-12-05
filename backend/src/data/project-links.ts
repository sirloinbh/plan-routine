import type { Db } from './routines.js';

// Queries for project links. Routes validate input and call these.

const columns = 'id, name, url';

export async function listProjectLinks(db: Db) {
  const { rows } = await db.query(`SELECT ${columns} FROM project_links ORDER BY lower(name)`);
  return rows;
}

// A duplicate name (the unique index on lower(name)) throws the database error; the route maps it.
export async function insertProjectLink(db: Db, name: string, url: string) {
  const { rows } = await db.query(
    `INSERT INTO project_links (name, url) VALUES ($1, $2) RETURNING ${columns}`,
    [name, url],
  );
  return rows[0];
}

/** True when a project was deleted. Routines linked to it lose the link and stay as they are. */
export async function deleteProjectLink(db: Db, id: number) {
  const { rows } = await db.query('DELETE FROM project_links WHERE id = $1 RETURNING id', [id]);
  return rows.length > 0;
}
