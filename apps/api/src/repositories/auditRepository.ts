import { query } from "../db/client.js";

export async function recordAuditEvent(input: {
  documentId?: string | null;
  actorUserId?: string | null;
  action: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  await query(
    `INSERT INTO audit_events (document_id, actor_user_id, action, details)
     VALUES ($1, $2, $3, $4::jsonb)`,
    [
      input.documentId ?? null,
      input.actorUserId ?? null,
      input.action,
      JSON.stringify(input.details ?? {}),
    ],
  );
}

export async function listAuditEvents(documentId?: string) {
  if (documentId) {
    const result = await query<{
      id: string;
      document_id: string | null;
      actor_user_id: string | null;
      action: string;
      details: Record<string, unknown> | string;
      created_at: Date | string;
    }>(
      `SELECT * FROM audit_events WHERE document_id = $1 ORDER BY created_at DESC LIMIT 200`,
      [documentId],
    );
    return result.rows;
  }
  const result = await query<{
    id: string;
    document_id: string | null;
    actor_user_id: string | null;
    action: string;
    details: Record<string, unknown> | string;
    created_at: Date | string;
  }>(`SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 200`);
  return result.rows;
}
