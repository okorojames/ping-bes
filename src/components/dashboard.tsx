"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type MonitoredUrl = {
  id: string;
  name: string | null;
  url: string;
  isActive: boolean;
  lastCheckedAt: string | null;
  lastHttpStatus: number | null;
  lastResponseTimeMs: number | null;
  lastSuccess: boolean | null;
  createdAt: string;
};

type PingLog = {
  id: string;
  source: "SCHEDULED" | "MANUAL";
  attemptNumber: number;
  success: boolean;
  httpStatus: number | null;
  responseTimeMs: number | null;
  errorMessage: string | null;
  createdAt: string;
};

async function requestJSON<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401) {
      window.location.assign("/login");
    }

    const message =
      typeof payload === "object" &&
      payload !== null &&
      "error" in payload &&
      typeof payload.error === "string"
        ? payload.error
        : "Something went wrong";

    throw new Error(message);
  }

  return payload as T;
}

function formatDate(value: string | null): string {
  if (!value) return "Never";

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function StatusLabel({ success }: { success: boolean | null }) {
  if (success === null) {
    return <span className="status unknown">Not checked</span>;
  }

  return (
    <span className={`status ${success ? "up" : "down"}`}>
      {success ? "Operational" : "Down"}
    </span>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <p className="text-sm text-slate-400">{label}</p>
      <p className="mt-3 text-3xl font-bold">{value}</p>
    </div>
  );
}

export default function Dashboard() {
  const [urls, setUrls] = useState<MonitoredUrl[]>([]);
  const [history, setHistory] = useState<PingLog[]>([]);
  const [historyUrlId, setHistoryUrlId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadUrls = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);

    try {
      const result = await requestJSON<{ urls: MonitoredUrl[] }>("/api/urls");
      setUrls(result.urls);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load URLs");
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void loadUrls(true);
    }, 0);

    const interval = window.setInterval(() => {
      // Skip polling while the tab is in the background.
      if (document.visibilityState === "visible") {
        void loadUrls(false);
      }
    }, 60_000);

    // Refresh as soon as the tab becomes visible again.
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void loadUrls(false);
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearTimeout(timeout);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [loadUrls]);

  const handleAddUrl = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAdding(true);
    setError("");

    try {
      await requestJSON("/api/urls", {
        method: "POST",
        body: JSON.stringify({ name, url }),
      });

      setName("");
      setUrl("");
      await loadUrls();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add URL");
    } finally {
      setAdding(false);
    }
  };

  const handleToggle = async (item: MonitoredUrl) => {
    setBusyId(item.id);
    setError("");

    try {
      await requestJSON(`/api/urls/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      await loadUrls();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update URL");
    } finally {
      setBusyId(null);
    }
  };

  const handlePing = async (item: MonitoredUrl) => {
    setBusyId(item.id);
    setError("");

    try {
      await requestJSON(`/api/urls/${item.id}/ping`, { method: "POST" });
      await loadUrls();
      if (historyUrlId === item.id) await loadHistory(item.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to ping URL");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this URL and its ping history?")) return;

    setBusyId(id);
    setError("");

    try {
      await requestJSON(`/api/urls/${id}`, { method: "DELETE" });

      if (historyUrlId === id) {
        setHistoryUrlId(null);
        setHistory([]);
      }

      await loadUrls();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete URL");
    } finally {
      setBusyId(null);
    }
  };

  const loadHistory = async (id: string) => {
    const result = await requestJSON<{ history: PingLog[] }>(
      `/api/urls/${id}/history`,
    );
    setHistory(result.history);
  };

  const handleHistory = async (id: string) => {
    setError("");

    if (historyUrlId === id) {
      setHistoryUrlId(null);
      setHistory([]);
      return;
    }

    setHistoryUrlId(id);

    try {
      await loadHistory(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load history");
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.assign("/login");
  };

  const activeCount = urls.filter((item) => item.isActive).length;
  const operationalCount = urls.filter(
    (item) => item.isActive && item.lastSuccess === true,
  ).length;
  const downCount = urls.filter(
    (item) => item.isActive && item.lastSuccess === false,
  ).length;

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-6xl px-5 py-10">
        <header className="mb-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">
              KeepAlive Monitor
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              Monitor your applications and keep your endpoints reachable.
            </p>
          </div>

          <button
            onClick={handleLogout}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
          >
            Logout
          </button>
        </header>

        <section className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SummaryCard label="Total URLs" value={urls.length} />
          <SummaryCard label="Active monitors" value={activeCount} />
          <SummaryCard label="Operational" value={operationalCount} />
          <SummaryCard label="Down" value={downCount} />
        </section>

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        <section className="mb-8 rounded-xl border border-slate-800 bg-slate-900 p-6">
          <div className="mb-5">
            <h2 className="text-lg font-semibold">Add monitored URL</h2>
            <p className="mt-1 text-sm text-slate-400">
              Register a public HTTP or HTTPS endpoint. New URLs become eligible
              on the next cron execution.
            </p>
          </div>

          <form
            onSubmit={handleAddUrl}
            className="grid gap-4 md:grid-cols-[1fr_2fr_auto]"
          >
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Service name (optional)"
              maxLength={80}
              className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm outline-none focus:border-emerald-500"
            />

            <input
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://your-app.onrender.com"
              required
              maxLength={2048}
              className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm outline-none focus:border-emerald-500"
            />

            <button
              type="submit"
              disabled={adding || urls.length >= 20}
              className="rounded-lg bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {adding ? "Adding..." : "Add URL"}
            </button>
          </form>

          <p className="mt-3 text-xs text-slate-500">
            {urls.length}/20 URLs registered.
          </p>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-6">
            <div>
              <h2 className="text-lg font-semibold">Monitored applications</h2>
              <p className="mt-1 text-sm text-slate-400">
                Status refreshes automatically every 60 seconds while this tab is
              visible.
              </p>
            </div>

            <button
              onClick={() => void loadUrls()}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
            >
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Loading monitored URLs...
            </div>
          ) : urls.length === 0 ? (
            <div className="p-10 text-center">
              <p className="font-medium">No URLs registered yet.</p>
              <p className="mt-2 text-sm text-slate-400">
                Add your first application above.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800">
              {urls.map((item) => (
                <div key={item.id} className="p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="mb-2 flex flex-wrap items-center gap-3">
                        <h3 className="font-semibold">
                          {item.name || item.url}
                        </h3>
                        <StatusLabel success={item.lastSuccess} />
                        {!item.isActive && (
                          <span className="status unknown">Paused</span>
                        )}
                      </div>

                      {item.name && (
                        <p className="break-all text-sm text-slate-400">
                          {item.url}
                        </p>
                      )}

                      <div className="mt-4 grid grid-cols-2 gap-4 text-xs text-slate-400 sm:grid-cols-3">
                        <div>
                          <p>Last checked</p>
                          <p className="mt-1 text-slate-200">
                            {formatDate(item.lastCheckedAt)}
                          </p>
                        </div>
                        <div>
                          <p>HTTP status</p>
                          <p className="mt-1 text-slate-200">
                            {item.lastHttpStatus ?? "N/A"}
                          </p>
                        </div>
                        <div>
                          <p>Response time</p>
                          <p className="mt-1 text-slate-200">
                            {item.lastResponseTimeMs !== null
                              ? `${item.lastResponseTimeMs} ms`
                              : "N/A"}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        disabled={busyId === item.id}
                        onClick={() => void handlePing(item)}
                        className="rounded-md bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"
                      >
                        Ping now
                      </button>
                      <button
                        disabled={busyId === item.id}
                        onClick={() => void handleToggle(item)}
                        className="rounded-md border border-slate-700 px-3 py-2 text-xs hover:bg-slate-800 disabled:opacity-50"
                      >
                        {item.isActive ? "Pause" : "Activate"}
                      </button>
                      <button
                        onClick={() => void handleHistory(item.id)}
                        className="rounded-md border border-slate-700 px-3 py-2 text-xs hover:bg-slate-800"
                      >
                        {historyUrlId === item.id ? "Hide history" : "History"}
                      </button>
                      <button
                        disabled={busyId === item.id}
                        onClick={() => void handleDelete(item.id)}
                        className="rounded-md border border-red-500/30 px-3 py-2 text-xs text-red-400 hover:bg-red-500/10 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {historyUrlId === item.id && (
                    <div className="mt-6 border-t border-slate-800 pt-5">
                      <h4 className="mb-4 text-sm font-semibold">
                        Recent ping history
                      </h4>

                      {history.length === 0 ? (
                        <p className="text-sm text-slate-400">
                          No ping history available.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {history.map((log) => (
                            <div
                              key={log.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-950 p-3 text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-3">
                                <span
                                  className={`status ${log.success ? "up" : "down"}`}
                                >
                                  {log.success ? "Success" : "Failed"}
                                </span>
                                <span className="text-slate-400">
                                  {log.source === "MANUAL"
                                    ? "Manual"
                                    : `Scheduled · attempt ${log.attemptNumber}`}
                                </span>
                                <span className="text-slate-400">
                                  HTTP {log.httpStatus ?? "N/A"}
                                </span>
                              </div>

                              <div className="text-slate-400">
                                {log.responseTimeMs !== null
                                  ? `${log.responseTimeMs} ms`
                                  : "N/A"}
                                {" · "}
                                {formatDate(log.createdAt)}
                              </div>

                              {log.errorMessage && (
                                <p className="w-full break-words text-red-300">
                                  {log.errorMessage}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <footer className="mt-8 text-center text-xs text-slate-500">
          KeepAlive Monitor · Per-URL checks every 6 minutes, with up to 2
          retries.
        </footer>
      </div>
    </main>
  );
}
