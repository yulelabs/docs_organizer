import { useEffect, useState } from "react";
import type { DocumentComment, DocumentNote } from "@docs-organizer/shared";
import { api } from "../api";
import { useI18n } from "../i18n/I18nProvider";

export function CollaborationPanel(props: {
  documentId: string;
  canComment: boolean;
  canNote: boolean;
  onStatusMaybeChanged: () => void;
  onError: (message: string) => void;
}) {
  const { t } = useI18n();
  const [comments, setComments] = useState<DocumentComment[]>([]);
  const [notes, setNotes] = useState<DocumentNote[]>([]);
  const [commentBody, setCommentBody] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const [c, n] = await Promise.all([
      api.listComments(props.documentId),
      api.listNotes(props.documentId),
    ]);
    setComments(c.comments);
    setNotes(n.notes);
  }

  useEffect(() => {
    refresh().catch((err) =>
      props.onError(err instanceof Error ? err.message : t("failedLoad")),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.documentId]);

  async function submitComment() {
    if (!commentBody.trim()) return;
    setBusy(true);
    try {
      await api.addComment(props.documentId, commentBody.trim());
      setCommentBody("");
      await refresh();
      props.onStatusMaybeChanged();
    } catch (err) {
      props.onError(err instanceof Error ? err.message : t("commentFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function submitNote() {
    if (!noteBody.trim()) return;
    setBusy(true);
    try {
      await api.addNote(props.documentId, noteBody.trim());
      setNoteBody("");
      await refresh();
    } catch (err) {
      props.onError(err instanceof Error ? err.message : t("noteFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-form" style={{ marginTop: 24 }}>
      <h3>{t("comments")}</h3>
      <ul className="doc-list">
        {comments.length === 0 ? (
          <li className="meta">{t("noComments")}</li>
        ) : (
          comments.map((c) => (
            <li key={c.id} className="doc-item">
              <div>
                <div className="meta">{new Date(c.createdAt).toLocaleString()}</div>
                <strong>{c.body}</strong>
              </div>
            </li>
          ))
        )}
      </ul>
      {props.canComment ? (
        <div className="toolbar">
          <input
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            placeholder={t("commentPlaceholder")}
          />
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={() => void submitComment()}
          >
            {t("addComment")}
          </button>
        </div>
      ) : null}

      <h3 style={{ marginTop: 16 }}>{t("clientNotes")}</h3>
      <ul className="doc-list">
        {notes.length === 0 ? (
          <li className="meta">{t("noNotes")}</li>
        ) : (
          notes.map((n) => (
            <li key={n.id} className="doc-item">
              <div>
                <div className="meta">{new Date(n.createdAt).toLocaleString()}</div>
                <strong>{n.body}</strong>
              </div>
            </li>
          ))
        )}
      </ul>
      {props.canNote ? (
        <div className="toolbar">
          <input
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            placeholder={t("notePlaceholder")}
          />
          <button
            className="btn btn-secondary"
            type="button"
            disabled={busy}
            onClick={() => void submitNote()}
          >
            {t("addNote")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
