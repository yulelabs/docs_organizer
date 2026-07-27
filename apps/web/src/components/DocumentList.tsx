import type { DocumentRecord } from "@docs-organizer/shared";
import { formatMoney } from "../lib/format";
import { statusLabelKey } from "../lib/roles";
import { useI18n } from "../i18n/I18nProvider";

export function DocumentList(props: {
  documents: DocumentRecord[];
  selectedId: string | null;
  pending: boolean;
  query: string;
  statusFilter: string;
  typeFilter: string;
  onQueryChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  onTypeChange: (value: string) => void;
  onSelect: (id: string) => void;
}) {
  const { t, language } = useI18n();

  return (
    <>
      <div className="toolbar">
        <input
          placeholder={t("searchPlaceholder")}
          value={props.query}
          onChange={(e) => props.onQueryChange(e.target.value)}
          aria-label={t("searchAria")}
        />
        <select
          value={props.statusFilter}
          onChange={(e) => props.onStatusChange(e.target.value)}
          aria-label={t("filterStatusAria")}
          style={{ maxWidth: 180 }}
        >
          <option value="">{t("allStatuses")}</option>
          <option value="unprocessed">{t("statusUnprocessed")}</option>
          <option value="in_progress">{t("statusInProgress")}</option>
          <option value="needs_info">{t("statusNeedsInfo")}</option>
          <option value="processed">{t("statusProcessed")}</option>
          <option value="rejected">{t("statusRejected")}</option>
        </select>
        <select
          value={props.typeFilter}
          onChange={(e) => props.onTypeChange(e.target.value)}
          aria-label={t("filterTypeAria")}
          style={{ maxWidth: 160 }}
        >
          <option value="">{t("allTypes")}</option>
          <option value="invoice">{t("typeInvoice")}</option>
          <option value="credit_note">{t("typeCreditNote")}</option>
          <option value="bank_statement">{t("typeBankStatement")}</option>
        </select>
      </div>

      {props.documents.length === 0 ? (
        <div className="empty">
          {props.pending ? t("loadingDocs") : t("noDocuments")}
        </div>
      ) : (
        <ul className="doc-list">
          {props.documents.map((doc) => (
            <li
              key={doc.id}
              className={`doc-item ${props.selectedId === doc.id ? "selected" : ""}`}
              onClick={() => props.onSelect(doc.id)}
            >
              <div>
                <strong>{doc.organizedName ?? doc.originalName}</strong>
                <div className="meta">
                  {doc.fields.vendor ?? t("unknownVendor")} ·{" "}
                  {doc.fields.invoiceDate ?? t("noDate")} ·{" "}
                  {formatMoney(doc.fields, language)}
                </div>
              </div>
              <span className={`status ${doc.status}`}>
                {t(statusLabelKey(doc.status))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
