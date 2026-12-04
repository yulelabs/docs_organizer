import type { ClientRecord, DocumentType } from "@docs-organizer/shared";
import { useI18n } from "../i18n/I18nProvider";

type Notice = { id: string; name: string; state: string };

export function UploadDropzone(props: {
  dragging: boolean;
  documentType: DocumentType;
  notices: Notice[];
  clients: ClientRecord[];
  clientId: string;
  showClientPicker: boolean;
  onClientId: (value: string) => void;
  onDragging: (value: boolean) => void;
  onDocumentType: (value: DocumentType) => void;
  onFiles: (files: FileList | File[]) => void;
}) {
  const { t } = useI18n();

  return (
    <>
      <div className="toolbar" style={{ marginBottom: 12 }}>
        <label className="meta" htmlFor="doc-type">
          {t("documentType")}
        </label>
        <select
          id="doc-type"
          value={props.documentType}
          onChange={(e) =>
            props.onDocumentType(e.target.value as DocumentType)
          }
          style={{ maxWidth: 200 }}
        >
          <option value="invoice">{t("typeInvoice")}</option>
          <option value="credit_note">{t("typeCreditNote")}</option>
          <option value="bank_statement">{t("typeBankStatement")}</option>
        </select>
        {props.showClientPicker ? (
          <>
            <label className="meta" htmlFor="upload-client">
              {t("uploadClient")}
            </label>
            <select
              id="upload-client"
              value={props.clientId}
              onChange={(e) => props.onClientId(e.target.value)}
              style={{ maxWidth: 220 }}
            >
              <option value="">{t("chooseClient")}</option>
              {props.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </>
        ) : null}
      </div>
      <div
        className={`dropzone ${props.dragging ? "active" : ""}`}
        onDragEnter={(e) => {
          e.preventDefault();
          props.onDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          props.onDragging(true);
        }}
        onDragLeave={() => props.onDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          props.onDragging(false);
          props.onFiles(e.dataTransfer.files);
        }}
      >
        <div>
          <h2>{props.dragging ? t("dropTitleActive") : t("dropTitle")}</h2>
          <p className="hint">{t("dropHint")}</p>
        </div>
        <input
          className="file-input"
          type="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg,.webp,.tif,.tiff,.csv,.xlsx,application/pdf,image/*,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => {
            if (e.target.files) props.onFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {props.notices.length > 0 ? (
        <div className="toast-row">
          {props.notices.map((n) => (
            <span className="chip" key={n.id}>
              {n.name}: {n.state}
            </span>
          ))}
        </div>
      ) : null}
    </>
  );
}
