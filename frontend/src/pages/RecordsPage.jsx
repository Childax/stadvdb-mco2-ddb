import { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { getReports } from "../api/reports";
import { formatDate } from "../utils/dateUtils";

const STATION_OPTIONS = [5, 10, 20];

const num = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString());
const mins = (n) => `${num(n)} min`;
const pct = (n) => `${Number(n).toFixed(1)}%`;

function monthLabel(key) {
  const d = new Date(`${key}-01T00:00:00`);
  return Number.isNaN(d.getTime())
    ? key
    : d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

const NODE_LABEL = { node1: "Node 1", node2: "Node 2", node3: "Node 3" };

// ---------- plain-text export ----------
function textTable(headers, rows) {
  const widths = headers.map((h, i) =>
    Math.max(String(h).length, ...rows.map((r) => String(r[i]).length)),
  );
  const line = (cells) =>
    cells
      .map((c, i) => (i === 0 ? String(c).padEnd(widths[i]) : String(c).padStart(widths[i])))
      .join("  ");
  return [line(headers), widths.map((w) => "-".repeat(w)).join("  "), ...rows.map(line)].join("\n");
}

function reportToText(r) {
  const statRow = (label, s) => [label, num(s.services), mins(s.avgDelay), mins(s.maxDelay), num(s.cancelled), pct(s.cancelRate)];
  const statHeaders = ["Services", "Avg delay", "Max delay", "Cancelled", "Cancel rate"];
  const source =
    r.source === "node1"
      ? "Node 1 (central)"
      : `Node 2 + Node 3 combined (Node 1 unavailable)${r.degraded ? " - PARTIAL DATA" : ""}`;

  return [
    "TRAIN SERVICES - REPORTS",
    `Generated: ${new Date(r.generatedAt).toLocaleString()}`,
    `Source:    ${source}`,
    "",
    "1. OVERALL SUMMARY",
    textTable(
      ["Period", ...statHeaders],
      [statRow(`${formatDate(r.summary.firstDate)} - ${formatDate(r.summary.lastDate)}`, r.summary)],
    ),
    "",
    "2. DELAYS AND CANCELLATIONS BY SERVICE TYPE",
    textTable(["Service type", ...statHeaders], r.byServiceType.map((t) => statRow(t.key, t))),
    "",
    `3. TOP ${r.topStations.length} ORIGIN STATIONS (of ${num(r.stationCount)})`,
    textTable(
      ["#", "Station", ...statHeaders],
      r.topStations.map((s, i) => [i + 1, ...statRow(s.key, s)]),
    ),
    "",
    "4. MONTHLY SUMMARY",
    textTable(
      ["Month", "Stored on", ...statHeaders],
      r.monthly.map((m) => {
        const [label, ...rest] = statRow(monthLabel(m.key), m);
        return [label, NODE_LABEL[m.fragment], ...rest];
      }),
    ),
    "",
    "5. DATA DISTRIBUTION CHECK",
    textTable(
      ["Node", "Status", "Rows", "Holds", "Misplaced", "Pending logs"],
      r.distribution.nodes.map((n) => [
        NODE_LABEL[n.node] || n.node,
        n.online ? "Online" : "Offline",
        num(n.rowCount),
        n.rule,
        num(n.misplacedRows),
        num(n.pendingLogs),
      ]),
    ),
    `Node 1 rows = Node 2 + Node 3: ${
      r.distribution.allOnline ? (r.distribution.countConsistent ? "YES" : "NO") : "cannot check (a node is offline)"
    }`,
    "",
  ].join("\n");
}

function downloadText(report) {
  const blob = new Blob([reportToText(report)], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `train-reports-${report.generatedAt.slice(0, 10)}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------- UI pieces ----------
function Card({ label, value, hint }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase text-slate-400">{label}</p>
      <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

function Section({ title, description, children, right }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-bold text-slate-800">{title}</h2>
          {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
        </div>
        {right}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

function StatsTable({ firstHeader, rows, extraHeader, extraCell, numbered }) {
  return (
    <table className="w-full min-w-[640px] text-left text-sm">
      <thead className="text-xs uppercase text-slate-400">
        <tr>
          {numbered && <th className="py-3 pr-4">#</th>}
          <th className="py-3 pr-4">{firstHeader}</th>
          {extraHeader && <th className="py-3 pr-4">{extraHeader}</th>}
          <th className="py-3 pr-4 text-right">Services</th>
          <th className="py-3 pr-4 text-right">Avg delay</th>
          <th className="py-3 pr-4 text-right">Max delay</th>
          <th className="py-3 pr-4 text-right">Cancelled</th>
          <th className="py-3 text-right">Cancel rate</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((r, i) => (
          <tr key={r.key} className="hover:bg-slate-50/70">
            {numbered && <td className="py-3 pr-4 text-slate-400">{i + 1}</td>}
            <td className="py-3 pr-4 font-medium text-slate-700">{r.label ?? r.key}</td>
            {extraHeader && <td className="py-3 pr-4">{extraCell(r)}</td>}
            <td className="py-3 pr-4 text-right">{num(r.services)}</td>
            <td className="py-3 pr-4 text-right">{mins(r.avgDelay)}</td>
            <td className="py-3 pr-4 text-right">{mins(r.maxDelay)}</td>
            <td className="py-3 pr-4 text-right">{num(r.cancelled)}</td>
            <td className="py-3 text-right">{pct(r.cancelRate)}</td>
          </tr>
        ))}
        {rows.length === 0 && (
          <tr>
            <td colSpan="8" className="py-8 text-center text-slate-400">
              No data.
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

const pill = (ok, yes, no) => (
  <span
    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
      ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"
    }`}
  >
    {ok ? yes : no}
  </span>
);

// ---------- page ----------
export default function ReportsPage() {
  const [stations, setStations] = useState(10);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setReport(await getReports({ stations }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [stations]);

  useEffect(() => {
    load();
  }, [load]);

  const r = report;
  const dist = r?.distribution;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports</h1>
          {r && (
            <p className="mt-1 text-sm text-slate-500">
              Generated {new Date(r.generatedAt).toLocaleString()} · Source:{" "}
              {r.source === "node1" ? "Node 1 (central)" : "Node 2 + Node 3 combined"}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          <button
            onClick={() => r && downloadText(r)}
            disabled={!r || loading}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Download size={16} /> Download .txt
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {error}
        </p>
      )}
      {r?.source === "fragments" && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Node 1 (central) is unavailable, so these reports were built by combining Node 2 and
          Node 3.
          {r.degraded && " One fragment is also unreachable, so some records are missing."}
        </p>
      )}

      {loading && !r && (
        <p className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-400">
          Generating reports...
        </p>
      )}

      {r && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card
              label="Total services"
              value={num(r.summary.services)}
              hint={`${formatDate(r.summary.firstDate)} – ${formatDate(r.summary.lastDate)}`}
            />
            <Card label="Average delay" value={mins(r.summary.avgDelay)} hint={`Longest: ${mins(r.summary.maxDelay)}`} />
            <Card label="Cancelled" value={num(r.summary.cancelled)} hint={`${pct(r.summary.cancelRate)} of services`} />
            <Card label="Origin stations" value={num(r.stationCount)} hint={`${num(r.byServiceType.length)} service types`} />
          </div>

          <Section
            title="Delays and cancellations by service type"
            description="Every service type, from most to fewest services."
          >
            <StatsTable firstHeader="Service type" rows={r.byServiceType} />
          </Section>

          <Section
            title="Top origin stations"
            description={`The busiest stations by number of services departing from them (out of ${num(r.stationCount)}).`}
            right={
              <select
                value={stations}
                onChange={(e) => setStations(Number(e.target.value))}
                aria-label="Number of stations"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              >
                {STATION_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    Top {n}
                  </option>
                ))}
              </select>
            }
          >
            <StatsTable firstHeader="Station" rows={r.topStations} numbered />
          </Section>

          <Section
            title="Monthly summary"
            description={`Services per month. Months before ${formatDate(dist.cutoff)} are stored on Node 2; the rest on Node 3. Node 1 holds all of them.`}
          >
            <StatsTable
              firstHeader="Month"
              rows={r.monthly.map((m) => ({ ...m, label: monthLabel(m.key) }))}
              extraHeader="Stored on"
              extraCell={(m) => (
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                  {NODE_LABEL[m.fragment]}
                </span>
              )}
            />
          </Section>

          <Section
            title="Data distribution check"
            description="Checks that the fragments are correct and that Node 1 holds exactly the rows of Node 2 and Node 3 together."
            right={
              dist.allOnline
                ? pill(dist.countConsistent, "Node 1 = Node 2 + Node 3", "Counts do not match")
                : pill(false, "", "A node is offline")
            }
          >
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-xs uppercase text-slate-400">
                <tr>
                  <th className="py-3 pr-4">Node</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Holds</th>
                  <th className="py-3 pr-4 text-right">Rows</th>
                  <th className="py-3 pr-4 text-right">Misplaced rows</th>
                  <th className="py-3 text-right">Pending recovery logs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dist.nodes.map((n) => (
                  <tr key={n.node}>
                    <td className="py-3 pr-4 font-medium text-slate-700">{NODE_LABEL[n.node] || n.node}</td>
                    <td className="py-3 pr-4">{pill(n.online, "Online", "Offline")}</td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-500">{n.rule}</td>
                    <td className="py-3 pr-4 text-right">{num(n.rowCount)}</td>
                    <td className="py-3 pr-4 text-right">{num(n.misplacedRows)}</td>
                    <td className="py-3 text-right">{num(n.pendingLogs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        </>
      )}
    </>
  );
}