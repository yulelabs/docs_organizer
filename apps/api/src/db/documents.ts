import type {
  BankStatementFields,
  DocumentRecord,
  DocumentStatus,
  DocumentType,
  ExtractionStatus,
  InvoiceFields,
  JobStatus,
  OcrJobRecord,
} from "@docs-organizer/shared";
import {
  emptyBankStatementFields,
  emptyInvoiceFields,
} from "@docs-organizer/shared";
import { query } from "./client.js";

type DocumentRow = {
  id: string;
  client_id: string | null;
  uploaded_by_user_id: string | null;
  assigned_employee_id: string | null;
  user_id: string | null;
  document_type: DocumentType | string | null;
  original_name: string;
  mime_type: string;
  size_bytes: string | number;
  storage_key: string;
  status: DocumentStatus | string;
  extraction_status: ExtractionStatus | string | null;
  organized_name: string | null;
  organized_path: string | null;
  raw_text: string | null;
  fields: InvoiceFields | string;
  bank_fields: BankStatementFields | string | null;
  error: string | null;
  rejection_reason: string | null;
  archived_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
  processed_at: Date | string | null;
};

type JobRow = {
  id: string;
  document_id: string;
  status: JobStatus;
  progress: number;
  error: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  completed_at: Date | string | null;
};

function toIso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function parseFields(raw: InvoiceFields | string): InvoiceFields {
  const parsed = typeof raw === "string" ? (JSON.parse(raw) as InvoiceFields) : raw;
  return { ...emptyInvoiceFields(), ...parsed };
}

function parseBankFields(
  raw: BankStatementFields | string | null,
): BankStatementFields | null {
  if (raw == null) return null;
  const parsed =
    typeof raw === "string" ? (JSON.parse(raw) as BankStatementFields) : raw;
  return { ...emptyBankStatementFields(), ...parsed };
}

function normalizeStatus(status: string): DocumentStatus {
  if (
    status === "unprocessed" ||
    status === "in_progress" ||
    status === "needs_info" ||
    status === "processed" ||
    status === "rejected"
  ) {
    return status;
  }
  if (status === "completed") return "processed";
  if (status === "failed") return "rejected";
  return "unprocessed";
}

function normalizeExtraction(status: string | null): ExtractionStatus {
  if (
    status === "pending" ||
    status === "queued" ||
    status === "processing" ||
    status === "completed" ||
    status === "failed"
  ) {
    return status;
  }
  return "pending";
}

function normalizeType(value: string | null): DocumentType {
  if (value === "credit_note" || value === "bank_statement") return value;
  return "invoice";
}

export function mapDocument(row: DocumentRow): DocumentRecord {
  return {
    id: row.id,
    clientId: row.client_id,
    uploadedByUserId: row.uploaded_by_user_id ?? row.user_id,
    assignedEmployeeId: row.assigned_employee_id,
    documentType: normalizeType(row.document_type),
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    storageKey: row.storage_key,
    status: normalizeStatus(String(row.status)),
    extractionStatus: normalizeExtraction(
      row.extraction_status ? String(row.extraction_status) : null,
    ),
    organizedName: row.organized_name,
    organizedPath: row.organized_path,
    rawText: row.raw_text,
    fields: parseFields(row.fields),
    bankFields: parseBankFields(row.bank_fields),
    error: row.error,
    rejectionReason: row.rejection_reason,
    archivedAt: toIso(row.archived_at),
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
    processedAt: toIso(row.processed_at),
  };
}

export function mapJob(row: JobRow): OcrJobRecord {
  return {
    id: row.id,
    documentId: row.document_id,
    status: row.status,
    progress: row.progress,
    error: row.error,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
    completedAt: toIso(row.completed_at),
  };
}

export async function createDocument(input: {
  id: string;
  clientId: string;
  uploadedByUserId: string;
  assignedEmployeeId?: string | null;
  documentType: DocumentType;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
}): Promise<DocumentRecord> {
  const result = await query<DocumentRow>(
    `INSERT INTO documents (
       id, client_id, uploaded_by_user_id, assigned_employee_id, user_id,
       document_type, original_name, mime_type, size_bytes, storage_key,
       status, extraction_status, fields
     ) VALUES ($1,$2,$3,$4,$3,$5,$6,$7,$8,$9,'unprocessed','pending','{}'::jsonb)
     RETURNING *`,
    [
      input.id,
      input.clientId,
      input.uploadedByUserId,
      input.assignedEmployeeId ?? null,
      input.documentType,
      input.originalName,
      input.mimeType,
      input.sizeBytes,
      input.storageKey,
    ],
  );
  return mapDocument(result.rows[0]);
}

export async function getDocumentById(id: string): Promise<DocumentRecord | null> {
  const result = await query<DocumentRow>(`SELECT * FROM documents WHERE id = $1`, [
    id,
  ]);
  return result.rows[0] ? mapDocument(result.rows[0]) : null;
}

/** @deprecated Prefer getDocumentById + access checks in services. */
export async function getDocument(
  id: string,
  _userId?: string,
): Promise<DocumentRecord | null> {
  return getDocumentById(id);
}

export async function listDocuments(params: {
  clientIds?: string[];
  uploadedByUserId?: string;
  assignedEmployeeId?: string;
  q?: string;
  status?: DocumentStatus;
  documentType?: DocumentType;
  includeArchived?: boolean;
  limit?: number;
  offset?: number;
}): Promise<{ items: DocumentRecord[]; total: number }> {
  const filters: string[] = [];
  const values: unknown[] = [];

  if (!params.includeArchived) {
    filters.push("archived_at IS NULL");
  }

  if (params.clientIds?.length) {
    values.push(params.clientIds);
    filters.push(`client_id = ANY($${values.length}::uuid[])`);
  }

  if (params.uploadedByUserId) {
    values.push(params.uploadedByUserId);
    filters.push(
      `(uploaded_by_user_id = $${values.length} OR user_id = $${values.length})`,
    );
  }

  if (params.assignedEmployeeId) {
    values.push(params.assignedEmployeeId);
    filters.push(`assigned_employee_id = $${values.length}`);
  }

  if (params.status) {
    values.push(params.status);
    filters.push(`status = $${values.length}`);
  }

  if (params.documentType) {
    values.push(params.documentType);
    filters.push(`document_type = $${values.length}`);
  }

  if (params.q) {
    values.push(`%${params.q}%`);
    filters.push(
      `(original_name ILIKE $${values.length}
        OR organized_name ILIKE $${values.length}
        OR fields->>'vendor' ILIKE $${values.length}
        OR fields->>'invoiceNumber' ILIKE $${values.length}
        OR raw_text ILIKE $${values.length})`,
    );
  }

  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const limit = Math.min(params.limit ?? 50, 200);
  const offset = params.offset ?? 0;

  const countResult = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM documents ${where}`,
    values,
  );

  const listValues = [...values, limit, offset];
  const result = await query<DocumentRow>(
    `SELECT * FROM documents
     ${where}
     ORDER BY created_at DESC
     LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    listValues,
  );

  return {
    items: result.rows.map(mapDocument),
    total: Number(countResult.rows[0]?.count ?? 0),
  };
}

export async function updateDocument(
  id: string,
  patch: Partial<{
    status: DocumentStatus;
    extractionStatus: ExtractionStatus;
    assignedEmployeeId: string | null;
    sizeBytes: number;
    organizedName: string | null;
    organizedPath: string | null;
    rawText: string | null;
    fields: InvoiceFields;
    bankFields: BankStatementFields | null;
    error: string | null;
    rejectionReason: string | null;
    archivedAt: string | null;
    processedAt: string | null;
  }>,
): Promise<DocumentRecord> {
  const sets: string[] = ["updated_at = NOW()"];
  const values: unknown[] = [];

  const setCol = (column: string, value: unknown, cast?: string) => {
    values.push(value);
    sets.push(`${column} = $${values.length}${cast ? `::${cast}` : ""}`);
  };

  if (patch.status !== undefined) setCol("status", patch.status);
  if (patch.extractionStatus !== undefined) {
    setCol("extraction_status", patch.extractionStatus);
  }
  if (patch.assignedEmployeeId !== undefined) {
    setCol("assigned_employee_id", patch.assignedEmployeeId);
  }
  if (patch.sizeBytes !== undefined) setCol("size_bytes", patch.sizeBytes);
  if (patch.organizedName !== undefined) setCol("organized_name", patch.organizedName);
  if (patch.organizedPath !== undefined) setCol("organized_path", patch.organizedPath);
  if (patch.rawText !== undefined) setCol("raw_text", patch.rawText);
  if (patch.fields !== undefined) {
    setCol("fields", JSON.stringify(patch.fields), "jsonb");
  }
  if (patch.bankFields !== undefined) {
    setCol(
      "bank_fields",
      patch.bankFields == null ? null : JSON.stringify(patch.bankFields),
      patch.bankFields == null ? undefined : "jsonb",
    );
  }
  if (patch.error !== undefined) setCol("error", patch.error);
  if (patch.rejectionReason !== undefined) {
    setCol("rejection_reason", patch.rejectionReason);
  }
  if (patch.archivedAt !== undefined) {
    setCol("archived_at", patch.archivedAt, "timestamptz");
  }
  if (patch.processedAt !== undefined) {
    setCol("processed_at", patch.processedAt, "timestamptz");
  }

  values.push(id);
  const result = await query<DocumentRow>(
    `UPDATE documents SET ${sets.join(", ")} WHERE id = $${values.length} RETURNING *`,
    values,
  );
  if (!result.rows[0]) throw new Error(`Document not found: ${id}`);
  return mapDocument(result.rows[0]);
}

/** Soft-archive only — hard delete is forbidden by retention rules. */
export async function archiveDocument(id: string): Promise<DocumentRecord> {
  return updateDocument(id, { archivedAt: new Date().toISOString() });
}

export async function createOcrJob(documentId: string): Promise<OcrJobRecord> {
  const result = await query<JobRow>(
    `INSERT INTO ocr_jobs (document_id, status, progress)
     VALUES ($1, 'pending', 0)
     RETURNING *`,
    [documentId],
  );
  return mapJob(result.rows[0]);
}

export async function getOcrJob(id: string): Promise<OcrJobRecord | null> {
  const result = await query<JobRow>(`SELECT * FROM ocr_jobs WHERE id = $1`, [id]);
  return result.rows[0] ? mapJob(result.rows[0]) : null;
}

export async function getLatestOcrJob(
  documentId: string,
): Promise<OcrJobRecord | null> {
  const result = await query<JobRow>(
    `SELECT * FROM ocr_jobs
     WHERE document_id = $1
     ORDER BY created_at DESC
     LIMIT 1`,
    [documentId],
  );
  return result.rows[0] ? mapJob(result.rows[0]) : null;
}

export async function updateOcrJob(
  id: string,
  patch: Partial<{
    status: JobStatus;
    progress: number;
    error: string | null;
    completedAt: string | null;
  }>,
): Promise<OcrJobRecord> {
  const sets: string[] = ["updated_at = NOW()"];
  const values: unknown[] = [];

  const setCol = (column: string, value: unknown, cast?: string) => {
    values.push(value);
    sets.push(`${column} = $${values.length}${cast ? `::${cast}` : ""}`);
  };

  if (patch.status !== undefined) setCol("status", patch.status);
  if (patch.progress !== undefined) setCol("progress", patch.progress);
  if (patch.error !== undefined) setCol("error", patch.error);
  if (patch.completedAt !== undefined) {
    setCol("completed_at", patch.completedAt, "timestamptz");
  }

  values.push(id);
  const result = await query<JobRow>(
    `UPDATE ocr_jobs SET ${sets.join(", ")} WHERE id = $${values.length} RETURNING *`,
    values,
  );
  if (!result.rows[0]) throw new Error(`OCR job not found: ${id}`);
  return mapJob(result.rows[0]);
}
