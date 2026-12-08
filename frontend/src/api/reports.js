export async function getReports({ stations = 10 } = {}) {
  const res = await fetch(`/api/reports?${new URLSearchParams({ stations })}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not load the reports.");
  return data;
}