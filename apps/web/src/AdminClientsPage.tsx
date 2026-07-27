import { useEffect, useMemo, useState } from "react";
import type { AdminUserRecord, UserRecord } from "@docs-organizer/shared";
import { api, type ClientWithEmployees } from "./api";
import { LanguageSwitcher, useI18n } from "./i18n/I18nProvider";

export function AdminClientsPage(props: {
  currentUser: UserRecord;
  onBack: () => void;
}) {
  void props.currentUser;
  const { t } = useI18n();
  const [clients, setClients] = useState<ClientWithEmployees[]>([]);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [taxId, setTaxId] = useState("");
  const [createName, setCreateName] = useState("");
  const [createTaxId, setCreateTaxId] = useState("");
  const [employeeIds, setEmployeeIds] = useState<string[]>([]);
  const [primaryId, setPrimaryId] = useState<string>("");

  const selected = useMemo(
    () => clients.find((c) => c.id === selectedId) ?? null,
    [clients, selectedId],
  );

  const employees = useMemo(
    () => users.filter((u) => u.roles.includes("employee")),
    [users],
  );

  async function refresh() {
    const [clientsData, usersData] = await Promise.all([
      api.adminListClients(),
      api.adminListUsers(),
    ]);
    setClients(clientsData.clients);
    setUsers(usersData.users);
  }

  useEffect(() => {
    refresh().catch((err) =>
      setError(err instanceof Error ? err.message : t("loadClientsFailed")),
    );
  }, []);

  useEffect(() => {
    if (!selected) return;
    setName(selected.name);
    setTaxId(selected.taxId ?? "");
    setEmployeeIds(selected.employees.map((e) => e.userId));
    setPrimaryId(
      selected.employees.find((e) => e.isPrimary)?.userId ??
        selected.employees[0]?.userId ??
        "",
    );
  }, [selected]);

  function toggleEmployee(userId: string) {
    setEmployeeIds((prev) => {
      if (prev.includes(userId)) {
        const next = prev.filter((id) => id !== userId);
        if (primaryId === userId) setPrimaryId(next[0] ?? "");
        return next;
      }
      const next = [...prev, userId];
      if (!primaryId) setPrimaryId(userId);
      return next;
    });
  }

  async function createClient(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api.adminCreateClient({
        name: createName,
        taxId: createTaxId || null,
      });
      setCreateName("");
      setCreateTaxId("");
      await refresh();
      setSelectedId(created.client.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("createFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function saveClient(event: React.FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      await api.adminUpdateClient(selected.id, {
        name,
        taxId: taxId || null,
      });
      await api.adminSetClientEmployees(
        selected.id,
        employeeIds.map((userId) => ({
          userId,
          isPrimary: userId === primaryId,
        })),
      );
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
          <h1>{t("adminClientsTitle")}</h1>
          <p>{t("adminClientsSubtitle")}</p>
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
            <h2>{t("clients")}</h2>
            <span className="meta">
              {t("totalCount", { count: clients.length })}
            </span>
          </div>
          {clients.length === 0 ? (
            <p className="empty">{t("noClientsYet")}</p>
          ) : (
            <ul className="doc-list">
              {clients.map((client) => (
                <li
                  key={client.id}
                  className={`doc-item${selectedId === client.id ? " selected" : ""}`}
                  onClick={() => setSelectedId(client.id)}
                >
                  <div>
                    <strong>{client.name}</strong>
                    <div className="meta">
                      {client.taxId || t("noTaxId")} ·{" "}
                      {t("employeeCount", {
                        count: client.employees.length,
                      })}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel admin-panel">
          <div className="admin-section-head">
            <h2>{t("createClient")}</h2>
          </div>
          <form className="admin-form" onSubmit={(e) => void createClient(e)}>
            <label>
              {t("clientName")}
              <input
                required
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
              />
            </label>
            <label>
              {t("taxId")}
              <input
                value={createTaxId}
                onChange={(e) => setCreateTaxId(e.target.value)}
                placeholder={t("taxIdOptional")}
              />
            </label>
            <button className="btn" type="submit" disabled={busy}>
              {t("createClient")}
            </button>
          </form>
        </section>

        <section className="panel admin-panel">
          <div className="admin-section-head">
            <h2>{t("editClient")}</h2>
          </div>
          {!selected ? (
            <p className="empty">{t("selectClient")}</p>
          ) : (
            <form className="admin-form" onSubmit={(e) => void saveClient(e)}>
              <label>
                {t("clientName")}
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                {t("taxId")}
                <input
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                />
              </label>
              <fieldset className="role-fieldset">
                <legend>{t("assignedEmployees")}</legend>
                {employees.length === 0 ? (
                  <p className="meta">{t("noEmployeesYet")}</p>
                ) : (
                  employees.map((user) => (
                    <label key={user.id} className="check-row">
                      <input
                        type="checkbox"
                        checked={employeeIds.includes(user.id)}
                        onChange={() => toggleEmployee(user.id)}
                      />
                      {user.name || user.email}
                      {employeeIds.includes(user.id) ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ marginLeft: 8, padding: "2px 8px" }}
                          onClick={() => setPrimaryId(user.id)}
                        >
                          {primaryId === user.id
                            ? t("primaryEmployee")
                            : t("makePrimary")}
                        </button>
                      ) : null}
                    </label>
                  ))
                )}
              </fieldset>
              <button className="btn" type="submit" disabled={busy}>
                {t("saveClient")}
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
