import type { ClientAssignment, ClientRecord } from "@docs-organizer/shared";
import { query } from "../db/client.js";

type ClientRow = {
  id: string;
  name: string;
  tax_id: string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapClient(row: ClientRow): ClientRecord {
  return {
    id: row.id,
    name: row.name,
    taxId: row.tax_id,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export async function listClients(): Promise<ClientRecord[]> {
  const result = await query<ClientRow>(
    `SELECT * FROM clients ORDER BY lower(name)`,
  );
  return result.rows.map(mapClient);
}

export async function getClient(id: string): Promise<ClientRecord | null> {
  const result = await query<ClientRow>(`SELECT * FROM clients WHERE id = $1`, [
    id,
  ]);
  return result.rows[0] ? mapClient(result.rows[0]) : null;
}

export async function createClient(input: {
  name: string;
  taxId?: string | null;
}): Promise<ClientRecord> {
  const result = await query<ClientRow>(
    `INSERT INTO clients (name, tax_id) VALUES ($1, $2) RETURNING *`,
    [input.name.trim(), input.taxId?.trim() || null],
  );
  return mapClient(result.rows[0]);
}

export async function updateClient(
  id: string,
  patch: { name?: string; taxId?: string | null },
): Promise<ClientRecord> {
  const sets: string[] = ["updated_at = NOW()"];
  const values: unknown[] = [];
  if (patch.name !== undefined) {
    values.push(patch.name.trim());
    sets.push(`name = $${values.length}`);
  }
  if (patch.taxId !== undefined) {
    values.push(patch.taxId?.trim() || null);
    sets.push(`tax_id = $${values.length}`);
  }
  values.push(id);
  const result = await query<ClientRow>(
    `UPDATE clients SET ${sets.join(", ")} WHERE id = $${values.length} RETURNING *`,
    values,
  );
  if (!result.rows[0]) throw new Error("Client not found");
  return mapClient(result.rows[0]);
}

export async function getClientIdForUser(userId: string): Promise<string | null> {
  const result = await query<{ client_id: string }>(
    `SELECT client_id FROM client_users WHERE user_id = $1`,
    [userId],
  );
  return result.rows[0]?.client_id ?? null;
}

export async function setClientUser(
  clientId: string | null,
  userId: string,
): Promise<void> {
  await query(`DELETE FROM client_users WHERE user_id = $1`, [userId]);
  if (!clientId) return;
  await query(
    `INSERT INTO client_users (client_id, user_id) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET client_id = EXCLUDED.client_id`,
    [clientId, userId],
  );
}

export async function listClientEmployees(
  clientId: string,
): Promise<ClientAssignment[]> {
  const result = await query<{
    client_id: string;
    user_id: string;
    is_primary: boolean;
  }>(
    `SELECT client_id, user_id, is_primary FROM client_employees WHERE client_id = $1`,
    [clientId],
  );
  return result.rows.map((row) => ({
    clientId: row.client_id,
    userId: row.user_id,
    isPrimary: row.is_primary,
  }));
}

export async function listAssignedClientIds(userId: string): Promise<string[]> {
  const result = await query<{ client_id: string }>(
    `SELECT client_id FROM client_employees WHERE user_id = $1`,
    [userId],
  );
  return result.rows.map((row) => row.client_id);
}

export async function setClientEmployees(
  clientId: string,
  assignments: Array<{ userId: string; isPrimary: boolean }>,
): Promise<void> {
  await query(`DELETE FROM client_employees WHERE client_id = $1`, [clientId]);
  let primarySet = false;
  for (const assignment of assignments) {
    const isPrimary = assignment.isPrimary && !primarySet;
    if (isPrimary) primarySet = true;
    await query(
      `INSERT INTO client_employees (client_id, user_id, is_primary)
       VALUES ($1, $2, $3)`,
      [clientId, assignment.userId, isPrimary],
    );
  }
  if (!primarySet && assignments[0]) {
    await query(
      `UPDATE client_employees SET is_primary = TRUE
       WHERE client_id = $1 AND user_id = $2`,
      [clientId, assignments[0].userId],
    );
  }
}

export async function getPrimaryEmployeeId(
  clientId: string,
): Promise<string | null> {
  const result = await query<{ user_id: string }>(
    `SELECT user_id FROM client_employees
     WHERE client_id = $1 AND is_primary = TRUE
     LIMIT 1`,
    [clientId],
  );
  return result.rows[0]?.user_id ?? null;
}
