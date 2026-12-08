import { useEffect, useState } from "react";
import { AlertTriangle, RefreshCw, Loader2 } from "lucide-react";
import { getReport } from "../api/services"; // adjust path
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";

function StatCard({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function Findings({ items }) {
  if (!items?.length) return null;
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
      {items.map((s, i) => (
        <li key={i}>{s}</li>
      ))}
    </ul>
  );
}

function DataTable({ headers, children }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-slate-500">
            {headers.map((h) => (
              <th key={h} className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

const COLORS = { "On time": "#16a34a", Delayed: "#f59e0b", Cancelled: "#dc2626" };

function SimplePie({ data = [] }) {
  const visible = data.filter((d) => d.value > 0);
  if (!visible.length) return <p className="text-sm text-slate-400">No data</p>;
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <PieChart>
          <Pie data={visible} dataKey="value" nameKey="label" label>
            {visible.map((d) => (
              <Cell key={d.label} fill={COLORS[d.label] || "#64748b"} />
            ))}
          </Pie>
          <Tooltip />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

function SimpleBar({ data = [], dataKey, color = "#2563eb" }) {
  if (!data.length) return <p className="text-sm text-slate-400">No data</p>;
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <BarChart data={data}>
          <XAxis dataKey="label" tick={{ fontSize: 11 }} />
          <YAxis allowDecimals={false} />
          <Tooltip />
          <Bar dataKey={dataKey} fill={color} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function ReportsPage() {
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    setError("");
    getReport()
      .then(setReport)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 size={18} className="animate-spin" /> Loading report...
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
      >
        <span>{error}</span>
        <button
          onClick={load}
          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
        >
          Retry
        </button>
      </div>
    );
  }

  const { 
    overview, 
    trainTypeBreakdown, 
    topOriginStations, 
    summaries, 
    completeness, 
    charts } = report;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Train Services Report
          </h1>
          {report.generatedAt && (
            <p className="text-sm text-slate-500">
              Generated: {new Date(report.generatedAt).toLocaleString()}
            </p>
          )}
        </div>
        <button
          onClick={load}
          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw size={16} /> Refresh
        </button>
      </div>

      {report.isPartial && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900"
        >
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <span>This report may be incomplete: {completeness.message}</span>
        </div>
      )}

      <SimplePie data={charts.statusDistributionPie} />

      <Section title="Operational Overview">
        <p className="text-sm text-slate-600">{summaries.operational}</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <StatCard label="Total services" value={overview.totalServices} />
          <StatCard label="Delayed" value={overview.delayedServices} />
          <StatCard label="Cancelled" value={overview.cancelledServices} />
          <StatCard label="On time" value={overview.onTimeServices} />
          <StatCard
            label="Cancellation rate"
            value={`${overview.cancellationRate}%`}
          />
          <StatCard
            label="Avg max delay"
            value={`${overview.averageMaxDelay} min`}
          />
        </div>
      </Section>

      <SimpleBar data={charts.trainTypeBar} dataKey="totalServices" />
      <Section title="Breakdown by Train Type">
        <DataTable
          headers={["Type", "Services", "Avg max delay (min)", "Cancelled"]}
        >
          {trainTypeBreakdown.map((t) => (
            <tr key={t.name}>
              <td className="px-3 py-2 font-medium text-slate-800">{t.name}</td>
              <td className="px-3 py-2">{t.totalServices}</td>
              <td className="px-3 py-2">{t.averageMaxDelay}</td>
              <td className="px-3 py-2">{t.cancelledServices}</td>
            </tr>
          ))}
        </DataTable>
        <Findings items={summaries.trainTypes} />
      </Section>

      <SimpleBar data={charts.topStationsBar} dataKey="totalServices" />
      <Section title="Top 10 Origin Stations">
        <DataTable headers={["Station", "Services", "Avg max delay (min)"]}>
          {topOriginStations.map((s) => (
            <tr key={s.station}>
              <td className="px-3 py-2 font-medium text-slate-800">
                {s.station}
              </td>
              <td className="px-3 py-2">{s.totalServices}</td>
              <td className="px-3 py-2">{s.averageMaxDelay}</td>
            </tr>
          ))}
        </DataTable>
        <Findings items={summaries.stations} />
      </Section>

      <Section title="Data Completeness">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {completeness.complete ? (
              <>
                <span className="h-2.5 w-2.5 rounded-full bg-green-500" />
                <span className="text-sm font-semibold text-green-700">
                  Complete
                </span>
              </>
            ) : (
              <>
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                <span className="text-sm font-semibold text-amber-700">
                  Incomplete / Unverified
                </span>
              </>
            )}
          </div>
          <span className="text-xs text-slate-500">
            {completeness.nodesQueried?.length || 0} of 3 nodes queried
          </span>
        </div>

        <p className="mt-2 text-sm text-slate-600">
          {completeness.complete
            ? "All 3 database nodes are online and consistent."
            : completeness.message}
        </p>

        {completeness.unavailableNodes?.length > 0 && (
          <p className="mt-2 text-sm text-amber-700">
            Unavailable nodes: {completeness.unavailableNodes.join(", ")}
          </p>
        )}
      </Section>
    </div>
  );
}