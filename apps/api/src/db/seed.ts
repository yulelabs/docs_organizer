import bcrypt from "bcryptjs";
import type { PoolClient } from "pg";
import { pool } from "./client.js";
import { config } from "../config.js";

const SUPER_ADMIN_EMAIL = "yulelabs.com@gmail.com";
const SUPER_ADMIN_PASSWORD = "changeme";
const SUPER_ADMIN_NAME = "Yulelabs Admin";

/** Local-only convenience login (never seeded in production). */
export const LOCAL_ADMIN_EMAIL = "admin@admin.com";
export const LOCAL_ADMIN_PASSWORD = "admin";
const LOCAL_ADMIN_NAME = "Local Admin";
const LOCAL_DEMO_CLIENT_NAME = "Cliente Local";

function isLocalDevDatabase(): boolean {
  if (config.nodeEnv === "production") return false;
  try {
    const host = new URL(config.databaseUrl).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "postgres";
  } catch {
    return /localhost|127\.0\.0\.1|@postgres[:/]/.test(config.databaseUrl);
  }
}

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

async function ensureLocalDemoClient(
  client: PoolClient,
  adminUserId: string,
): Promise<void> {
  const existing = await client.query<{ id: string }>(
    `SELECT id FROM clients WHERE lower(name) = lower($1)`,
    [LOCAL_DEMO_CLIENT_NAME],
  );
  let clientId = existing.rows[0]?.id;
  if (!clientId) {
    const created = await client.query<{ id: string }>(
      `INSERT INTO clients (name) VALUES ($1) RETURNING id`,
      [LOCAL_DEMO_CLIENT_NAME],
    );
    clientId = created.rows[0].id;
    console.log(`Seeded local client: ${LOCAL_DEMO_CLIENT_NAME}`);
  }

  const hasPrimary = await client.query(
    `SELECT 1 FROM client_employees WHERE client_id = $1 AND is_primary = TRUE`,
    [clientId],
  );
  await client.query(
    `INSERT INTO client_employees (client_id, user_id, is_primary)
     VALUES ($1, $2, $3)
     ON CONFLICT (client_id, user_id) DO NOTHING`,
    [clientId, adminUserId, hasPrimary.rowCount === 0],
  );
}

async function ensureOfficeAdmin(
  client: PoolClient,
  input: {
    email: string;
    password: string;
    name: string;
    /** When true, always reset password hash (local convenience account). */
    resetPassword: boolean;
  },
): Promise<string> {
  const existing = await client.query<{ id: string }>(
    `SELECT id FROM users WHERE lower(email) = lower($1)`,
    [input.email],
  );

  let userId = existing.rows[0]?.id;
  const passwordHash = await bcrypt.hash(input.password, 12);

  if (!userId) {
    const created = await client.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, name, email_verified)
       VALUES (lower($1), $2, $3, TRUE)
       RETURNING id`,
      [input.email, passwordHash, input.name],
    );
    userId = created.rows[0].id;
    console.log(`Seeded office admin user: ${input.email}`);
  } else {
    if (input.resetPassword) {
      await client.query(
        `UPDATE users
         SET password_hash = $2, name = COALESCE(name, $3), email_verified = TRUE, updated_at = NOW()
         WHERE id = $1`,
        [userId, passwordHash, input.name],
      );
      console.log(`Reset local office admin password: ${input.email}`);
    } else {
      console.log(`Office admin already exists: ${input.email}`);
    }
  }

  await client.query(
    `INSERT INTO user_roles (user_id, role_id)
     SELECT $1, r.id FROM roles r WHERE r.slug = 'office_admin'
     ON CONFLICT DO NOTHING`,
    [userId],
  );
  return userId;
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

    await ensureOfficeAdmin(client, {
      email: SUPER_ADMIN_EMAIL,
      password: SUPER_ADMIN_PASSWORD,
      name: SUPER_ADMIN_NAME,
      resetPassword: false,
    });

    if (isLocalDevDatabase()) {
      const localAdminId = await ensureOfficeAdmin(client, {
        email: LOCAL_ADMIN_EMAIL,
        password: LOCAL_ADMIN_PASSWORD,
        name: LOCAL_ADMIN_NAME,
        resetPassword: true,
      });
      await ensureLocalDemoClient(client, localAdminId);
      console.log(
        `Local login: ${LOCAL_ADMIN_EMAIL} / ${LOCAL_ADMIN_PASSWORD}`,
      );
    }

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
