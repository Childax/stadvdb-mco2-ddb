const JSON_HEADERS = { "Content-Type": "application/json" };

async function request(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

export function listServices({ search = "", limit = 20, offset = 0 } = {}) {
  const params = new URLSearchParams({ limit, offset });
  if (search.trim()) params.set("search", search.trim());
  return request(`/api/services?${params}`);
}

export const createService = (data, isolationLevel) =>
  request("/api/services", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ ...data, isolationLevel }),
  });

export const updateService = (id, data, isolationLevel) =>
  request(`/api/services/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify({ ...data, isolationLevel }),
  });

export const deleteService = (id, isolationLevel) =>
  request(
    `/api/services/${encodeURIComponent(id)}?${new URLSearchParams({ isolationLevel })}`,
    { method: "DELETE" },
  );

// true if some node was down and the write is waiting to sync
export const wasQueued = (result) =>
  (result.queuedForRecovery?.length || 0) > 0;

// ==========================================
// REPORTS API FUNCTIONS
// ==========================================

// 1. FETCH REPORT DATA
// 2. PROCESS API RESPONSE
// 3. ERROR HANDLING
export async function getReport() {
  let res;
  try {
    res = await fetch("/api/services/reports");
  } catch {
    // Network failure or backend not running
    throw new Error("Cannot reach the server. Check that the backend is running.");
  }

  const data = await res.json().catch(() => null);

  // Unsuccessful responses (500, 503, ...). 206 counts as ok, so partial reports pass.
  if (!res.ok) {
    throw new Error(data?.error || `Failed to load report (status ${res.status}).`);
  }

  if (!data || !data.overview) {
    throw new Error("The server returned an empty or invalid report.");
  }

  const completeness = data.completeness || { complete: false };

  return {
    generatedAt: data.generatedAt || null,
    overview: data.overview,
    trainTypeBreakdown: data.trainTypeBreakdown || [],
    topOriginStations: data.topOriginStations || [],
    weightedAverageDelayTopStations: data.weightedAverageDelayTopStations ?? null,
    charts: data.charts || {},
    summaries: data.summaries || {},
    completeness,
    isPartial: res.status === 206 || completeness.complete === false,
  };
}
