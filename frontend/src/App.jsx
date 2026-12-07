import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Database,
  FileBarChart,
  Plus,
  RefreshCw,
  Search,
  Server,
  TrainFront,
  X,
  Pencil,
  Trash2,
} from "lucide-react";

import { NAV_ITEMS, NODES, ISOLATION_LEVELS } from "./constants";

import { formatDate } from "./utils/dateUtils";

import StatusBadge from "./components/common/StatusBadge";
import StatCard from "./components/common/StatCard";
import ServiceForm from "./components/common/ServiceForm";

import OverviewPage from "./pages/OverviewPage";
import RecordsPage from "./pages/RecordsPage";
import ReportsPage from "./pages/ReportsPage";
import SystemPage from "./pages/SystemPage";

export default function App() {
  const [activePage, setActivePage] = useState("overview");
  const [cluster, setCluster] = useState(null);
  const [services, setServices] = useState([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [degraded, setDegraded] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [editingRecord, setEditingRecord] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [isolationLevel, setIsolationLevel] = useState("REPEATABLE READ");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({ limit: "50" });

      if (appliedSearch.trim()) {
        params.set("search", appliedSearch.trim());
      }

      if (dateFrom) {
        params.set("dateFrom", dateFrom);
      }

      if (dateTo) {
        params.set("dateTo", dateTo);
      }

      const [statusResponse, servicesResponse] = await Promise.all([
        fetch("/api/cluster/status"),
        fetch(`/api/services?${params.toString()}`),
      ]);

      if (!statusResponse.ok) {
        throw new Error("Could not retrieve system status.");
      }
      if (!servicesResponse.ok) {
        throw new Error("Could not retrieve train service records.");
      }

      const statusData = await statusResponse.json();
      const servicesData = await servicesResponse.json();

      setCluster(statusData);
      setServices(servicesData.rows || []);
      setTotalRecords(Number(servicesData.total ?? servicesData.count ?? 0));
      setDegraded(Boolean(servicesData.degraded));
      setLastUpdated(new Date());
    } catch (err) {
      setError(err.message || "Unable to connect to the backend.");
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, dateFrom, dateTo]);

  useEffect(() => {
    loadDashboard();
    const interval = setInterval(loadDashboard, 15000);
    return () => clearInterval(interval);
  }, [loadDashboard]);

  const onlineCount = cluster?.nodes?.filter((node) => node.online).length || 0;
  const allOnline = onlineCount === NODES.length;
  const offlineCount = NODES.length - onlineCount;

  async function saveRecord(data) {
    setSaving(true);
    setNotice("");

    try {
      const isEditing = Boolean(editingRecord);
      const url = isEditing
        ? `/api/services/${encodeURIComponent(editingRecord.service_id)}`
        : "/api/services";

      const response = await fetch(url, {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, isolationLevel }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(
          result.error || result.message || "The record could not be saved.",
        );
      }

      const pending = result.queuedForRecovery?.length || 0;
      setNotice(
        pending > 0
          ? "Record saved, but some changes are waiting to be replicated."
          : "Record saved successfully.",
      );
      setShowForm(false);
      setEditingRecord(null);
      await loadDashboard();
    } finally {
      setSaving(false);
    }
  }

  async function deleteRecord(record) {
    const confirmed = window.confirm(
      `Are you sure you want to delete service ${record.service_id}?`,
    );
    if (!confirmed) return;

    setNotice("");
    setError("");

    try {
      const params = new URLSearchParams({ isolationLevel });
      const response = await fetch(
        `/api/services/${encodeURIComponent(record.service_id)}?${params.toString()}`,
        { method: "DELETE" },
      );
      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || result.message || "The record could not be deleted.",
        );
      }

      const pending = result.queuedForRecovery?.length || 0;
      setNotice(
        pending > 0
          ? "Record deleted, but some changes are waiting to be replicated."
          : "Record deleted successfully.",
      );
      await loadDashboard();
    } catch (err) {
      setError(err.message || "Could not delete the record.");
    }
  }

  function openAddForm() {
    setEditingRecord(null);
    setShowForm(true);
  }

  function openEditForm(record) {
    setEditingRecord(record);
    setShowForm(true);
  }

  const pageTitle = NAV_ITEMS.find((item) => item.id === activePage)?.label;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-6">
          <div className="rounded-xl bg-blue-600 p-2.5 text-white">
            <TrainFront size={23} />
          </div>
          <div>
            <h1 className="font-bold tracking-tight text-slate-900">
              Railway Services
            </h1>
            <p className="text-xs text-slate-400">Database Management</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-6">
          <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Workspace
          </p>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;

            return (
              <button
                key={item.id}
                onClick={() => setActivePage(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium transition ${
                  active
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <Icon size={19} />
                {item.label}
                {active && <ChevronRight size={16} className="ml-auto" />}
              </button>
            );
          })}
        </nav>

        <div className="m-4 rounded-2xl bg-slate-50 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
            <Activity size={16} className="text-teal-600" />
            System overview
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-500">
            Your records are managed across three connected database nodes.
          </p>
          <div className="mt-3 flex items-center justify-between text-xs">
            <span className="text-slate-500">Nodes online</span>
            <span className="font-semibold text-slate-700">
              {onlineCount}/3
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-teal-500 transition-all"
              style={{ width: `${(onlineCount / 3) * 100}%` }}
            />
          </div>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex min-h-16 items-center justify-between gap-4 px-5 py-3 sm:px-8">
            <div>
              <p className="text-xs font-medium text-slate-400">Workspace</p>
              <h2 className="text-lg font-bold text-slate-900">{pageTitle}</h2>
            </div>
            <div className="flex items-center gap-3">
              {lastUpdated && (
                <span className="hidden text-xs text-slate-400 sm:inline">
                  Updated {lastUpdated.toLocaleTimeString()}
                </span>
              )}
              <button
                onClick={loadDashboard}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw
                  size={15}
                  className={loading ? "animate-spin" : ""}
                />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>
          </div>

          <nav className="flex gap-1 overflow-x-auto px-4 pb-3 lg:hidden">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setActivePage(item.id)}
                  className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${
                    activePage === item.id
                      ? "bg-blue-50 text-blue-700"
                      : "text-slate-500 hover:bg-slate-50"
                  }`}
                >
                  <Icon size={15} />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </header>

        <main className="mx-auto max-w-7xl space-y-6 px-5 py-7 sm:px-8">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              <AlertTriangle size={19} className="mt-0.5 shrink-0" />
              <div className="flex-1">
                <p className="font-semibold">{error}</p>
                <p className="mt-1 text-red-600">
                  Check that the backend and database nodes are running.
                </p>
              </div>
              <button onClick={() => setError("")} aria-label="Dismiss error">
                <X size={17} />
              </button>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-xl border border-green-200 bg-green-50 p-3.5 text-sm text-green-800"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 size={18} />
                {notice}
              </div>
              <button
                onClick={() => setNotice("")}
                aria-label="Dismiss notification"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {degraded && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <AlertTriangle size={19} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">Some records may be unavailable</p>
                <p className="mt-1">
                  The central database is unavailable and not all fragment nodes
                  responded. The records shown may be incomplete.
                </p>
              </div>
            </div>
          )}

          {activePage === "overview" && (
            <OverviewPage
              loading={loading}
              lastUpdated={lastUpdated}
              totalRecords={totalRecords}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
              allOnline={allOnline}
              services={services}
              cluster={cluster}
              openAddForm={openAddForm}
              setActivePage={setActivePage}
            />
          )}

          {activePage === "records" && (
            <RecordsPage
              openAddForm={openAddForm}
              isolationLevel={isolationLevel}
              setIsolationLevel={setIsolationLevel}
              search={search}
              setSearch={setSearch}
              appliedSearch={appliedSearch}
              setAppliedSearch={setAppliedSearch}
              totalRecords={totalRecords}
              services={services}
              openEditForm={openEditForm}
              deleteRecord={deleteRecord}
              loading={loading}
            />
          )}

          {activePage === "reports" && <ReportsPage />}

          {activePage === "system" && (
            <SystemPage
              cluster={cluster}
              allOnline={allOnline}
              onlineCount={onlineCount}
            />
          )}
        </main>
      </div>

      {showForm && (
        <ServiceForm
          key={editingRecord?.service_id || "new-record"}
          initialData={editingRecord}
          onClose={() => {
            setShowForm(false);
            setEditingRecord(null);
          }}
          onSave={saveRecord}
          saving={saving}
        />
      )}
    </div>
  );
}
