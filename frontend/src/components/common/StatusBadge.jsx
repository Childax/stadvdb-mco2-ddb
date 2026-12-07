import { CheckCircle2, XCircle, CircleHelp } from "lucide-react";

export default function StatusBadge({ online }) {
  if (online === true) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700">
        <CheckCircle2 size={14} /> Online
      </span>
    );
  }

  if (online === false) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
        <XCircle size={14} /> Offline
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500">
      <CircleHelp size={14} /> Unknown
    </span>
  );
}
