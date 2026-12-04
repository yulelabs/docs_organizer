import { v4 as uuidv4 } from "uuid";
import {
  isClientUser,
  isEmployee,
  isOfficeAdmin,
  MAX_UPLOAD_BYTES,
  type DocumentRecord,
  type DocumentStatus,
  type DocumentType,
  type ClientRecord,
  type InvoiceFields,
  type UserRecord,
} from "@docs-organizer/shared";
import {
  archiveDocument,
  createDocument,
  createOcrJob,
  getDocumentById,
  getLatestOcrJob,
  getOcrJob,
  listDocuments,
  updateDocument,
} from "../db/documents.js";
import {
  getPrimaryEmployeeId,
  listAssignedClientIds,
  listClients,
} from "../repositories/clientRepository.js";
import { recordAuditEvent } from "../repositories/auditRepository.js";
import { enqueueOcrJob } from "./jobs.js";
import { buildOrganizedName, parseInvoiceText } from "./invoice-parser.js";
import { storage } from "./storage.js";

const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/tiff",
  "text/csv",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

function extensionFor(mimeType: string, originalName: string): string {
  const fromName = originalName.includes(".")
    ? originalName.slice(originalName.lastIndexOf(".")).toLowerCase()
    : "";
  if (fromName) return fromName;
  switch (mimeType) {
    case "application/pdf":
      return ".pdf";
    case "image/png":
      return ".png";
    case "image/webp":
      return ".webp";
    case "image/tiff":
      return ".tiff";
    case "text/csv":
      return ".csv";
    default:
      return ".jpg";
  }
}

export function assertAllowedUpload(mimeType: string, sizeBytes: number) {
  if (!ALLOWED_MIME.has(mimeType)) {
    throw new Error(
      "Unsupported file type. Use PDF, PNG, JPG, WEBP, TIFF, CSV, or XLSX.",
    );
  }
  if (sizeBytes > MAX_UPLOAD_BYTES) {
    throw new Error(`File too large (max ${MAX_UPLOAD_BYTES} bytes)`);
  }
}

async function clientIdsVisibleTo(user: UserRecord): Promise<string[] | "all"> {
  if (isOfficeAdmin(user)) return "all";
  if (isEmployee(user)) return listAssignedClientIds(user.id);
  if (isClientUser(user) && user.clientId) return [user.clientId];
  return [];
}

export async function listClientsForUser(
  user: UserRecord,
): Promise<ClientRecord[]> {
  const scope = await clientIdsVisibleTo(user);
  const clients = await listClients();
  if (scope === "all") return clients;
  return clients.filter((client) => scope.includes(client.id));
}

export async function canAccessDocument(
  user: UserRecord,
  document: DocumentRecord,
): Promise<boolean> {
  if (isOfficeAdmin(user)) return true;
  if (!document.clientId) return false;
  if (isClientUser(user)) {
    return user.clientId === document.clientId;
  }
  if (isEmployee(user)) {
    const assigned = await listAssignedClientIds(user.id);
    return assigned.includes(document.clientId);
  }
  return false;
}

export async function listDocumentsForUser(
  user: UserRecord,
  filters: {
    q?: string;
    status?: DocumentStatus;
    documentType?: DocumentType;
    includeArchived?: boolean;
  },
) {
  const scope = await clientIdsVisibleTo(user);
  if (scope !== "all" && scope.length === 0) {
    return { items: [], total: 0 };
  }

  return listDocuments({
    clientIds: scope === "all" ? undefined : scope,
    uploadedByUserId:
      isClientUser(user) && !isEmployee(user) ? user.id : undefined,
    q: filters.q,
    status: filters.status,
    documentType: filters.documentType,
    includeArchived: filters.includeArchived && isOfficeAdmin(user),
  });
}

export async function createUploadForUser(
  user: UserRecord,
  input: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    documentType: DocumentType;
    clientId?: string;
  },
) {
  assertAllowedUpload(input.mimeType, input.sizeBytes);

  let clientId = input.clientId ?? user.clientId;
  if (isClientUser(user) && !isEmployee(user)) {
    if (!user.clientId) {
      throw new Error("Client user is not linked to a client company");
    }
    clientId = user.clientId;
  }
  if (!clientId) {
    const visible = await listClientsForUser(user);
    if (visible.length === 1) {
      clientId = visible[0].id;
    } else if (visible.length === 0) {
      throw new Error(
        "No client company available. Create one in Manage clients first.",
      );
    } else {
      throw new Error("Choose which client this document belongs to");
    }
  }

  if (isEmployee(user) && !isOfficeAdmin(user)) {
    const assigned = await listAssignedClientIds(user.id);
    if (!assigned.includes(clientId)) {
      throw new Error("You are not assigned to this client");
    }
  }

  const primary = await getPrimaryEmployeeId(clientId);
  const id = uuidv4();
  const ext = extensionFor(input.mimeType, input.fileName);
  const storageKey = `clients/${clientId}/${id}${ext}`;

  const document = await createDocument({
    id,
    clientId,
    uploadedByUserId: user.id,
    assignedEmployeeId: primary,
    documentType: input.documentType,
    originalName: input.fileName,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    storageKey,
  });

  await recordAuditEvent({
    documentId: document.id,
    actorUserId: user.id,
    action: "document.uploaded",
    details: { documentType: input.documentType, originalName: input.fileName },
  });

  const uploadTarget = await storage.createUploadTarget({
    key: storageKey,
    mimeType: input.mimeType,
    documentId: id,
  });

  return { document, upload: uploadTarget };
}

export async function startExtraction(user: UserRecord, documentId: string) {
  const document = await getDocumentById(documentId);
  if (!document || !(await canAccessDocument(user, document))) {
    throw new Error("Document not found");
  }

  const job = await createOcrJob(document.id);
  await updateDocument(document.id, {
    extractionStatus: "queued",
    error: null,
  });
  await enqueueOcrJob({ jobId: job.id, documentId: document.id });
  const refreshed = await getDocumentById(document.id);
  return { job, document: refreshed! };
}

export async function claimDocument(user: UserRecord, documentId: string) {
  if (!isEmployee(user)) throw new Error("Only employees can claim documents");
  const document = await getDocumentById(documentId);
  if (!document || !(await canAccessDocument(user, document))) {
    throw new Error("Document not found");
  }
  const updated = await updateDocument(document.id, {
    assignedEmployeeId: user.id,
    status: "in_progress",
  });
  await recordAuditEvent({
    documentId: document.id,
    actorUserId: user.id,
    action: "document.claimed",
  });
  return updated;
}

export async function markProcessed(user: UserRecord, documentId: string) {
  if (!isEmployee(user)) throw new Error("Only employees can process documents");
  const document = await getDocumentById(documentId);
  if (!document || !(await canAccessDocument(user, document))) {
    throw new Error("Document not found");
  }
  const updated = await updateDocument(document.id, {
    status: "processed",
    processedAt: new Date().toISOString(),
  });
  await recordAuditEvent({
    documentId: document.id,
    actorUserId: user.id,
    action: "document.processed",
  });
  return updated;
}

export async function rejectDocument(
  user: UserRecord,
  documentId: string,
  reason: string,
) {
  if (!isEmployee(user)) throw new Error("Only employees can reject documents");
  const document = await getDocumentById(documentId);
  if (!document || !(await canAccessDocument(user, document))) {
    throw new Error("Document not found");
  }
  const updated = await updateDocument(document.id, {
    status: "rejected",
    rejectionReason: reason,
  });
  await recordAuditEvent({
    documentId: document.id,
    actorUserId: user.id,
    action: "document.rejected",
    details: { reason },
  });
  return updated;
}

export async function softArchiveDocument(user: UserRecord, documentId: string) {
  if (!isEmployee(user) && !isOfficeAdmin(user)) {
    throw new Error("Not allowed to archive documents");
  }
  const document = await getDocumentById(documentId);
  if (!document || !(await canAccessDocument(user, document))) {
    throw new Error("Document not found");
  }
  const updated = await archiveDocument(document.id);
  await recordAuditEvent({
    documentId: document.id,
    actorUserId: user.id,
    action: "document.archived",
  });
  return updated;
}

export async function updateDocumentFields(
  user: UserRecord,
  documentId: string,
  fields: Partial<InvoiceFields>,
) {
  const document = await getDocumentById(documentId);
  if (!document || !(await canAccessDocument(user, document))) {
    throw new Error("Document not found");
  }
  const merged = { ...document.fields, ...fields };
  const organized = buildOrganizedName(merged, document.originalName);
  const updated = await updateDocument(document.id, {
    fields: merged,
    organizedName: organized.organizedName,
    organizedPath: organized.organizedPath,
  });
  await recordAuditEvent({
    documentId: document.id,
    actorUserId: user.id,
    action: "document.fields_updated",
  });
  return updated;
}

export async function reparseDocumentFields(
  user: UserRecord,
  documentId: string,
) {
  const document = await getDocumentById(documentId);
  if (!document || !(await canAccessDocument(user, document))) {
    throw new Error("Document not found");
  }
  if (!document.rawText) {
    throw new Error("No OCR text available to reparse");
  }
  const fields = parseInvoiceText(document.rawText);
  const organized = buildOrganizedName(fields, document.originalName);
  return updateDocument(document.id, {
    fields,
    organizedName: organized.organizedName,
    organizedPath: organized.organizedPath,
    extractionStatus: "completed",
    error: null,
  });
}

export async function getDocumentDetail(user: UserRecord, documentId: string) {
  const document = await getDocumentById(documentId);
  if (!document || !(await canAccessDocument(user, document))) {
    return null;
  }
  const job = await getLatestOcrJob(document.id);
  return { document, job };
}

export async function getJobForUser(user: UserRecord, jobId: string) {
  const job = await getOcrJob(jobId);
  if (!job) return null;
  const document = await getDocumentById(job.documentId);
  if (!document || !(await canAccessDocument(user, document))) return null;
  return { job, document };
}
