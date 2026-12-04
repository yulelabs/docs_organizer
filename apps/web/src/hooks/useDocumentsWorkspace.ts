import { useEffect, useRef, useState, useTransition } from "react";
import type {
  ClientRecord,
  DocumentRecord,
  DocumentStatus,
  DocumentType,
  InvoiceFields,
  OcrJobRecord,
} from "@docs-organizer/shared";
import { api } from "../api";
import { useI18n } from "../i18n/I18nProvider";

type UploadNotice = { id: string; name: string; state: string };

export function useDocumentsWorkspace() {
  const { t } = useI18n();
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedJob, setSelectedJob] = useState<OcrJobRecord | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notices, setNotices] = useState<UploadNotice[]>([]);
  const [draft, setDraft] = useState<InvoiceFields | null>(null);
  const [documentType, setDocumentType] = useState<DocumentType>("invoice");
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [clientId, setClientId] = useState("");
  const [pending, startTransition] = useTransition();
  const pollRef = useRef<number | null>(null);

  const selected =
    documents.find((d) => d.id === selectedId) ?? null;

  async function refresh(selectId?: string | null) {
    const data = await api.listDocuments({
      q: query || undefined,
      status: (statusFilter || undefined) as DocumentStatus | undefined,
      documentType: (typeFilter || undefined) as DocumentType | undefined,
    });
    setDocuments(data.items);
    const nextId = selectId === undefined ? selectedId : selectId;
    if (nextId) {
      const detail = await api.getDocument(nextId);
      setSelectedJob(detail.job);
      setDraft(detail.document.fields);
      setDocuments((prev) => {
        const others = prev.filter((d) => d.id !== detail.document.id);
        return [detail.document, ...others].sort(
          (a, b) => +new Date(b.createdAt) - +new Date(a.createdAt),
        );
      });
    }
  }

  useEffect(() => {
    api
      .listClients()
      .then((data) => {
        setClients(data.clients);
        if (data.clients.length === 1) setClientId(data.clients[0].id);
      })
      .catch(() => setClients([]));
  }, []);

  useEffect(() => {
    startTransition(() => {
      refresh().catch((err) =>
        setError(err instanceof Error ? err.message : t("failedLoad")),
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      refresh().catch((err) =>
        setError(err instanceof Error ? err.message : t("failedLoad")),
      );
    }, 250);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, statusFilter, typeFilter]);

  useEffect(() => {
    if (
      !selectedJob ||
      selectedJob.status === "completed" ||
      selectedJob.status === "failed"
    ) {
      if (pollRef.current) window.clearInterval(pollRef.current);
      return;
    }

    pollRef.current = window.setInterval(() => {
      api
        .getJob(selectedJob.id)
        .then((result) => {
          setSelectedJob(result.job);
          if (result.document) {
            setDocuments((prev) =>
              prev.map((d) =>
                d.id === result.document!.id ? result.document! : d,
              ),
            );
            setDraft(result.document.fields);
          }
          if (
            result.job.status === "completed" ||
            result.job.status === "failed"
          ) {
            refresh(result.job.documentId).catch(() => undefined);
          }
        })
        .catch(() => undefined);
    }, 1500);

    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedJob?.id, selectedJob?.status]);

  async function processFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (!files.length) return;
    setBusy(true);
    setError(null);
    try {
      for (const file of files) {
        const noticeId = `${Date.now()}-${file.name}`;
        setNotices((prev) => [
          ...prev,
          { id: noticeId, name: file.name, state: t("uploading") },
        ]);
        const created = await api.createUpload({
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
          documentType,
          clientId: clientId || undefined,
        });
        await api.uploadFile(created.document.id, created.upload, file);
        setNotices((prev) =>
          prev.map((n) =>
            n.id === noticeId ? { ...n, state: t("queuedOcr") } : n,
          ),
        );
        await api.startOcr(created.document.id);
        setNotices((prev) =>
          prev.map((n) =>
            n.id === noticeId ? { ...n, state: t("processing") } : n,
          ),
        );
        await refresh(created.document.id);
        setSelectedId(created.document.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("uploadFailed"));
    } finally {
      setBusy(false);
      window.setTimeout(() => setNotices([]), 2500);
    }
  }

  async function selectDocument(id: string) {
    setSelectedId(id);
    setBusy(true);
    try {
      const detail = await api.getDocument(id);
      setSelectedJob(detail.job);
      setDraft(detail.document.fields);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("openFailed"));
    } finally {
      setBusy(false);
    }
  }

  function replaceDocument(document: DocumentRecord) {
    setDocuments((prev) =>
      prev.map((d) => (d.id === document.id ? document : d)),
    );
    setDraft(document.fields);
  }

  return {
    documents,
    selected,
    selectedId,
    selectedJob,
    query,
    setQuery,
    statusFilter,
    setStatusFilter,
    typeFilter,
    setTypeFilter,
    dragging,
    setDragging,
    busy,
    setBusy,
    error,
    setError,
    notices,
    draft,
    setDraft,
    documentType,
    setDocumentType,
    clients,
    clientId,
    setClientId,
    pending,
    refresh,
    processFiles,
    selectDocument,
    replaceDocument,
    setSelectedId,
    setSelectedJob,
  };
}
