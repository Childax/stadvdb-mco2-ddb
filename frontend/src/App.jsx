import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clock3,
  Database,
  FileBarChart,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Search,
  Server,
  TrainFront,
  X,
  Pencil,
  Trash2,
  XCircle,
} from "lucide-react";

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "records", label: "Manage Records", icon: Database },
  { id: "reports", label: "Reports", icon: FileBarChart },
  { id: "system", label: "System Status", icon: Server },
];

const NODES = [
  {
    key: "node1",
    label: "Node 1",
    role: "Central database",
    description: "Stores a complete copy of all train services.",
    color: "blue",
  },
  {
    key: "node2",
    label: "Node 2",
    role: "Fragment A",
    description: "Stores services dated before July 1, 2025.",
    color: "purple",
  },
  {
    key: "node3",
    label: "Node 3",
    role: "Fragment B",
    description: "Stores services dated July 1, 2025 onward.",
    color: "teal",
  },
];

const EMPTY_FORM = {
  service_date: "",
  service_type: "",
  origin_station: "",
  max_delay: "0",
  is_cancelled: "0",
};

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
}

function getDateInputValue(value) {
  return value ? String(value).slice(0, 10) : "";
}

function StatusBadge({ online }) {
  if (online === true) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700">
        <CheckCircle2 size={14} /> Online
      </span>
    );
  }

  if (online === false) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
        <XCircle size={14} /> Offline
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500">
      <CircleHelp size={14} /> Unknown
    </span>
  );
}

function StatCard({ label, value, description, icon: Icon, color }) {
  const colors = {
    blue: "bg-blue-50 text-blue-600",
    purple: "bg-purple-50 text-purple-600",
    teal: "bg-teal-50 text-teal-600",
    orange: "bg-orange-50 text-orange-600",
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <div className={`rounded-xl p-2.5 ${colors[color]}`}>
          <Icon size={19} />
        </div>
      </div>
      <p className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
        {value}
      </p>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
    </div>
  );
}

function ServiceForm({ initialData, onClose, onSave, saving }) {
  const [form, setForm] = useState(() =>
    initialData
      ? {
          service_date: getDateInputValue(initialData.service_date),
          service_type: initialData.service_type || "",
          origin_station: initialData.origin_station || "",
          max_delay: String(initialData.max_delay ?? 0),
          is_cancelled: String(Number(initialData.is_cancelled) === 1 ? 1 : 0),
        }
      : EMPTY_FORM,
  );

  const [formError, setFormError] = useState("");

  function updateField(event) {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");

    if (
      !form.service_date ||
      !form.service_type.trim() ||
      !form.origin_station.trim()
    ) {
      setFormError(
        "Please complete the date, service type, and origin station.",
      );
      return;
    }

    if (
      !Number.isInteger(Number(form.max_delay)) ||
      Number(form.max_delay) < 0
    ) {
      setFormError("Maximum delay must be a non-negative whole number.");
      return;
    }

    try {
      await onSave({
        service_date: form.service_date,
        service_type: form.service_type.trim(),
        origin_station: form.origin_station.trim(),
        max_delay: Number(form.max_delay),
        is_cancelled: Number(form.is_cancelled),
      });
    } catch (error) {
      setFormError(error.message || "Could not save this record.");
    }
  }

  const inputClass =
    "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4">
      <div className="my-auto w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {initialData ? "Edit train service" : "Add a train service"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {initialData
                ? "Update the information for this record."
                : "Enter the details of the new train service."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close form"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="text-sm font-medium text-slate-700">
              Service date *
            </label>
            <input
              type="date"
              name="service_date"
              value={form.service_date}
              onChange={updateField}
              className={inputClass}
              required
            />
            <p className="mt-1 text-xs text-slate-400">
              The system automatically chooses the correct storage node based on
              this date.
            </p>
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700">
              Service type *
            </label>
            <input
              name="service_type"
              value={form.service_type}
              onChange={updateField}
              placeholder="e.g. Intercity"
              className={inputClass}
              maxLength={50}
              required
            />
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700">
              Origin station *
            </label>
            <input
              name="origin_station"
              value={form.origin_station}
              onChange={updateField}
              placeholder="Enter station name"
              className={inputClass}
              maxLength={100}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium text-slate-700">
                Maximum delay (minutes)
              </label>
              <input
                type="number"
                name="max_delay"
                min="0"
                step="1"
                value={form.max_delay}
                onChange={updateField}
                className={inputClass}
              />
            </div>

            <div>
              <label className="text-sm font-medium text-slate-700">
                Cancelled?
              </label>
              <select
                name="is_cancelled"
                value={form.is_cancelled}
                onChange={updateField}
                className={inputClass}
              >
                <option value="0">No</option>
                <option value="1">Yes</option>
              </select>
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-xl bg-red-50 p-3 text-sm text-red-700"
            >
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving
                ? "Saving..."
                : initialData
                  ? "Save changes"
                  : "Add record"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function App() {
  const [activePage, setActivePage] = useState("overview");
  const [cluster, setCluster] = useState(null);
  const [services, setServices] = useState([]);
  const [totalRecords, setTotalRecords] = useState(0);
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

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({ limit: "50" });
      if (appliedSearch.trim()) {
        params.set("search", appliedSearch.trim());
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
  }, [appliedSearch]);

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
        body: JSON.stringify(data),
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
      const response = await fetch(
        `/api/services/${encodeURIComponent(record.service_id)}`,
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
            <>
              <section>
                <p className="text-sm font-medium text-blue-600">
                  Welcome back
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                  Train services at a glance
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                  View and manage train service records while the system handles
                  where your data is stored.
                </p>
              </section>

              <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                  label="Records found"
                  value={
                    loading && !lastUpdated
                      ? "—"
                      : totalRecords.toLocaleString()
                  }
                  description="Matching the current search"
                  icon={Database}
                  color="blue"
                />
                <StatCard
                  label="Nodes online"
                  value={`${onlineCount} / 3`}
                  description={
                    allOnline
                      ? "All database nodes responding"
                      : `${offlineCount} node(s) not responding`
                  }
                  icon={Server}
                  color="teal"
                />
                <StatCard
                  label="Services cancelled"
                  value={
                    services.filter((row) => Number(row.is_cancelled) === 1)
                      .length
                  }
                  description="Within the records currently loaded"
                  icon={AlertTriangle}
                  color="orange"
                />
                <StatCard
                  label="Latest update"
                  value={
                    lastUpdated
                      ? lastUpdated.toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "—"
                  }
                  description="Dashboard refresh time"
                  icon={Clock3}
                  color="purple"
                />
              </section>

              <section className="grid gap-5 xl:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-bold text-slate-900">
                        Database status
                      </h2>
                      <p className="mt-1 text-sm text-slate-500">
                        A quick look at your three connected nodes.
                      </p>
                    </div>
                    <button
                      onClick={() => setActivePage("system")}
                      className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600 hover:text-blue-700"
                    >
                      View details <ArrowUpRight size={15} />
                    </button>
                  </div>

                  <div className="mt-5 grid gap-3 md:grid-cols-3">
                    {NODES.map((info) => {
                      const node = cluster?.nodes?.find(
                        (item) => item.node === info.key,
                      );
                      return (
                        <div
                          key={info.key}
                          className="rounded-xl border border-slate-100 bg-slate-50 p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-slate-800">
                              {info.label}
                            </span>
                            <StatusBadge online={node?.online} />
                          </div>
                          <p className="mt-2 text-xs text-slate-500">
                            {info.role}
                          </p>
                          <p className="mt-4 text-lg font-bold text-slate-800">
                            {node?.rowCount?.toLocaleString() ?? "—"}
                          </p>
                          <p className="text-xs text-slate-400">
                            Records stored
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 p-5 text-white shadow-sm">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
                    <Plus size={21} />
                  </div>
                  <h2 className="mt-5 text-lg font-bold">
                    Add a train service
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-blue-100">
                    Create a new record. The system will automatically route it
                    to the correct database nodes.
                  </p>
                  <button
                    onClick={openAddForm}
                    className="mt-5 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-blue-700 hover:bg-blue-50"
                  >
                    Add new record
                  </button>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-slate-900">
                      Recently loaded records
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      The latest records returned by the database query.
                    </p>
                  </div>
                  <button
                    onClick={() => setActivePage("records")}
                    className="text-sm font-semibold text-blue-600 hover:text-blue-700"
                  >
                    Manage records <ArrowUpRight size={14} className="inline" />
                  </button>
                </div>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                      <tr>
                        <th className="py-3 pr-4">Service ID</th>
                        <th className="py-3 pr-4">Date</th>
                        <th className="py-3 pr-4">Service type</th>
                        <th className="py-3 pr-4">Origin station</th>
                        <th className="py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {services.slice(0, 5).map((service) => (
                        <tr key={service.service_id}>
                          <td className="py-3 pr-4 font-medium text-slate-700">
                            {service.service_id}
                          </td>
                          <td className="py-3 pr-4 text-slate-500">
                            {formatDate(service.service_date)}
                          </td>
                          <td className="py-3 pr-4 text-slate-600">
                            {service.service_type}
                          </td>
                          <td className="py-3 pr-4 text-slate-600">
                            {service.origin_station}
                          </td>
                          <td className="py-3">
                            {Number(service.is_cancelled) === 1 ? (
                              <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
                                Cancelled
                              </span>
                            ) : (
                              <span className="rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700">
                                Scheduled
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                      {!loading && services.length === 0 && (
                        <tr>
                          <td
                            colSpan="5"
                            className="py-8 text-center text-slate-400"
                          >
                            No records found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {activePage === "records" && (
            <>
              <section className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                    Manage train services
                  </h1>
                  <p className="mt-2 text-sm text-slate-500">
                    Search, add, edit, and delete records from one unified
                    database view.
                  </p>
                </div>
                <button
                  onClick={openAddForm}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
                >
                  <Plus size={17} /> Add record
                </button>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    setAppliedSearch(search);
                  }}
                  className="flex flex-col gap-3 sm:flex-row"
                >
                  <div className="relative flex-1">
                    <Search
                      size={18}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Search by service ID, station, or service type..."
                      className="w-full rounded-xl border border-slate-200 py-3 pl-10 pr-4 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700"
                  >
                    Search
                  </button>
                  {appliedSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch("");
                        setAppliedSearch("");
                      }}
                      className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Clear
                    </button>
                  )}
                </form>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="font-bold text-slate-800">
                      All train services
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">
                      {totalRecords.toLocaleString()} matching records · Showing
                      up to 50
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
                    <Database size={13} /> Unified database view
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[850px] text-left text-sm">
                    <thead className="text-xs uppercase tracking-wide text-slate-400">
                      <tr>
                        <th className="py-4 pr-4">Service ID</th>
                        <th className="py-4 pr-4">Date</th>
                        <th className="py-4 pr-4">Service type</th>
                        <th className="py-4 pr-4">Origin station</th>
                        <th className="py-4 pr-4">Max delay</th>
                        <th className="py-4 pr-4">Status</th>
                        <th className="py-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {services.map((service) => (
                        <tr
                          key={service.service_id}
                          className="hover:bg-slate-50/70"
                        >
                          <td className="whitespace-nowrap py-3.5 pr-4 font-semibold text-slate-700">
                            {service.service_id}
                          </td>
                          <td className="whitespace-nowrap py-3.5 pr-4 text-slate-500">
                            {formatDate(service.service_date)}
                          </td>
                          <td className="py-3.5 pr-4 text-slate-600">
                            {service.service_type}
                          </td>
                          <td className="py-3.5 pr-4 text-slate-600">
                            {service.origin_station}
                          </td>
                          <td className="py-3.5 pr-4 text-slate-600">
                            {service.max_delay} min
                          </td>
                          <td className="py-3.5 pr-4">
                            {Number(service.is_cancelled) === 1 ? (
                              <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
                                Cancelled
                              </span>
                            ) : (
                              <span className="rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700">
                                Scheduled
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => openEditForm(service)}
                                title="Edit record"
                                className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                              >
                                <Pencil size={16} />
                              </button>
                              <button
                                onClick={() => deleteRecord(service)}
                                title="Delete record"
                                className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {loading && services.length === 0 && (
                        <tr>
                          <td
                            colSpan="7"
                            className="py-12 text-center text-slate-400"
                          >
                            Loading records...
                          </td>
                        </tr>
                      )}
                      {!loading && services.length === 0 && (
                        <tr>
                          <td
                            colSpan="7"
                            className="py-12 text-center text-slate-400"
                          >
                            No records found. Try another search.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <p className="mt-4 text-xs text-slate-400">
                  Records are retrieved automatically. You do not need to select
                  a node.
                </p>
              </section>
            </>
          )}

          {activePage === "reports" && (
            <>
              <section>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Reports
                </h1>
                <p className="mt-2 text-sm text-slate-500">
                  Explore summaries and patterns in the train service data.
                </p>
              </section>
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-purple-50 text-purple-600">
                  <FileBarChart size={27} />
                </div>
                <h2 className="mt-4 text-lg font-bold text-slate-800">
                  Reports are coming next
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                  We’ll add useful summaries such as services by month,
                  cancellation rates, service types, and station delays once the
                  report queries are ready.
                </p>
              </div>
            </>
          )}

          {activePage === "system" && (
            <>
              <section>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  System status
                </h1>
                <p className="mt-2 text-sm text-slate-500">
                  Check the availability of each database node and how train
                  records are distributed.
                </p>
              </section>

              <div
                className={`flex items-start gap-3 rounded-2xl border p-4 ${
                  !cluster
                    ? "border-slate-200 bg-white"
                    : allOnline && cluster.countConsistent
                      ? "border-green-200 bg-green-50"
                      : "border-amber-200 bg-amber-50"
                }`}
              >
                {allOnline && cluster?.countConsistent ? (
                  <CheckCircle2 className="mt-0.5 text-green-600" size={21} />
                ) : (
                  <AlertTriangle className="mt-0.5 text-amber-600" size={21} />
                )}
                <div>
                  <p className="font-semibold text-slate-800">
                    {!cluster
                      ? "Waiting for system status"
                      : allOnline && cluster.countConsistent
                        ? "All nodes are online"
                        : "Some checks need attention"}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {cluster
                      ? `Currently ${onlineCount} of 3 nodes are responding.`
                      : "The dashboard has not received a status response yet."}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                {NODES.map((info) => {
                  const node = cluster?.nodes?.find(
                    (item) => item.node === info.key,
                  );
                  return (
                    <div
                      key={info.key}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="rounded-xl bg-slate-100 p-2.5 text-slate-600">
                          <Server size={20} />
                        </div>
                        <StatusBadge online={node?.online} />
                      </div>
                      <h2 className="mt-4 font-bold text-slate-900">
                        {info.label}
                      </h2>
                      <p className="mt-1 text-sm font-medium text-slate-500">
                        {info.role}
                      </p>
                      <p className="mt-3 text-sm leading-5 text-slate-500">
                        {info.description}
                      </p>
                      <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 text-sm">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Records</span>
                          <span className="font-semibold text-slate-800">
                            {node?.rowCount?.toLocaleString() ?? "—"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Response time</span>
                          <span className="font-semibold text-slate-800">
                            {node ? `${node.latencyMs} ms` : "—"}
                          </span>
                        </div>
                        {node?.error && (
                          <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700">
                            {node.error}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="font-bold text-slate-900">
                  How records are distributed
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  The system automatically stores each service in the correct
                  fragment based on its service date.
                </p>
                <div className="mt-5 grid gap-3 md:grid-cols-3">
                  <div className="rounded-xl bg-blue-50 p-4">
                    <p className="text-sm font-bold text-blue-800">
                      Node 1 · Central
                    </p>
                    <p className="mt-2 text-sm leading-5 text-blue-700">
                      Stores all train service records.
                    </p>
                  </div>
                  <div className="rounded-xl bg-purple-50 p-4">
                    <p className="text-sm font-bold text-purple-800">
                      Node 2 · Fragment A
                    </p>
                    <p className="mt-2 text-sm leading-5 text-purple-700">
                      Services dated before July 1, 2025.
                    </p>
                  </div>
                  <div className="rounded-xl bg-teal-50 p-4">
                    <p className="text-sm font-bold text-teal-800">
                      Node 3 · Fragment B
                    </p>
                    <p className="mt-2 text-sm leading-5 text-teal-700">
                      Services dated July 1, 2025 onward.
                    </p>
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="font-bold text-slate-900">
                  Replication and recovery
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-500">
                  When a write cannot reach one of its target nodes, the backend
                  can log the pending operation for recovery. Automatic replay
                  and catch-up are not implemented in the recovery service we
                  reviewed, so this dashboard does not report recovery progress
                  yet.
                </p>
              </section>
            </>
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
