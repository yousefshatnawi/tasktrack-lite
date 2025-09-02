// frontend/src/App.jsx
import React, { useEffect, useMemo, useState } from "react";
import "./app.css";

const API = "http://localhost:4000";

/** Simple fetch hook with abort + re-fetch on deps change */
function useFetch(url, deps = []) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    fetch(url, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(await r.text());
        return r.json();
      })
      .then((j) => setData(j))
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message || "Fetch failed");
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, loading, error };
}

export default function App() {
  // Filters & pagination
  const [status, setStatus] = useState("");
  const [assignee, setAssignee] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sort, setSort] = useState("priority"); // "priority" | "due"

  // Local refresh toggles
  const [refreshTasksKey, setRefreshTasksKey] = useState(0);
  const [refreshReportKey, setRefreshReportKey] = useState(0);

  // Users
  const {
    data: users = [],
    loading: usersLoading,
    error: usersError,
  } = useFetch(`${API}/users`, []);

  // Tasks
  const {
    data: tasksResp,
    loading: loadingTasks,
    error: tasksError,
  } = useFetch(
    `${API}/tasks?status=${status}&assignee=${assignee}&q=${encodeURIComponent(
      q
    )}&page=${page}&page_size=${pageSize}`,
    [status, assignee, q, page, pageSize, refreshTasksKey]
  );

  const tasks = tasksResp?.items ?? [];
  const total = tasksResp?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  // Sorting (client-side override)
  const sortedTasks = useMemo(() => {
    const list = [...tasks];
    if (sort === "priority") {
      const rank = { high: 1, med: 2, low: 3 };
      list.sort(
        (a, b) =>
          rank[a.priority] - rank[b.priority] ||
          a.due_date.localeCompare(b.due_date)
      );
    } else {
      list.sort((a, b) => a.due_date.localeCompare(b.due_date));
    }
    return list;
  }, [tasks, sort]);

  // Forms
  const [createForm, setCreateForm] = useState({
    title: "",
    description: "",
    assignee_id: "",
    priority: "med",
    status: "todo",
    due_date: "",
  });

  const [timeFormTaskId, setTimeFormTaskId] = useState(null);
  const [timeForm, setTimeForm] = useState({
    user_id: "",
    start_ts: "",
    end_ts: "",
  });

  // Reports
  const [reportDate, setReportDate] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const {
    data: report,
    loading: reportLoading,
    error: reportError,
  } = useFetch(
    `${API}/reports/daily?date=${reportDate}`,
    [reportDate, refreshReportKey]
  );

  async function createTask(e) {
    e.preventDefault();
    try {
      const body = {
        ...createForm,
        assignee_id: Number(createForm.assignee_id),
      };
      const r = await fetch(`${API}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error(await r.text());
      setCreateForm({
        title: "",
        description: "",
        assignee_id: "",
        priority: "med",
        status: "todo",
        due_date: "",
      });
      setPage(1);
      setRefreshTasksKey((k) => k + 1);
    } catch (e) {
      alert("Failed to create task: " + (e?.message || "unknown error"));
    }
  }

  async function updateStatus(id, newStatus) {
    try {
      const r = await fetch(`${API}/tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!r.ok) throw new Error(await r.text());
      setRefreshTasksKey((k) => k + 1);
    } catch (e) {
      alert("Failed to update: " + (e?.message || "unknown error"));
    }
  }

  async function submitTime(e) {
    e.preventDefault();
    try {
      const body = {
        ...timeForm,
        task_id: timeFormTaskId,
        user_id: Number(timeForm.user_id),
      };
      const r = await fetch(`${API}/time-entries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error(await r.text());
      setTimeFormTaskId(null);
      setTimeForm({ user_id: "", start_ts: "", end_ts: "" });
      setRefreshReportKey((k) => k + 1);
    } catch (e) {
      alert("Failed to log time: " + (e?.message || "unknown error"));
    }
  }

  // Helpers
  const todayStr = new Date().toISOString().slice(0, 10);
  const overdueCount =
    report?.overdue_tasks?.filter?.((t) => t)?.length ?? 0;

  return (
    <div className="app-shell">
      {/* Topbar */}
      <header className="topbar">
        <div className="topbar__brand">
          <span className="logo-dot" />
          <span className="brand-name">TaskTrack Lite</span>
          <span className="env-badge">Local</span>
        </div>
        <div className="topbar__meta">
          <span className="muted">Overdue:</span>
          <span className={`pill pill--warn`}>{overdueCount}</span>
        </div>
      </header>

      <main className="app-container">
        {/* Toolbar / Filters */}
        <section className="card toolbar">
          <div className="field">
            <label>Search</label>
            <input
              className="input"
              placeholder="Title or description…"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className="field">
            <label>Status</label>
            <select
              className="select"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              <option value="todo">todo</option>
              <option value="doing">doing</option>
              <option value="done">done</option>
            </select>
          </div>

          <div className="field">
            <label>Assignee</label>
            <select
              className="select"
              value={assignee}
              onChange={(e) => {
                setAssignee(e.target.value);
                setPage(1);
              }}
              disabled={usersLoading || !!usersError}
            >
              <option value="">All</option>
              {users?.map?.((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Sort</label>
            <select
              className="select"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="priority">Priority</option>
              <option value="due">Due date</option>
            </select>
          </div>

          <div className="field">
            <label>Page size</label>
            <select
              className="select"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
            >
              {[10, 20, 50].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          <div className="toolbar__actions">
            <a
              className="btn ghost"
              href="http://localhost:4000"
              target="_blank"
              rel="noreferrer"
            >
              API
            </a>
            <button
              className="btn"
              onClick={() => setRefreshTasksKey((k) => k + 1)}
              title="Refresh tasks"
            >
              Refresh
            </button>
          </div>
        </section>

        {/* Tasks */}
        <section className="card">
          <div className="card__header">
            <h2 className="card__title">Tasks</h2>
            {loadingTasks && <span className="spinner" />}
            {tasksError && (
              <span className="error">Failed to load tasks</span>
            )}
          </div>

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Assignee</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Due</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedTasks.map((t) => {
                  const isOverdue =
                    t.status !== "done" && t.due_date < todayStr;
                  return (
                    <tr
                      key={t.id}
                      className={isOverdue ? "row--overdue" : undefined}
                    >
                      <td>
                        <div className="title">{t.title}</div>
                        {t.description ? (
                          <div className="desc">{t.description}</div>
                        ) : null}
                      </td>
                      <td>{t.assignee || "-"}</td>
                      <td>
                        <span className={`pill pill--${t.priority}`}>
                          {t.priority}
                        </span>
                      </td>
                      <td>
                        <div className="status-cell">
                          <span
                            className={`status-dot status-${t.status}`}
                            aria-hidden
                          />
                          <select
                            defaultValue={t.status}
                            onChange={(e) =>
                              updateStatus(t.id, e.target.value)
                            }
                            className="select select--compact"
                          >
                            <option value="todo">todo</option>
                            <option value="doing">doing</option>
                            <option value="done">done</option>
                          </select>
                        </div>
                      </td>
                      <td>{t.due_date}</td>
                      <td>
                        <button
                          className="btn"
                          onClick={() => {
                            setTimeFormTaskId(t.id);
                            setTimeForm({
                              user_id: "",
                              start_ts: "",
                              end_ts: "",
                            });
                          }}
                        >
                          Log Time
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!loadingTasks && sortedTasks.length === 0 && (
                  <tr>
                    <td colSpan={6} className="muted">
                      No tasks found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="pager">
            <button
              className="btn"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
            >
              Prev
            </button>
            <span className="pager__info">
              Page {page} / {pages} &nbsp;|&nbsp; Total: {total}
            </span>
            <button
              className="btn"
              onClick={() => setPage((p) => Math.min(pages, p + 1))}
              disabled={page >= pages}
            >
              Next
            </button>
          </div>
        </section>

        {/* Create Task */}
        <section className="card">
          <div className="card__header">
            <h2 className="card__title">Create Task</h2>
          </div>
          <form onSubmit={createTask} className="grid-6">
            <input
              required
              placeholder="Title"
              value={createForm.title}
              onChange={(e) =>
                setCreateForm({ ...createForm, title: e.target.value })
              }
              className="input"
            />
            <input
              placeholder="Description"
              value={createForm.description}
              onChange={(e) =>
                setCreateForm({ ...createForm, description: e.target.value })
              }
              className="input"
            />
            <select
              required
              value={createForm.assignee_id}
              onChange={(e) =>
                setCreateForm({ ...createForm, assignee_id: e.target.value })
              }
              disabled={usersLoading || !!usersError}
              className="select"
            >
              <option value="">Assignee</option>
              {users?.map?.((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <select
              value={createForm.priority}
              onChange={(e) =>
                setCreateForm({ ...createForm, priority: e.target.value })
              }
              className="select"
            >
              <option value="low">low</option>
              <option value="med">med</option>
              <option value="high">high</option>
            </select>
            <select
              value={createForm.status}
              onChange={(e) =>
                setCreateForm({ ...createForm, status: e.target.value })
              }
              className="select"
            >
              <option value="todo">todo</option>
              <option value="doing">doing</option>
              <option value="done">done</option>
            </select>
            <input
              required
              type="date"
              value={createForm.due_date}
              onChange={(e) =>
                setCreateForm({ ...createForm, due_date: e.target.value })
              }
              className="input"
            />

            <div className="grid-span-6">
              <button type="submit" className="btn primary">
                Create
              </button>
            </div>
          </form>
        </section>

        {/* Time Entry */}
        {timeFormTaskId && (
          <section className="card">
            <div className="card__header">
              <h2 className="card__title">
                Log Time &nbsp;
                <span className="muted">for Task #{timeFormTaskId}</span>
              </h2>
            </div>
            <form className="inline-form" onSubmit={submitTime}>
              <select
                required
                value={timeForm.user_id}
                onChange={(e) =>
                  setTimeForm({ ...timeForm, user_id: e.target.value })
                }
                className="select"
              >
                <option value="">User</option>
                {users?.map?.((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              <input
                required
                type="datetime-local"
                value={timeForm.start_ts}
                onChange={(e) =>
                  setTimeForm({ ...timeForm, start_ts: e.target.value })
                }
                className="input"
              />
              <input
                required
                type="datetime-local"
                value={timeForm.end_ts}
                onChange={(e) =>
                  setTimeForm({ ...timeForm, end_ts: e.target.value })
                }
                className="input"
              />
              <div className="btn-group">
                <button type="submit" className="btn primary">
                  Save
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setTimeFormTaskId(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Daily Report */}
        <section className="card">
          <div className="card__header">
            <h2 className="card__title">Daily Report</h2>
            <div className="report-controls">
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="input"
              />
              <button
                className="btn"
                onClick={() => setRefreshReportKey((k) => k + 1)}
                title="Refresh report"
              >
                Refresh
              </button>
            </div>
          </div>

          {reportLoading && <p className="muted">Loading…</p>}
          {reportError && <p className="error">Failed to load report</p>}

          <div className="report-grid">
            <div className="report-block">
              <h3>Totals by User</h3>
              <table className="table compact">
                <tbody>
                  {(report?.totals_by_user ?? []).map((r) => (
                    <tr key={r.user}>
                      <td className="mono">{r.user}</td>
                      <td>{r.minutes} min</td>
                    </tr>
                  ))}
                  {(!report?.totals_by_user ||
                    report.totals_by_user.length === 0) && (
                    <tr>
                      <td className="muted" colSpan={2}>
                        No time entries.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="report-block">
              <h3>Overdue Tasks</h3>
              <div className="table-wrap">
                <table className="table compact">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Title</th>
                      <th>Assignee</th>
                      <th>Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(report?.overdue_tasks ?? []).map((t) => (
                      <tr key={t.id}>
                        <td>{t.id}</td>
                        <td>{t.title}</td>
                        <td>{t.assignee}</td>
                        <td>{t.due_date}</td>
                      </tr>
                    ))}
                    {(!report?.overdue_tasks ||
                      report.overdue_tasks.length === 0) && (
                      <tr>
                        <td className="muted" colSpan={4}>
                          No overdue tasks 🎉
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
