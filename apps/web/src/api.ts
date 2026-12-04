import type {
  AdminUserRecord,
  AppLanguage,
  AuthProvidersResponse,
  AuthSessionResponse,
  ClientAssignment,
  ClientRecord,
  DocumentComment,
  DocumentNote,
  DocumentRecord,
  DocumentStatus,
  DocumentType,
  InvoiceFields,
  OAuthProvider,
  OcrJobRecord,
  RoleSlug,
  UserRecord,
} from "@docs-organizer/shared";

const API_BASE = import.meta.env.VITE_API_BASE ?? "";
const TOKEN_KEY = "docs_organizer_token";

export type ClientWithEmployees = ClientRecord & {
  employees: ClientAssignment[];
};

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!(init?.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const token = getStoredToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // ignore
    }
    const error = new Error(message) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export const api = {
  getProviders() {
    return request<AuthProvidersResponse>("/api/auth/providers");
  },

  me() {
    return request<{ user: UserRecord }>("/api/auth/me");
  },

  updatePreferences(input: { preferredLanguage: AppLanguage }) {
    return request<{ user: UserRecord }>("/api/auth/me", {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },

  register(input: {
    email: string;
    password: string;
    name?: string;
    preferredLanguage?: AppLanguage;
  }) {
    return request<AuthSessionResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  login(input: { email: string; password: string }) {
    return request<AuthSessionResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  logout() {
    return request<void>("/api/auth/logout", { method: "POST", body: "{}" });
  },

  oauthUrl(provider: OAuthProvider, redirect = window.location.origin) {
    const params = new URLSearchParams({ redirect });
    return `${API_BASE}/api/auth/oauth/${provider}?${params}`;
  },

  listDocuments(params?: {
    q?: string;
    status?: DocumentStatus | string;
    documentType?: DocumentType | string;
  }) {
    const search = new URLSearchParams();
    if (params?.q) search.set("q", params.q);
    if (params?.status) search.set("status", params.status);
    if (params?.documentType) search.set("documentType", params.documentType);
    const qs = search.toString();
    return request<{ items: DocumentRecord[]; total: number }>(
      `/api/documents${qs ? `?${qs}` : ""}`,
    );
  },

  getDocument(id: string) {
    return request<{ document: DocumentRecord; job: OcrJobRecord | null }>(
      `/api/documents/${id}`,
    );
  },

  listClients() {
    return request<{ clients: ClientRecord[] }>("/api/clients");
  },

  createUpload(input: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    documentType?: DocumentType;
    clientId?: string;
  }) {
    return request<import("@docs-organizer/shared").CreateUploadResponse>(
      "/api/uploads",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  },

  async uploadFile(
    _documentId: string,
    upload: {
      mode: "local" | "r2";
      url: string;
      headers?: Record<string, string>;
    },
    file: File,
  ) {
    if (upload.mode === "local") {
      const form = new FormData();
      form.append("file", file);
      return request<{ document: DocumentRecord }>(upload.url, {
        method: "PUT",
        body: form,
      });
    }

    const res = await fetch(upload.url, {
      method: "PUT",
      headers: {
        "Content-Type": file.type,
        ...upload.headers,
      },
      body: file,
    });
    if (!res.ok) {
      throw new Error(`R2 upload failed (${res.status})`);
    }
  },

  startOcr(documentId: string) {
    return request<import("@docs-organizer/shared").CreateOcrJobResponse>(
      "/api/ocr-jobs",
      {
        method: "POST",
        body: JSON.stringify({ documentId }),
      },
    );
  },

  reparseDocument(id: string) {
    return request<{ document: DocumentRecord }>(`/api/documents/${id}/reparse`, {
      method: "POST",
      body: "{}",
    });
  },

  claimDocument(id: string) {
    return request<{ document: DocumentRecord }>(`/api/documents/${id}/claim`, {
      method: "POST",
      body: "{}",
    });
  },

  processDocument(id: string) {
    return request<{ document: DocumentRecord }>(
      `/api/documents/${id}/process`,
      {
        method: "POST",
        body: "{}",
      },
    );
  },

  rejectDocument(id: string, reason: string) {
    return request<{ document: DocumentRecord }>(
      `/api/documents/${id}/reject`,
      {
        method: "POST",
        body: JSON.stringify({ reason }),
      },
    );
  },

  archiveDocument(id: string) {
    return request<{ document: DocumentRecord }>(
      `/api/documents/${id}/archive`,
      {
        method: "POST",
        body: "{}",
      },
    );
  },

  listComments(id: string) {
    return request<{ comments: DocumentComment[] }>(
      `/api/documents/${id}/comments`,
    );
  },

  addComment(id: string, body: string) {
    return request<{ comment: DocumentComment }>(
      `/api/documents/${id}/comments`,
      {
        method: "POST",
        body: JSON.stringify({ body }),
      },
    );
  },

  listNotes(id: string) {
    return request<{ notes: DocumentNote[] }>(`/api/documents/${id}/notes`);
  },

  addNote(id: string, body: string) {
    return request<{ note: DocumentNote }>(`/api/documents/${id}/notes`, {
      method: "POST",
      body: JSON.stringify({ body }),
    });
  },

  getJob(id: string) {
    return request<{
      job: OcrJobRecord;
      document: DocumentRecord | null;
    }>(`/api/ocr-jobs/${id}`);
  },

  updateDocument(id: string, fields: Partial<InvoiceFields>) {
    return request<{ document: DocumentRecord }>(`/api/documents/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ fields }),
    });
  },

  async downloadCsv() {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/api/export/csv`, {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) throw new Error("CSV export failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "documents.csv";
    a.click();
    URL.revokeObjectURL(url);
  },

  fileUrl(id: string) {
    const token = getStoredToken();
    const base = `${API_BASE}/api/documents/${id}/file`;
    return token ? `${base}?access_token=${encodeURIComponent(token)}` : base;
  },

  adminListUsers() {
    return request<{ users: AdminUserRecord[] }>("/api/admin/users");
  },

  adminCreateUser(input: {
    email: string;
    password: string;
    name?: string;
    roles?: RoleSlug[];
    clientId?: string;
  }) {
    return request<{ user: AdminUserRecord }>("/api/admin/users", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  adminUpdateUser(
    id: string,
    input: {
      email?: string;
      name?: string | null;
      emailVerified?: boolean;
      clientId?: string | null;
    },
  ) {
    return request<{ user: AdminUserRecord }>(`/api/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },

  adminSetRoles(id: string, roles: RoleSlug[]) {
    return request<{ user: AdminUserRecord }>(`/api/admin/users/${id}/roles`, {
      method: "PUT",
      body: JSON.stringify({ roles }),
    });
  },

  adminResetPassword(id: string, password: string) {
    return request<void>(`/api/admin/users/${id}/password`, {
      method: "POST",
      body: JSON.stringify({ password, revokeSessions: true }),
    });
  },

  adminListClients() {
    return request<{ clients: ClientWithEmployees[] }>("/api/admin/clients");
  },

  adminCreateClient(input: {
    name: string;
    taxId?: string | null;
    employeeIds?: { userId: string; isPrimary?: boolean }[];
  }) {
    return request<{ client: ClientWithEmployees }>("/api/admin/clients", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  adminUpdateClient(
    id: string,
    input: { name?: string; taxId?: string | null },
  ) {
    return request<{ client: ClientWithEmployees }>(
      `/api/admin/clients/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify(input),
      },
    );
  },

  adminSetClientEmployees(
    id: string,
    employees: { userId: string; isPrimary?: boolean }[],
  ) {
    return request<{ client: ClientWithEmployees }>(
      `/api/admin/clients/${id}/employees`,
      {
        method: "PUT",
        body: JSON.stringify({ employees }),
      },
    );
  },
};
