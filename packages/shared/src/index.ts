export type AppLanguage = "pt" | "en";
export const DEFAULT_LANGUAGE: AppLanguage = "pt";

/** Accounting-office roles (PROJECT.md). */
export type RoleSlug = "client_user" | "employee" | "office_admin";

/** Workflow status for accounting documents. */
export type DocumentStatus =
  | "unprocessed"
  | "in_progress"
  | "needs_info"
  | "processed"
  | "rejected";

/** OCR / import pipeline status (separate from workflow). */
export type ExtractionStatus =
  | "pending"
  | "queued"
  | "processing"
  | "completed"
  | "failed";

export type DocumentType = "invoice" | "credit_note" | "bank_statement";

export type JobStatus = "pending" | "active" | "completed" | "failed";

export type CustomFieldDataType = "text" | "number" | "date" | "select";

export type OAuthProvider = "google" | "facebook" | "github";

export interface RoleRecord {
  readonly slug: RoleSlug;
  readonly name: string;
  readonly description: string | null;
}

export interface ClientRecord {
  readonly id: string;
  readonly name: string;
  readonly taxId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ClientAssignment {
  readonly clientId: string;
  readonly userId: string;
  readonly isPrimary: boolean;
}

/** OCR / structured extraction fields for invoices and credit notes. */
export interface InvoiceFields {
  readonly vendor: string | null;
  readonly invoiceNumber: string | null;
  readonly invoiceDate: string | null;
  readonly dueDate: string | null;
  readonly currency: string | null;
  readonly subtotal: number | null;
  readonly tax: number | null;
  readonly total: number | null;
  readonly nif: string | null;
  readonly category: string | null;
  readonly notes: string | null;
  /** Credit notes may reference the original invoice. */
  readonly originalInvoiceNumber: string | null;
}

export interface BankStatementFields {
  readonly accountHolder: string | null;
  readonly iban: string | null;
  readonly periodStart: string | null;
  readonly periodEnd: string | null;
  readonly openingBalance: number | null;
  readonly closingBalance: number | null;
}

export interface BankTransaction {
  readonly id: string;
  readonly documentId: string;
  readonly txnDate: string | null;
  readonly description: string | null;
  readonly amount: number | null;
  readonly balance: number | null;
  readonly sortOrder: number;
}

export interface DocumentRecord {
  readonly id: string;
  readonly clientId: string | null;
  readonly uploadedByUserId: string | null;
  readonly assignedEmployeeId: string | null;
  readonly documentType: DocumentType;
  readonly originalName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly storageKey: string;
  readonly status: DocumentStatus;
  readonly extractionStatus: ExtractionStatus;
  readonly organizedName: string | null;
  readonly organizedPath: string | null;
  readonly rawText: string | null;
  readonly fields: InvoiceFields;
  readonly bankFields: BankStatementFields | null;
  readonly error: string | null;
  readonly rejectionReason: string | null;
  readonly archivedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly processedAt: string | null;
}

export interface UserRecord {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly avatarUrl: string | null;
  readonly emailVerified: boolean;
  readonly hasPassword: boolean;
  readonly roles: readonly RoleSlug[];
  readonly preferredLanguage: AppLanguage;
  /** Set when the user is a Client User. */
  readonly clientId: string | null;
  readonly createdAt: string;
}

export interface AdminUserRecord extends UserRecord {
  readonly updatedAt: string;
  readonly assignedClientIds: readonly string[];
}

export interface DocumentComment {
  readonly id: string;
  readonly documentId: string;
  readonly authorUserId: string;
  readonly body: string;
  readonly createdAt: string;
}

export interface DocumentNote {
  readonly id: string;
  readonly documentId: string;
  readonly authorUserId: string;
  readonly body: string;
  readonly createdAt: string;
}

export interface CustomFieldDefinition {
  readonly id: string;
  readonly documentType: DocumentType;
  readonly name: string;
  readonly dataType: CustomFieldDataType;
  readonly required: boolean;
  readonly options: readonly string[] | null;
  readonly createdAt: string;
}

export interface CustomFieldValue {
  readonly definitionId: string;
  readonly documentId: string;
  readonly value: string | null;
}

export interface AuditEvent {
  readonly id: string;
  readonly documentId: string | null;
  readonly actorUserId: string | null;
  readonly action: string;
  readonly details: Record<string, unknown>;
  readonly createdAt: string;
}

export interface AuthProvidersResponse {
  readonly password: boolean;
  readonly oauth: readonly OAuthProvider[];
  readonly warnings?: readonly string[];
}

export interface AuthSessionResponse {
  readonly user: UserRecord;
  readonly token: string;
  readonly expiresAt: string;
}

export interface OcrJobRecord {
  readonly id: string;
  readonly documentId: string;
  readonly status: JobStatus;
  readonly progress: number;
  readonly error: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly completedAt: string | null;
}

export interface CreateUploadResponse {
  readonly document: DocumentRecord;
  readonly upload: {
    readonly mode: "local" | "r2";
    readonly url: string;
    readonly headers?: Record<string, string>;
  };
}

export interface CreateOcrJobResponse {
  readonly job: OcrJobRecord;
  readonly document: DocumentRecord;
}

export const ROLE_LABELS: Record<RoleSlug, string> = {
  client_user: "Client User",
  employee: "Accounting Employee",
  office_admin: "Office Admin",
};

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  invoice: "Invoice",
  credit_note: "Credit Note",
  bank_statement: "Bank Statement",
};

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  unprocessed: "Unprocessed",
  in_progress: "In Progress",
  needs_info: "Needs Info",
  processed: "Processed",
  rejected: "Rejected",
};

/** Max upload size (bytes). Chosen for typical PDF/image statements (~25 MiB). */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export function hasRole(
  user: Pick<UserRecord, "roles">,
  role: RoleSlug,
): boolean {
  return user.roles.includes(role);
}

export function isOfficeAdmin(user: Pick<UserRecord, "roles">): boolean {
  return hasRole(user, "office_admin");
}

export function isEmployee(user: Pick<UserRecord, "roles">): boolean {
  return hasRole(user, "employee") || isOfficeAdmin(user);
}

export function isClientUser(user: Pick<UserRecord, "roles">): boolean {
  return hasRole(user, "client_user");
}

export function emptyInvoiceFields(): InvoiceFields {
  return {
    vendor: null,
    invoiceNumber: null,
    invoiceDate: null,
    dueDate: null,
    currency: null,
    subtotal: null,
    tax: null,
    total: null,
    nif: null,
    category: null,
    notes: null,
    originalInvoiceNumber: null,
  };
}

export function emptyBankStatementFields(): BankStatementFields {
  return {
    accountHolder: null,
    iban: null,
    periodStart: null,
    periodEnd: null,
    openingBalance: null,
    closingBalance: null,
  };
}
