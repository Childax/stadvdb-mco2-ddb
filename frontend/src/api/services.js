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
// Send GET request to /api/services/reports.

// 2. PROCESS API RESPONSE
// Return operational overview.
// Return train type breakdown.
// Return top 10 origin stations.
// Return chart data.
// Return written summaries.

// 3. ERROR HANDLING
// Handle unsuccessful API responses.
// Handle unavailable backend.
// Return errors to Reports Page.
