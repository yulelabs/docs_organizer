import bcrypt from "bcryptjs";
import type { PoolClient } from "pg";
import { pool } from "./client.js";

const SUPER_ADMIN_EMAIL = "yulelabs.com@gmail.com";
const SUPER_ADMIN_PASSWORD = "changeme";
const SUPER_ADMIN_NAME = "Yulelabs Admin";

async function ensureRole(
  client: PoolClient,
  slug: string,
  name: string,
  description: string,
) {
  await client.query(
    `INSERT INTO roles (slug, name, description)
     VALUES ($1, $2, $3)
     ON CONFLICT (slug) DO UPDATE
       SET name = EXCLUDED.name,
           description = EXCLUDED.description`,
    [slug, name, description],
  );
}

export async function seedRolesAndSuperAdmin(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    await ensureRole(
      client,
      "client_user",
      "Client User",
      "Belongs to one client company; uploads and tracks documents",
    );
    await ensureRole(
      client,
      "employee",
      "Accounting Employee",
      "Processes documents for assigned clients",
    );
    await ensureRole(
      client,
      "office_admin",
      "Office Admin",
      "Configures clients, employees, fields, and assignments",
    );

    // Remap legacy roles → office model
    await client.query(
      `INSERT INTO user_roles (user_id, role_id)
       SELECT ur.user_id, new_role.id
       FROM user_roles ur
       JOIN roles old_role ON old_role.id = ur.role_id
       JOIN roles new_role ON new_role.slug = CASE old_role.slug
         WHEN 'super_user' THEN 'office_admin'
         WHEN 'team_member' THEN 'employee'
         WHEN 'user' THEN 'client_user'
         ELSE NULL
       END
       WHERE new_role.id IS NOT NULL
       ON CONFLICT DO NOTHING`,
    );

    const existing = await client.query<{ id: string }>(
      `SELECT id FROM users WHERE lower(email) = lower($1)`,
      [SUPER_ADMIN_EMAIL],
    );

    let userId = existing.rows[0]?.id;
    if (!userId) {
      const passwordHash = await bcrypt.hash(SUPER_ADMIN_PASSWORD, 12);
      const created = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, name, email_verified)
         VALUES (lower($1), $2, $3, TRUE)
         RETURNING id`,
        [SUPER_ADMIN_EMAIL, passwordHash, SUPER_ADMIN_NAME],
      );
      userId = created.rows[0].id;
      console.log(`Seeded office admin user: ${SUPER_ADMIN_EMAIL}`);
    } else {
      console.log(`Office admin already exists: ${SUPER_ADMIN_EMAIL}`);
    }

    await client.query(
      `INSERT INTO user_roles (user_id, role_id)
       SELECT $1, r.id FROM roles r WHERE r.slug = 'office_admin'
       ON CONFLICT DO NOTHING`,
      [userId],
    );

    // Ensure every user has at least client_user if they have no office roles
    await client.query(
      `INSERT INTO user_roles (user_id, role_id)
       SELECT u.id, r.id
       FROM users u
       CROSS JOIN roles r
       WHERE r.slug = 'client_user'
         AND NOT EXISTS (
           SELECT 1
           FROM user_roles ur
           JOIN roles rr ON rr.id = ur.role_id
           WHERE ur.user_id = u.id
             AND rr.slug IN ('client_user', 'employee', 'office_admin')
         )
       ON CONFLICT DO NOTHING`,
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
