import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import ServiceForm from "../components/common/ServiceForm";
import {
  createService,
  updateService,
  deleteService,
  listServices,
  wasQueued,
} from "../api/services";
import { formatDate } from "../utils/dateUtils";
import { ISOLATION_LEVELS, DEFAULT_ISOLATION } from "../constants";

const PAGE_SIZE = 20;

export default function RecordsPage({ notify }) {
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState({ rows: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [isolationLevel, setIsolationLevel] = useState(DEFAULT_ISOLATION);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await listServices({
        search: appliedSearch,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      });
      // landed on an empty page after a delete, step back
      if (result.rows.length === 0 && result.total > 0 && page > 0) {
        setPage(Math.max(Math.ceil(result.total / PAGE_SIZE) - 1, 0));
        return;
      }
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function save(form) {
    setSaving(true);
    try {
      const result = editing
        ? await updateService(editing.service_id, form, isolationLevel)
        : await createService(form, isolationLevel);
      notify(
        wasQueued(result)
          ? "Saved, but some changes are still syncing."
          : editing
            ? "Record updated."
            : "Record added.",
      );
      setShowForm(false);
      setEditing(null);
      load();
    } finally {
      setSaving(false); // errors bubble up so the form can show them
    }
  }

  async function confirmDelete() {
    try {
      const result = await deleteService(toDelete.service_id, isolationLevel);
      notify(
        wasQueued(result)
          ? "Deleted, but some changes are still syncing."
          : "Record deleted.",
      );
      setToDelete(null);
      load();
    } catch (err) {
      setError(err.message);
      setToDelete(null);
    }
  }

  const from = data.total === 0 ? 0 : page * PAGE_SIZE + 1;
  const to = page * PAGE_SIZE + data.rows.length;
  const hasNext = to < data.total;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Train Records</h1>
        <button
          onClick={() => {
            setEditing(null);
            setShowForm(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus size={17} /> Add record
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      {data.degraded && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Some records may be missing right now.
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center gap-3 border-b border-slate-100 pb-4">
          <label
            htmlFor="isolation"
            className="text-sm font-semibold text-slate-600"
          >
            Isolation level
          </label>
          <select
            id="isolation"
            value={isolationLevel}
            onChange={(e) => setIsolationLevel(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
          >
            {ISOLATION_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
                {level === DEFAULT_ISOLATION ? " (default)" : ""}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-400">
            Applies to add, edit, and delete.
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(0);
            setAppliedSearch(search);
          }}
          className="flex gap-3"
        >
          <div className="relative flex-1">
            <Search
              size={18}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by ID, station, or service type..."
              className="w-full rounded-xl border border-slate-200 py-3 pl-10 pr-4 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-700"
          >
            Search
          </button>
          {appliedSearch && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setAppliedSearch("");
                setPage(0);
              }}
              className="rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Clear
            </button>
          )}
        </form>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[800px] text-left text-sm">
            <thead className="text-xs uppercase text-slate-400">
              <tr>
                <th className="py-3 pr-4">ID</th>
                <th className="py-3 pr-4">Date</th>
                <th className="py-3 pr-4">Type</th>
                <th className="py-3 pr-4">Origin</th>
                <th className="py-3 pr-4">Max delay</th>
                <th className="py-3 pr-4">Status</th>
                <th className="py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.rows.map((s) => (
                <tr key={s.service_id} className="hover:bg-slate-50/70">
                  <td
                    className="py-3 pr-4 font-mono text-xs text-slate-500"
                    title={s.service_id}
                  >
                    {s.service_id.slice(0, 8)}
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 text-slate-500">
                    {formatDate(s.service_date)}
                  </td>
                  <td className="py-3 pr-4">{s.service_type}</td>
                  <td className="py-3 pr-4">{s.origin_station}</td>
                  <td className="py-3 pr-4">{s.max_delay} min</td>
                  <td className="py-3 pr-4">
                    {Number(s.is_cancelled) === 1 ? (
                      <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
                        Cancelled
                      </span>
                    ) : (
                      <span className="rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700">
                        Scheduled
                      </span>
                    )}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      onClick={() => {
                        setEditing(s);
                        setShowForm(true);
                      }}
                      title="Edit"
                      className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      onClick={() => setToDelete(s)}
                      title="Delete"
                      className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
              {loading && data.rows.length === 0 && (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-slate-400">
                    Loading...
                  </td>
                </tr>
              )}
              {!loading && data.rows.length === 0 && (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-slate-400">
                    No records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
          <span>
            {from}-{to} of {data.total.toLocaleString()}
          </span>
          <div className="flex gap-2">
            <button
              disabled={page === 0 || loading}
              onClick={() => setPage((p) => p - 1)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Previous
            </button>
            <button
              disabled={!hasNext || loading}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {showForm && (
        <ServiceForm
          key={editing?.service_id || "new"}
          initialData={editing}
          onClose={() => {
            setShowForm(false);
            setEditing(null);
          }}
          onSave={save}
          saving={saving}
        />
      )}

      {toDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              Delete this record?
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              {toDelete.service_type} from {toDelete.origin_station} on{" "}
              {formatDate(toDelete.service_date)}. This can't be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setToDelete(null)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
