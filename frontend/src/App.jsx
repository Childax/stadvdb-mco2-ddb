import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react";

const NODE_INFO = [
  {
    key: "node1",
    label: "Node 1",
    type: "Central Database",
    description: "Keeps every record.",
  },
  {
    key: "node2",
    label: "Node 2",
    type: "Fragment A",
    description: "Keeps one part of the records.",
  },
  {
    key: "node3",
    label: "Node 3",
    type: "Fragment B",
    description: "Keeps the other part of the records.",
  },
];

/*
  Test cases 1-7.
  Nothing in the current frontend runs these yet, so none are connected.
  When you have the real trigger functions, set `onRun` on the matching entry
  (example: onRun: runCase1). Without `onRun`, the button stays disabled and
  the case shows "Not connected yet".
  Titles and descriptions are placeholders. Change them to match your spec.
*/
const TEST_CASES = [
  {
    id: 1,
    title: "Reading at the same time",
    description: "Several nodes read the same record at once.",
    onRun: null,
  },
  {
    id: 2,
    title: "Reading while someone edits",
    description: "One node edits a record while others are reading it.",
    onRun: null,
  },
  {
    id: 3,
    title: "Editing at the same time",
    description: "Two nodes try to edit the same record together.",
    onRun: null,
  },
  {
    id: 4,
    title: "Main database goes down",
    description: "The central node stops responding.",
    onRun: null,
  },
  {
    id: 5,
    title: "A fragment node goes down",
    description: "Node 2 or Node 3 stops responding.",
    onRun: null,
  },
  {
    id: 6,
    title: "Catching up after a restart",
    description: "A node comes back and gets in sync again.",
    onRun: null,
  },
  {
    id: 7,
    title: "Copying changes across nodes",
    description: "A change on one node shows up on the others.",
    onRun: null,
  },
];

const VIEW_OPTIONS = [
  { key: "all", label: "All nodes" },
  { key: "node1", label: "Node 1" },
  { key: "node2", label: "Node 2" },
  { key: "node3", label: "Node 3" },
];

function formatDate(date) {
  if (!date) return "—";
  return new Date(`${date}T00:00:00`).toLocaleDateString();
}

// online: true = Online, false = Offline, undefined = Unknown
function StatusBadge({ online }) {
  if (online === true) {
    return (
      <span className="inline-flex items-center gap-1 text-sm font-medium text-green-700">
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
        Online
      </span>
    );
  }

  if (online === false) {
    return (
      <span className="inline-flex items-center gap-1 text-sm font-medium text-red-700">
        <XCircle className="h-4 w-4" aria-hidden="true" />
        Offline
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 text-sm font-medium text-slate-500">
      <HelpCircle className="h-4 w-4" aria-hidden="true" />
      Unknown
    </span>
  );
}

export default function App() {
  const [cluster, setCluster] = useState(null);
  const [services, setServices] = useState([]);
  const [selectedNode, setSelectedNode] = useState("all");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  async function loadDashboard() {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({ limit: "50" });

      if (selectedNode !== "all") {
        params.set("node", selectedNode);
      }

      if (appliedSearch.trim()) {
        params.set("search", appliedSearch.trim());
      }

      const [statusResponse, servicesResponse] = await Promise.all([
        fetch("/api/cluster/status"),
        fetch(`/api/services?${params.toString()}`),
      ]);

      if (!statusResponse.ok) {
        throw new Error("Could not retrieve cluster status.");
      }

      if (!servicesResponse.ok) {
        throw new Error("Could not retrieve database records.");
      }

      const statusData = await statusResponse.json();
      const servicesData = await servicesResponse.json();

      setCluster(statusData);
      setServices(servicesData.rows || []);
      setLastUpdated(new Date());
    } catch (err) {
      setError(err.message || "Unable to connect to the backend.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();

    const interval = setInterval(loadDashboard, 15000);

    return () => clearInterval(interval);
  }, [selectedNode, appliedSearch]);

  const onlineCount = cluster?.nodes?.filter((node) => node.online).length || 0;
  const offlineCount =
    cluster?.nodes?.filter((node) => !node.online).length || 0;

  // Summary sentence, based only on what the backend returned
  let health;
  if (!cluster) {
    health = {
      Icon: HelpCircle,
      title: error ? "Can't check the system" : "Checking the system...",
      text: error ? "The dashboard can't reach the backend." : "",
      tone: "border-slate-300 bg-white text-slate-800",
    };
  } else if (onlineCount === NODE_INFO.length && cluster.countConsistent) {
    health = {
      Icon: CheckCircle2,
      title: "Everything is working",
      text: "All 3 nodes are online and have matching record counts.",
      tone: "border-green-300 bg-green-50 text-green-900",
    };
  } else if (onlineCount === NODE_INFO.length) {
    health = {
      Icon: AlertTriangle,
      title: "Working, but check the record counts",
      text: "All 3 nodes are online, but their record counts don't match.",
      tone: "border-amber-300 bg-amber-50 text-amber-900",
    };
  } else if (onlineCount > 0) {
    health = {
      Icon: AlertTriangle,
      title: "Some nodes are down",
      text: "Part of the data may not be reachable right now.",
      tone: "border-amber-300 bg-amber-50 text-amber-900",
    };
  } else {
    health = {
      Icon: XCircle,
      title: "The system is down",
      text: "None of the nodes are responding.",
      tone: "border-red-300 bg-red-50 text-red-900",
    };
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <h1 className="text-lg font-semibold">
              Distributed Database Monitor
            </h1>
            <nav className="flex gap-4 text-sm text-slate-600">
              <a href="#nodes" className="hover:text-slate-900">
                Nodes
              </a>
              <a href="#tests" className="hover:text-slate-900">
                Test cases
              </a>
              <a href="#records" className="hover:text-slate-900">
                Records
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {lastUpdated && (
              <span className="hidden text-sm text-slate-500 sm:inline">
                Updated {lastUpdated.toLocaleTimeString()}
              </span>
            )}
            <button
              onClick={loadDashboard}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-10 px-5 py-8">
        {error && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            <p className="font-medium">{error}</p>
            <p className="mt-1">
              Check that the backend and database nodes are running.
            </p>
          </div>
        )}

        {/* Summary */}
        <section>
          <div
            className={`flex items-start gap-4 rounded-md border p-5 ${health.tone}`}
          >
            <health.Icon className="mt-1 h-7 w-7 shrink-0" aria-hidden="true" />
            <div className="flex-1">
              <p className="text-xl font-semibold">{health.title}</p>
              {health.text && <p className="mt-1 text-sm">{health.text}</p>}
            </div>
            {cluster && (
              <p className="shrink-0 text-right text-sm">
                <span className="block">{onlineCount} online</span>
                <span className="block">{offlineCount} offline</span>
              </p>
            )}
          </div>
        </section>

        {/* Nodes */}
        <section id="nodes" className="scroll-mt-20">
          <h2 className="text-lg font-semibold">Nodes</h2>
          <p className="mt-1 text-sm text-slate-600">
            The records are stored in three separate databases, called nodes.
          </p>

          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {NODE_INFO.map((info) => {
              const node = cluster?.nodes?.find(
                (item) => item.node === info.key,
              );

              return (
                <div
                  key={info.key}
                  className="rounded-md border border-slate-200 bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{info.label}</h3>
                      <p className="text-sm text-slate-600">{info.type}</p>
                    </div>
                    <StatusBadge online={node ? node.online : undefined} />
                  </div>

                  <p className="mt-3 text-sm text-slate-600">
                    {info.description}
                  </p>

                  <dl className="mt-4 space-y-1 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-slate-600">Records</dt>
                      <dd className="font-semibold">
                        {node?.rowCount?.toLocaleString() ?? "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">Response time</dt>
                      <dd className="font-semibold">
                        {node ? `${node.latencyMs} ms` : "—"}
                      </dd>
                    </div>
                  </dl>

                  {node?.error && (
                    <p className="mt-3 text-sm text-red-700">{node.error}</p>
                  )}
                </div>
              );
            })}
          </div>

          {cluster?.fragmentationRule && (
            <details className="mt-4 rounded-md border border-slate-200 bg-white p-4 text-sm">
              <summary className="cursor-pointer font-medium">
                How are records split between Node 2 and Node 3?
              </summary>
              <div className="mt-3 space-y-1 text-slate-700">
                <p>Records are split by: {cluster.fragmentationRule.column}</p>
                <p>Cutoff: {cluster.fragmentationRule.cutoff}</p>
                <p>Node 2: {cluster.fragmentationRule.node2}</p>
                <p>Node 3: {cluster.fragmentationRule.node3}</p>
              </div>
            </details>
          )}
        </section>

        {/* Test cases */}
        <section id="tests" className="scroll-mt-20">
          <h2 className="text-lg font-semibold">Test cases</h2>
          <p className="mt-1 text-sm text-slate-600">
            Seven situations that show how the system handles problems. Cases
            marked "Not connected yet" can't be run from here.
          </p>

          <ul className="mt-4 divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
            {TEST_CASES.map((testCase) => {
              const connected = typeof testCase.onRun === "function";

              return (
                <li
                  key={testCase.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                >
                  <span className="w-14 text-sm font-semibold text-slate-500">
                    Case {testCase.id}
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{testCase.title}</p>
                    <p className="text-sm text-slate-600">
                      {testCase.description}
                    </p>
                  </div>

                  <span className="text-sm text-slate-500">
                    {connected ? "Ready" : "Not connected yet"}
                  </span>

                  <button
                    type="button"
                    onClick={connected ? testCase.onRun : undefined}
                    disabled={!connected}
                    className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                  >
                    Run
                  </button>
                </li>
              );
            })}
          </ul>

          <p className="mt-3 text-sm text-slate-600">
            Results will show up here once a test case has been run.
          </p>
        </section>

        {/* Records */}
        <section id="records" className="scroll-mt-20">
          <h2 className="text-lg font-semibold">Records</h2>
          <p className="mt-1 text-sm text-slate-600">
            Each row is one train service. Pick a node to see what it stores.
          </p>

          <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div
              role="group"
              aria-label="Choose which node to view"
              className="inline-flex self-start overflow-hidden rounded-md border border-slate-300 bg-white text-sm"
            >
              {VIEW_OPTIONS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setSelectedNode(option.key)}
                  aria-pressed={selectedNode === option.key}
                  className={`px-4 py-2 font-medium ${
                    selectedNode === option.key
                      ? "bg-slate-900 text-white"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                setAppliedSearch(search);
              }}
              className="flex flex-1 gap-2 md:max-w-md"
            >
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by ID, station, or type"
                  aria-label="Search records"
                  className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-slate-500"
                />
              </div>
              <button
                type="submit"
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
              >
                Search
              </button>
            </form>
          </div>

          <div className="mt-4 overflow-x-auto rounded-md border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Service ID</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Service type</th>
                  <th className="px-4 py-3 font-medium">Origin station</th>
                  <th className="px-4 py-3 font-medium">Max delay</th>
                  <th className="px-4 py-3 font-medium">Cancelled</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {services.map((service) => (
                  <tr key={service.service_id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-4 py-3 font-medium">
                      {service.service_id}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {formatDate(service.service_date)}
                    </td>
                    <td className="px-4 py-3">{service.service_type}</td>
                    <td className="px-4 py-3">{service.origin_station}</td>
                    <td className="px-4 py-3">{service.max_delay}</td>
                    <td className="px-4 py-3">
                      {Number(service.is_cancelled) === 1 ? (
                        <span className="font-medium text-red-700">Yes</span>
                      ) : (
                        "No"
                      )}
                    </td>
                  </tr>
                ))}

                {!loading && services.length === 0 && (
                  <tr>
                    <td
                      colSpan="6"
                      className="px-4 py-10 text-center text-slate-600"
                    >
                      No records found. Try a different search or another node.
                    </td>
                  </tr>
                )}

                {loading && services.length === 0 && (
                  <tr>
                    <td
                      colSpan="6"
                      className="px-4 py-10 text-center text-slate-600"
                    >
                      Loading records...
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-sm text-slate-600">
            Showing {services.length} records (up to 50 at a time)
          </p>
        </section>
      </div>
    </main>
  );
}
