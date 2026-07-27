import { useEffect, useMemo, useState } from "react";
import {
  type AdminUserRecord,
  type RoleSlug,
  type UserRecord,
} from "@docs-organizer/shared";
import { api, type ClientWithEmployees } from "./api";
import { ALL_ROLES, roleLabelKey } from "./lib/roles";
import { LanguageSwitcher, useI18n } from "./i18n/I18nProvider";

export function AdminUsersPage(props: {
  currentUser: UserRecord;
  onBack: () => void;
}) {
  const { t } = useI18n();
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [clients, setClients] = useState<ClientWithEmployees[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createEmail, setCreateEmail] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [createName, setCreateName] = useState("");
  const [createRoles, setCreateRoles] = useState<RoleSlug[]>(["client_user"]);
  const [createClientId, setCreateClientId] = useState("");

  const selected = useMemo(
    () => users.find((u) => u.id === selectedId) ?? null,
    [users, selectedId],
  );

  const [editEmail, setEditEmail] = useState("");
  const [editName, setEditName] = useState("");
  const [editRoles, setEditRoles] = useState<RoleSlug[]>(["client_user"]);
  const [editClientId, setEditClientId] = useState("");
  const [resetPassword, setResetPassword] = useState("");

  async function refresh() {
    const [usersData, clientsData] = await Promise.all([
      api.adminListUsers(),
      api.adminListClients(),
    ]);
    setUsers(usersData.users);
    setClients(clientsData.clients);
  }

  useEffect(() => {
    refresh().catch((err) =>
      setError(err instanceof Error ? err.message : t("loadUsersFailed")),
    );
  }, []);

  useEffect(() => {
    if (!selected) return;
    setEditEmail(selected.email);
    setEditName(selected.name ?? "");
    setEditRoles(selected.roles.length ? [...selected.roles] : ["client_user"]);
    setEditClientId(selected.clientId ?? "");
    setResetPassword("");
  }, [selected]);

  function toggleRole(list: RoleSlug[], role: RoleSlug): RoleSlug[] {
    if (list.includes(role)) {
      const next = list.filter((r) => r !== role);
      return next.length ? next : ["client_user"];
    }
    return [...list, role];
  }

  async function createUser(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api.adminCreateUser({
        email: createEmail,
        password: createPassword,
        name: createName || undefined,
        roles: createRoles,
        clientId:
          createRoles.includes("client_user") && createClientId
            ? createClientId
            : undefined,
      });
      setCreateEmail("");
      setCreatePassword("");
      setCreateName("");
      setCreateRoles(["client_user"]);
      setCreateClientId("");
      await refresh();
      setSelectedId(created.user.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("createFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function saveDetails(event: React.FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      await api.adminUpdateUser(selected.id, {
        email: editEmail,
        name: editName || null,
        clientId: editRoles.includes("client_user")
          ? editClientId || null
          : null,
      });
      await api.adminSetRoles(selected.id, editRoles);
      if (resetPassword.trim()) {
        await api.adminResetPassword(selected.id, resetPassword.trim());
        setResetPassword("");
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("updateFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <h1>{t("adminUsersTitle")}</h1>
          <p>{t("adminUsersSubtitle")}</p>
        </div>
        <div className="top-actions">
          <LanguageSwitcher className="lang-switcher-compact" />
          <button className="btn btn-secondary" type="button" onClick={props.onBack}>
            {t("backToWorkspace")}
          </button>
        </div>
      </header>

      {error ? <div className="error-banner">{error}</div> : null}

      <div className="admin-layout">
        <section className="panel admin-panel">
          <div className="admin-section-head">
            <h2>{t("users")}</h2>
            <span className="meta">{t("totalCount", { count: users.length })}</span>
          </div>
          <ul className="doc-list">
            {users.map((user) => (
              <li
                key={user.id}
                className={`doc-item${selectedId === user.id ? " selected" : ""}`}
                onClick={() => setSelectedId(user.id)}
              >
                <div>
                  <strong>{user.name || user.email}</strong>
                  <div className="meta">{user.email}</div>
                </div>
                <div className="role-chips">
                  {user.roles.map((role) => (
                    <span key={role} className="chip">
                      {t(roleLabelKey(role))}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel admin-panel">
          <div className="admin-section-head">
            <h2>{t("createUser")}</h2>
          </div>
          <form className="admin-form" onSubmit={(e) => void createUser(e)}>
            <label>
              {t("name")}
              <input
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder={t("nameOptional")}
              />
            </label>
            <label>
              {t("email")}
              <input
                type="email"
                required
                value={createEmail}
                onChange={(e) => setCreateEmail(e.target.value)}
              />
            </label>
            <label>
              {t("password")}
              <input
                type="password"
                required
                minLength={8}
                value={createPassword}
                onChange={(e) => setCreatePassword(e.target.value)}
              />
            </label>
            <fieldset className="role-fieldset">
              <legend>{t("roles")}</legend>
              {ALL_ROLES.map((role) => (
                <label key={role} className="check-row">
                  <input
                    type="checkbox"
                    checked={createRoles.includes(role)}
                    onChange={() =>
                      setCreateRoles((prev) => toggleRole(prev, role))
                    }
                  />
                  {t(roleLabelKey(role))}
                </label>
              ))}
            </fieldset>
            {createRoles.includes("client_user") ? (
              <label>
                {t("linkedClient")}
                <select
                  value={createClientId}
                  onChange={(e) => setCreateClientId(e.target.value)}
                >
                  <option value="">{t("noClient")}</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button className="btn" type="submit" disabled={busy}>
              {t("createUser")}
            </button>
          </form>
        </section>

        <section className="panel admin-panel">
          <div className="admin-section-head">
            <h2>{t("editUser")}</h2>
          </div>
          {!selected ? (
            <p className="empty">{t("selectUser")}</p>
          ) : (
            <form className="admin-form" onSubmit={(e) => void saveDetails(e)}>
              <label>
                {t("name")}
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </label>
              <label>
                {t("email")}
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                />
              </label>
              <fieldset className="role-fieldset">
                <legend>{t("roles")}</legend>
                {ALL_ROLES.map((role) => (
                  <label key={role} className="check-row">
                    <input
                      type="checkbox"
                      checked={editRoles.includes(role)}
                      disabled={
                        role === "office_admin" &&
                        selected.id === props.currentUser.id &&
                        selected.roles.includes("office_admin")
                      }
                      onChange={() =>
                        setEditRoles((prev) => toggleRole(prev, role))
                      }
                    />
                    {t(roleLabelKey(role))}
                  </label>
                ))}
              </fieldset>
              {editRoles.includes("client_user") ? (
                <label>
                  {t("linkedClient")}
                  <select
                    value={editClientId}
                    onChange={(e) => setEditClientId(e.target.value)}
                  >
                    <option value="">{t("noClient")}</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label>
                {t("resetPassword")}
                <input
                  type="password"
                  minLength={8}
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder={t("resetPasswordHint")}
                  autoComplete="new-password"
                />
              </label>
              <button className="btn" type="submit" disabled={busy}>
                {t("saveChanges")}
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
