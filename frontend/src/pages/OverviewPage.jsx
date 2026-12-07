import {
  AlertTriangle,
  ArrowUpRight,
  Clock3,
  Database,
  Plus,
  Server,
} from "lucide-react";

import StatCard from "../components/common/StatCard";
import StatusBadge from "../components/common/StatusBadge";
import { formatDate } from "../utils/dateUtils";
import { NODES } from "../constants";

export default function OverviewPage({
  loading,
  lastUpdated,
  totalRecords,
  onlineCount,
  offlineCount,
  allOnline,
  services,
  cluster,
  openAddForm,
  setActivePage,
}) {
  return (
    <>
      <section>
        <p className="text-sm font-medium text-blue-600">Welcome back</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          Train services at a glance
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
          View and manage train service records while the system handles where
          your data is stored.
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Records found"
          value={loading && !lastUpdated ? "—" : totalRecords.toLocaleString()}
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
            services.filter((row) => Number(row.is_cancelled) === 1).length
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
              <h2 className="font-bold text-slate-900">Database status</h2>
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

                  <p className="mt-2 text-xs text-slate-500">{info.role}</p>

                  <p className="mt-4 text-lg font-bold text-slate-800">
                    {node?.rowCount?.toLocaleString() ?? "—"}
                  </p>

                  <p className="text-xs text-slate-400">Records stored</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 p-5 text-white shadow-sm">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
            <Plus size={21} />
          </div>

          <h2 className="mt-5 text-lg font-bold">Add a train service</h2>

          <p className="mt-2 text-sm leading-6 text-blue-100">
            Create a new record. The system will automatically route it to the
            correct database nodes.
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
                  <td colSpan="5" className="py-8 text-center text-slate-400">
                    No records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
