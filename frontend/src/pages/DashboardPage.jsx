import { useEffect, useState } from "react";
import { listServices } from "../api/services";
import { formatDate } from "../utils/dateUtils";

const RECENT = 8;

export default function DashboardPage({ goToRecords }) {
  const [total, setTotal] = useState(0);
  const [recent, setRecent] = useState([]);
  const [degraded, setDegraded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        // results are sorted by date ASC, so grab the tail for "latest"
        const first = await listServices({ limit: 1 });
        const offset = Math.max(first.total - RECENT, 0);
        const last = await listServices({ limit: RECENT, offset });
        setTotal(first.total);
        setRecent([...last.rows].reverse());
        setDegraded(Boolean(first.degraded || last.degraded));
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <>
      <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      {degraded && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Some records may be missing right now.
        </p>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:w-64">
        <p className="text-xs font-semibold uppercase text-slate-400">
          Total train services
        </p>
        <p className="mt-2 text-3xl font-bold text-slate-900">
          {loading ? "..." : total.toLocaleString()}
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-bold text-slate-800">Latest services</h2>
          <button
            onClick={goToRecords}
            className="text-sm font-semibold text-blue-600 hover:underline"
          >
            View all
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="text-xs uppercase text-slate-400">
              <tr>
                <th className="py-3 pr-4">Date</th>
                <th className="py-3 pr-4">Type</th>
                <th className="py-3 pr-4">Origin</th>
                <th className="py-3 pr-4">Max delay</th>
                <th className="py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recent.map((s) => (
                <tr key={s.service_id}>
                  <td className="py-3 pr-4 text-slate-500">
                    {formatDate(s.service_date)}
                  </td>
                  <td className="py-3 pr-4">{s.service_type}</td>
                  <td className="py-3 pr-4">{s.origin_station}</td>
                  <td className="py-3 pr-4">{s.max_delay} min</td>
                  <td className="py-3">
                    {Number(s.is_cancelled) === 1 ? "Cancelled" : "Scheduled"}
                  </td>
                </tr>
              ))}
              {!loading && recent.length === 0 && (
                <tr>
                  <td colSpan="5" className="py-8 text-center text-slate-400">
                    No records yet.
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
