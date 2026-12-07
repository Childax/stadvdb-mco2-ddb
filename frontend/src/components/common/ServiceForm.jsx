import { useState } from "react";
import { X } from "lucide-react";
import { EMPTY_FORM } from "../../constants";
import { getDateInputValue } from "../../utils/dateUtils";

export default function ServiceForm({ initialData, onClose, onSave, saving }) {
  const [form, setForm] = useState(() =>
    initialData
      ? {
          service_date: getDateInputValue(initialData.service_date),
          service_type: initialData.service_type || "",
          origin_station: initialData.origin_station || "",
          max_delay: String(initialData.max_delay ?? 0),
          is_cancelled: String(Number(initialData.is_cancelled) === 1 ? 1 : 0),
        }
      : EMPTY_FORM,
  );

  const [formError, setFormError] = useState("");

  function updateField(event) {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");

    if (
      !form.service_date ||
      !form.service_type.trim() ||
      !form.origin_station.trim()
    ) {
      setFormError(
        "Please complete the date, service type, and origin station.",
      );
      return;
    }

    if (
      !Number.isInteger(Number(form.max_delay)) ||
      Number(form.max_delay) < 0
    ) {
      setFormError("Maximum delay must be a non-negative whole number.");
      return;
    }

    try {
      await onSave({
        service_date: form.service_date,
        service_type: form.service_type.trim(),
        origin_station: form.origin_station.trim(),
        max_delay: Number(form.max_delay),
        is_cancelled: Number(form.is_cancelled),
      });
    } catch (error) {
      setFormError(error.message || "Could not save this record.");
    }
  }

  const inputClass =
    "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4">
      <div className="my-auto w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {initialData ? "Edit train service" : "Add a train service"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {initialData
                ? "Update the information for this record."
                : "Enter the details of the new train service."}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close form"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="text-sm font-medium text-slate-700">
              Service date *
            </label>
            <input
              type="date"
              name="service_date"
              value={form.service_date}
              onChange={updateField}
              className={inputClass}
              required
            />
            <p className="mt-1 text-xs text-slate-400">
              The system automatically chooses the correct storage node based on
              this date.
            </p>
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700">
              Service type *
            </label>
            <input
              name="service_type"
              value={form.service_type}
              onChange={updateField}
              placeholder="e.g. Intercity"
              className={inputClass}
              maxLength={50}
              required
            />
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700">
              Origin station *
            </label>
            <input
              name="origin_station"
              value={form.origin_station}
              onChange={updateField}
              placeholder="Enter station name"
              className={inputClass}
              maxLength={100}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium text-slate-700">
                Maximum delay (minutes)
              </label>
              <input
                type="number"
                name="max_delay"
                min="0"
                step="1"
                value={form.max_delay}
                onChange={updateField}
                className={inputClass}
              />
            </div>

            <div>
              <label className="text-sm font-medium text-slate-700">
                Cancelled?
              </label>
              <select
                name="is_cancelled"
                value={form.is_cancelled}
                onChange={updateField}
                className={inputClass}
              >
                <option value="0">No</option>
                <option value="1">Yes</option>
              </select>
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-xl bg-red-50 p-3 text-sm text-red-700"
            >
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving
                ? "Saving..."
                : initialData
                  ? "Save changes"
                  : "Add record"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
