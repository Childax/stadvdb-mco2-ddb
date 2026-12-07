import { AlertTriangle, CheckCircle2, Server } from "lucide-react";

import StatusBadge from "../components/common/StatusBadge";
import { NODES } from "../constants";

export default function SystemPage({ cluster, allOnline, onlineCount }) {
  return (
    <>
      <section>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          System status
        </h1>

        <p className="mt-2 text-sm text-slate-500">
          Check the availability of each database node and how train records are
          distributed.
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
          const node = cluster?.nodes?.find((item) => item.node === info.key);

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

              <h2 className="mt-4 font-bold text-slate-900">{info.label}</h2>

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
          The system automatically stores each service in the correct fragment
          based on its service date.
        </p>

        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <div className="rounded-xl bg-blue-50 p-4">
            <p className="text-sm font-bold text-blue-800">Node 1 · Central</p>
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
        <h2 className="font-bold text-slate-900">Replication and recovery</h2>

        <p className="mt-2 text-sm leading-6 text-slate-500">
          When a write cannot reach one of its target nodes, the backend can log
          the pending operation for recovery. Automatic replay and catch-up are
          not implemented in the recovery service we reviewed, so this dashboard
          does not report recovery progress yet.
        </p>
      </section>
    </>
  );
}
