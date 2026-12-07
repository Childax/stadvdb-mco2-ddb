import { Database, Pencil, Plus, Search, Trash2 } from "lucide-react";

import { formatDate } from "../utils/dateUtils";
import { ISOLATION_LEVELS } from "../constants";

export default function RecordsPage({
  openAddForm,
  isolationLevel,
  setIsolationLevel,
  search,
  setSearch,
  appliedSearch,
  setAppliedSearch,
  totalRecords,
  services,
  openEditForm,
  deleteRecord,
  loading,
  dateFrom,
  setDateFrom,
  dateTo,
  setDateTo,
}) {
  return (
    <>
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Manage train services
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Search, add, edit, and delete records from one unified database
            view.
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
        <div className="mb-5 flex flex-col gap-2 border-b border-slate-100 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-bold text-slate-800">Transaction settings</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Choose the isolation level used for add, edit, and delete
              operations.
            </p>
          </div>

          <div className="w-full sm:max-w-xs">
            <label
              htmlFor="isolation-level"
              className="mb-1.5 block text-xs font-semibold text-slate-600"
            >
              Isolation level
            </label>

            <select
              id="isolation-level"
              value={isolationLevel}
              onChange={(event) => setIsolationLevel(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
            >
              {ISOLATION_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                  {level === "REPEATABLE READ" ? " (Default)" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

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

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label
              htmlFor="date-from"
              className="mb-1.5 block text-xs font-semibold text-slate-600"
            >
              From date
            </label>
            <input
              id="date-from"
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div className="flex-1">
            <label
              htmlFor="date-to"
              className="mb-1.5 block text-xs font-semibold text-slate-600"
            >
              To date
            </label>
            <input
              id="date-to"
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => setDateTo(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setDateFrom("");
                setDateTo("");
              }}
              className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Clear dates
            </button>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-bold text-slate-800">All train services</h2>
            <p className="mt-1 text-xs text-slate-400">
              {totalRecords.toLocaleString()} matching records · Showing up to
              50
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
                <tr key={service.service_id} className="hover:bg-slate-50/70">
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
                  <td colSpan="7" className="py-12 text-center text-slate-400">
                    Loading records...
                  </td>
                </tr>
              )}

              {!loading && services.length === 0 && (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-slate-400">
                    No records found. Try another search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="mt-4 text-xs text-slate-400">
          Records are retrieved automatically. You do not need to select a node.
        </p>
      </section>
    </>
  );
}
