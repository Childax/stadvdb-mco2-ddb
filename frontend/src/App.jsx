import { useState } from "react";
import {
  LayoutDashboard,
  List,
  TrainFront,
  CheckCircle2,
  X,
} from "lucide-react";
import DashboardPage from "./pages/DashboardPage";
import RecordsPage from "./pages/RecordsPage";

const NAV = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "records", label: "Train Records", icon: List },
];

export default function App() {
  const [page, setPage] = useState("dashboard");
  const [notice, setNotice] = useState("");

  function notify(message) {
    setNotice(message);
    setTimeout(() => setNotice(""), 4000);
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <aside className="fixed inset-y-0 left-0 hidden w-60 border-r border-slate-200 bg-white lg:block">
        <div className="flex items-center gap-3 px-6 py-6">
          <div className="rounded-xl bg-blue-600 p-2.5 text-white">
            <TrainFront size={22} />
          </div>
          <h1 className="font-bold text-slate-900">Train Services</h1>
        </div>
        <nav className="space-y-1 px-3">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setPage(id)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium ${
                page === id
                  ? "bg-blue-50 text-blue-700"
                  : "text-slate-500 hover:bg-slate-50"
              }`}
            >
              <Icon size={18} /> {label}
            </button>
          ))}
        </nav>
      </aside>

      <div className="lg:pl-60">
        <nav className="flex gap-2 border-b border-slate-200 bg-white p-3 lg:hidden">
          {NAV.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setPage(id)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                page === id ? "bg-blue-50 text-blue-700" : "text-slate-500"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <main className="mx-auto max-w-6xl space-y-5 px-5 py-7 sm:px-8">
          {notice && (
            <div
              role="status"
              className="flex items-center justify-between rounded-xl border border-green-200 bg-green-50 p-3.5 text-sm text-green-800"
            >
              <span className="flex items-center gap-2">
                <CheckCircle2 size={18} /> {notice}
              </span>
              <button onClick={() => setNotice("")} aria-label="Dismiss">
                <X size={16} />
              </button>
            </div>
          )}
          {page === "dashboard" && (
            <DashboardPage goToRecords={() => setPage("records")} />
          )}
          {page === "records" && <RecordsPage notify={notify} />}
        </main>
      </div>
    </div>
  );
}

// ==========================================
// APPLICATION NAVIGATION
// ==========================================

// 1. IMPORT REPORTS PAGE
// Import ReportsPage component.

// 2. SIDEBAR NAVIGATION
// Add Reports navigation item.
// Use the existing navigation style.

// 3. PAGE ROUTING
// Connect Reports navigation to ReportsPage.

// 4. PRESERVE EXISTING FUNCTIONALITY
// Keep Dashboard.
// Keep Train Records.
// Preserve existing navigation and routes.