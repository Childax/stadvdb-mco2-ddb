import { FileBarChart } from "lucide-react";

export default function ReportsPage() {
  return (
    <>
      <section>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Reports
        </h1>

        <p className="mt-2 text-sm text-slate-500">
          Explore summaries and patterns in the train service data.
        </p>
      </section>

      <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-purple-50 text-purple-600">
          <FileBarChart size={27} />
        </div>

        <h2 className="mt-4 text-lg font-bold text-slate-800">
          Reports are coming next
        </h2>

        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
          We’ll add useful summaries such as services by month, cancellation
          rates, service types, and station delays once the report queries are
          ready.
        </p>
      </div>
    </>
  );
}
