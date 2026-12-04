import { useEffect, useState } from "react";

const NODE_INFO = [
  { key: "node1", label: "Node 1", type: "Central Database" },
  { key: "node2", label: "Node 2", type: "Fragment A" },
  { key: "node3", label: "Node 3", type: "Fragment B" },
];

function formatDate(date) {
  if (!date) return "—";
  return new Date(`${date}T00:00:00`).toLocaleDateString();
}

function StatusBadge({ online }) {
  return (
    <span
      className={`rounded-full px-3 py-1 text-xs font-semibold ${
        online ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
      }`}
    >
      {online ? "● Online" : "● Offline"}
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

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <div>
            <p className="text-sm font-semibold text-indigo-600">
              STADVDB MCO2
            </p>
            <h1 className="text-2xl font-bold">Distributed Database Monitor</h1>
          </div>

          <button
            onClick={loadDashboard}
            disabled={loading}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {loading ? "Refreshing..." : "↻ Refresh"}
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
            <p className="mt-1 text-xs">
              Make sure the backend and database nodes are running.
            </p>
          </div>
        )}

        {/* Cluster Overview */}
        <section>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold">Cluster Overview</h2>
              <p className="text-sm text-slate-500">
                Live status of the distributed database nodes
              </p>
            </div>

            {cluster && (
              <span className="text-sm text-slate-500">
                {onlineCount}/3 nodes online
              </span>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {NODE_INFO.map((info) => {
              const node = cluster?.nodes?.find(
                (item) => item.node === info.key,
              );

              return (
                <div
                  key={info.key}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-bold">{info.label}</h3>
                      <p className="text-sm text-slate-500">{info.type}</p>
                    </div>

                    {node && <StatusBadge online={node.online} />}
                  </div>

                  <div className="mt-6 grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs text-slate-500">Total Records</p>
                      <p className="mt-1 text-2xl font-bold">
                        {node?.rowCount?.toLocaleString() ?? "—"}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Latency</p>
                      <p className="mt-1 text-2xl font-bold">
                        {node ? `${node.latencyMs} ms` : "—"}
                      </p>
                    </div>
                  </div>

                  {node?.error && (
                    <p className="mt-3 text-xs text-red-600">{node.error}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Consistency */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-bold">Cluster Consistency</h2>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span
              className={`rounded-full px-3 py-1 text-sm font-semibold ${
                cluster?.countConsistent
                  ? "bg-green-100 text-green-700"
                  : "bg-amber-100 text-amber-700"
              }`}
            >
              {cluster
                ? cluster.countConsistent
                  ? "Record counts consistent"
                  : "Record counts inconsistent or a node is offline"
                : "Checking cluster..."}
            </span>

            {lastUpdated && (
              <span className="text-xs text-slate-500">
                Last updated: {lastUpdated.toLocaleTimeString()}
              </span>
            )}
          </div>

          {cluster?.fragmentationRule && (
            <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm">
              <p className="font-semibold">Fragmentation Rule</p>
              <p className="mt-2 text-slate-600">
                Column: {cluster.fragmentationRule.column}
              </p>
              <p className="text-slate-600">
                Cutoff: {cluster.fragmentationRule.cutoff}
              </p>
              <p className="mt-2 text-slate-600">
                Node 2: {cluster.fragmentationRule.node2}
              </p>
              <p className="text-slate-600">
                Node 3: {cluster.fragmentationRule.node3}
              </p>
            </div>
          )}
        </section>

        {/* Database Records */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 p-5">
            <h2 className="font-bold">Database Records</h2>
            <p className="mt-1 text-sm text-slate-500">
              Inspect train service records across the distributed database.
            </p>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                setAppliedSearch(search);
              }}
              className="mt-4 flex flex-col gap-3 sm:flex-row"
            >
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search service ID, station, or service type..."
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-4 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />

              <select
                value={selectedNode}
                onChange={(event) => setSelectedNode(event.target.value)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm outline-none focus:border-indigo-500"
              >
                <option value="all">All Nodes (Distributed View)</option>
                <option value="node1">Node 1 - Central</option>
                <option value="node2">Node 2 - Fragment A</option>
                <option value="node3">Node 3 - Fragment B</option>
              </select>

              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-700"
              >
                Search
              </button>
            </form>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Service ID</th>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Service Type</th>
                  <th className="px-5 py-3">Origin Station</th>
                  <th className="px-5 py-3">Max Delay</th>
                  <th className="px-5 py-3">Cancelled</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {services.map((service) => (
                  <tr key={service.service_id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-5 py-4 font-medium">
                      {service.service_id}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4">
                      {formatDate(service.service_date)}
                    </td>
                    <td className="px-5 py-4">{service.service_type}</td>
                    <td className="px-5 py-4">{service.origin_station}</td>
                    <td className="px-5 py-4">{service.max_delay}</td>
                    <td className="px-5 py-4">
                      {Number(service.is_cancelled) === 1 ? "Yes" : "No"}
                    </td>
                  </tr>
                ))}

                {!loading && services.length === 0 && (
                  <tr>
                    <td
                      colSpan="6"
                      className="px-5 py-10 text-center text-slate-500"
                    >
                      No records found.
                    </td>
                  </tr>
                )}

                {loading && services.length === 0 && (
                  <tr>
                    <td
                      colSpan="6"
                      className="px-5 py-10 text-center text-slate-500"
                    >
                      Loading database records...
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
            Showing {services.length} records (maximum 50 per request)
          </div>
        </section>
      </div>
    </main>
  );
}
