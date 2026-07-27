import { useState } from "react";
import type {
  DocumentComment,
  DocumentNote,
  DocumentRecord,
  InvoiceFields,
  OcrJobRecord,
  UserRecord,
} from "@docs-organizer/shared";
import { isClientUser, isEmployee } from "@docs-organizer/shared";
import { api } from "../api";
import { statusLabelKey } from "../lib/roles";
import { useI18n } from "../i18n/I18nProvider";
import { CollaborationPanel } from "./CollaborationPanel";

const FIELD_DEFS = [
  ["vendor", "fieldVendor"],
  ["invoiceNumber", "fieldInvoiceNumber"],
  ["invoiceDate", "fieldInvoiceDate"],
  ["dueDate", "fieldDueDate"],
  ["currency", "fieldCurrency"],
  ["total", "fieldTotal"],
  ["tax", "fieldTax"],
  ["subtotal", "fieldSubtotal"],
  ["nif", "fieldNif"],
  ["category", "fieldCategory"],
  ["originalInvoiceNumber", "fieldOriginalInvoice"],
] as const;

export function DocumentDetail(props: {
  user: UserRecord;
  selected: DocumentRecord;
  draft: InvoiceFields;
  selectedJob: OcrJobRecord | null;
  busy: boolean;
  onDraftChange: (draft: InvoiceFields) => void;
  onDocumentUpdated: (document: DocumentRecord) => void;
  onJobUpdated: (job: OcrJobRecord | null) => void;
  onArchived: () => void;
  onError: (message: string) => void;
  onBusy: (busy: boolean) => void;
}) {
  const { t } = useI18n();
  const [rejectReason, setRejectReason] = useState("");
  const staff = isEmployee(props.user);
  const client = isClientUser(props.user);

  async function saveFields() {
    props.onBusy(true);
    try {
      const updated = await api.updateDocument(props.selected.id, props.draft);
      props.onDocumentUpdated(updated.document);
    } catch (err) {
      props.onError(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      props.onBusy(false);
    }
  }

  async function reprocess() {
    props.onBusy(true);
    try {
      const result = await api.startOcr(props.selected.id);
      props.onJobUpdated(result.job);
      props.onDocumentUpdated(result.document);
    } catch (err) {
      props.onError(err instanceof Error ? err.message : t("ocrFailed"));
    } finally {
      props.onBusy(false);
    }
  }

  async function reparse() {
    props.onBusy(true);
    try {
      const result = await api.reparseDocument(props.selected.id);
      props.onDocumentUpdated(result.document);
    } catch (err) {
      props.onError(err instanceof Error ? err.message : t("reparseFailed"));
    } finally {
      props.onBusy(false);
    }
  }

  async function claim() {
    props.onBusy(true);
    try {
      const result = await api.claimDocument(props.selected.id);
      props.onDocumentUpdated(result.document);
    } catch (err) {
      props.onError(err instanceof Error ? err.message : t("claimFailed"));
    } finally {
      props.onBusy(false);
    }
  }

  async function markProcessed() {
    props.onBusy(true);
    try {
      const result = await api.processDocument(props.selected.id);
      props.onDocumentUpdated(result.document);
    } catch (err) {
      props.onError(err instanceof Error ? err.message : t("processFailed"));
    } finally {
      props.onBusy(false);
    }
  }

  async function reject() {
    if (!rejectReason.trim()) {
      props.onError(t("rejectReasonRequired"));
      return;
    }
    props.onBusy(true);
    try {
      const result = await api.rejectDocument(
        props.selected.id,
        rejectReason.trim(),
      );
      props.onDocumentUpdated(result.document);
      setRejectReason("");
    } catch (err) {
      props.onError(err instanceof Error ? err.message : t("rejectFailed"));
    } finally {
      props.onBusy(false);
    }
  }

  async function archive() {
    props.onBusy(true);
    try {
      await api.archiveDocument(props.selected.id);
      props.onArchived();
    } catch (err) {
      props.onError(err instanceof Error ? err.message : t("archiveFailed"));
    } finally {
      props.onBusy(false);
    }
  }

  return (
    <div className="detail">
      <header>
        <div>
          <h2>
            {props.selected.fields.vendor ?? props.selected.originalName}
          </h2>
          <p className="path">
            {props.selected.organizedPath ?? props.selected.originalName}
          </p>
          <p className="meta">
            {t(
              props.selected.documentType === "credit_note"
                ? "typeCreditNote"
                : props.selected.documentType === "bank_statement"
                  ? "typeBankStatement"
                  : "typeInvoice",
            )}{" "}
            · {t("extraction")}: {props.selected.extractionStatus}
          </p>
        </div>
        <span className={`status ${props.selected.status}`}>
          {t(statusLabelKey(props.selected.status))}
        </span>
      </header>

      {props.selectedJob &&
      (props.selectedJob.status === "pending" ||
        props.selectedJob.status === "active") ? (
        <div>
          <div className="meta" style={{ marginBottom: 6 }}>
            {t("ocrProgress", { progress: props.selectedJob.progress })}
          </div>
          <div className="progress">
            <span style={{ width: `${props.selectedJob.progress}%` }} />
          </div>
        </div>
      ) : null}

      {props.selected.error ? (
        <div className="error-banner">{props.selected.error}</div>
      ) : null}
      {props.selected.rejectionReason ? (
        <div className="error-banner">
          {t("rejectionReason")}: {props.selected.rejectionReason}
        </div>
      ) : null}

      <div className="fields">
        {FIELD_DEFS.map(([key, labelKey]) => (
          <div className="field" key={key}>
            <label htmlFor={key}>{t(labelKey)}</label>
            <input
              id={key}
              value={
                props.draft[key] == null ? "" : String(props.draft[key])
              }
              onChange={(e) => {
                const value = e.target.value;
                if (key === "total" || key === "tax" || key === "subtotal") {
                  props.onDraftChange({
                    ...props.draft,
                    [key]: value === "" ? null : Number(value),
                  });
                  return;
                }
                props.onDraftChange({
                  ...props.draft,
                  [key]: value || null,
                });
              }}
            />
          </div>
        ))}
        <div className="field full">
          <label htmlFor="notes">{t("fieldNotes")}</label>
          <textarea
            id="notes"
            rows={3}
            value={props.draft.notes ?? ""}
            onChange={(e) =>
              props.onDraftChange({
                ...props.draft,
                notes: e.target.value || null,
              })
            }
          />
        </div>
      </div>

      {props.selected.rawText ? (
        <div>
          <div className="field">
            <label>{t("rawText")}</label>
          </div>
          <div className="raw-text">{props.selected.rawText}</div>
        </div>
      ) : null}

      <div className="top-actions">
        <button
          className="btn"
          type="button"
          disabled={props.busy}
          onClick={() => void saveFields()}
        >
          {t("saveFields")}
        </button>
        {staff ? (
          <>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={props.busy || props.selected.status !== "unprocessed"}
              onClick={() => void claim()}
            >
              {t("claim")}
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={props.busy}
              onClick={() => void markProcessed()}
            >
              {t("markProcessed")}
            </button>
          </>
        ) : null}
        <button
          className="btn btn-secondary"
          type="button"
          disabled={props.busy}
          onClick={() => void reprocess()}
        >
          {t("rerunOcr")}
        </button>
        <button
          className="btn btn-secondary"
          type="button"
          disabled={props.busy || !props.selected.rawText}
          onClick={() => void reparse()}
        >
          {t("reparse")}
        </button>
        <a
          className="btn btn-secondary"
          href={api.fileUrl(props.selected.id)}
          target="_blank"
          rel="noreferrer"
        >
          {t("openFile")}
        </a>
        <button
          className="btn btn-danger"
          type="button"
          disabled={props.busy}
          onClick={() => void archive()}
        >
          {t("archive")}
        </button>
      </div>

      {staff ? (
        <div className="toolbar" style={{ marginTop: 12 }}>
          <input
            placeholder={t("rejectReasonPlaceholder")}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
          <button
            className="btn btn-danger"
            type="button"
            disabled={props.busy}
            onClick={() => void reject()}
          >
            {t("reject")}
          </button>
        </div>
      ) : null}

      <CollaborationPanel
        documentId={props.selected.id}
        canComment={staff || client}
        canNote={client}
        onStatusMaybeChanged={() => {
          void api
            .getDocument(props.selected.id)
            .then((detail) => props.onDocumentUpdated(detail.document))
            .catch(() => undefined);
        }}
        onError={props.onError}
      />
    </div>
  );
}

// Keep types referenced for CollaborationPanel consumers
export type { DocumentComment, DocumentNote };
