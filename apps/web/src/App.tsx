import {
  isEmployee,
  isOfficeAdmin,
  type UserRecord,
} from "@docs-organizer/shared";
import { api } from "./api";
import { DocumentDetail } from "./components/DocumentDetail";
import { DocumentList } from "./components/DocumentList";
import { UploadDropzone } from "./components/UploadDropzone";
import { useDocumentsWorkspace } from "./hooks/useDocumentsWorkspace";
import { LanguageSwitcher, useI18n } from "./i18n/I18nProvider";

export function App(props: {
  user: UserRecord;
  onLogout: () => void;
  onOpenUsers?: () => void;
  onOpenClients?: () => void;
}) {
  const { t } = useI18n();
  const ws = useDocumentsWorkspace();

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <h1>{t("brandName")}</h1>
          <p>{t("appTagline")}</p>
        </div>
        <div className="top-actions">
          <LanguageSwitcher className="lang-switcher-compact" />
          <span className="user-chip" title={props.user.email}>
            {props.user.name || props.user.email}
          </span>
          {isOfficeAdmin(props.user) ? (
            <>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={props.onOpenUsers}
              >
                {t("manageUsers")}
              </button>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={props.onOpenClients}
              >
                {t("manageClients")}
              </button>
            </>
          ) : null}
          <button
            className="btn btn-secondary"
            type="button"
            disabled={ws.busy}
            onClick={() =>
              void api.downloadCsv().catch((err) =>
                ws.setError(
                  err instanceof Error ? err.message : t("exportFailed"),
                ),
              )
            }
          >
            {t("exportCsv")}
          </button>
          <button
            className="btn"
            type="button"
            disabled={ws.busy}
            onClick={() => ws.refresh().catch(() => undefined)}
          >
            {t("refresh")}
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            onClick={props.onLogout}
          >
            {t("signOut")}
          </button>
        </div>
      </header>

      {ws.error ? <div className="error-banner">{ws.error}</div> : null}

      <div className="layout">
        <section className="panel">
          <UploadDropzone
            dragging={ws.dragging}
            documentType={ws.documentType}
            notices={ws.notices}
            clients={ws.clients}
            clientId={ws.clientId}
            showClientPicker={isEmployee(props.user)}
            onClientId={ws.setClientId}
            onDragging={ws.setDragging}
            onDocumentType={ws.setDocumentType}
            onFiles={(files) => void ws.processFiles(files)}
          />
          <DocumentList
            documents={ws.documents}
            selectedId={ws.selectedId}
            pending={ws.pending}
            query={ws.query}
            statusFilter={ws.statusFilter}
            typeFilter={ws.typeFilter}
            onQueryChange={ws.setQuery}
            onStatusChange={ws.setStatusFilter}
            onTypeChange={ws.setTypeFilter}
            onSelect={(id) => void ws.selectDocument(id)}
          />
        </section>

        <section className="panel">
          {!ws.selected || !ws.draft ? (
            <div className="empty">{t("selectDocument")}</div>
          ) : (
            <DocumentDetail
              user={props.user}
              selected={ws.selected}
              draft={ws.draft}
              selectedJob={ws.selectedJob}
              busy={ws.busy}
              onDraftChange={ws.setDraft}
              onDocumentUpdated={ws.replaceDocument}
              onJobUpdated={ws.setSelectedJob}
              onArchived={() => {
                ws.setSelectedId(null);
                ws.setSelectedJob(null);
                ws.setDraft(null);
                void ws.refresh(null);
              }}
              onError={ws.setError}
              onBusy={ws.setBusy}
            />
          )}
        </section>
      </div>
    </div>
  );
}
