import type { ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import type { Status } from "./api";

export const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-isc-blue focus:outline-none focus:ring-2 focus:ring-isc-blue/20 disabled:bg-slate-100 disabled:text-slate-500";
export const primaryBtn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-isc-navy px-4 py-2 text-sm font-semibold text-white transition hover:bg-isc-blue disabled:cursor-not-allowed disabled:opacity-50";
export const plainBtn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

export const STATUS: Record<Status, { label: string; cls: string }> = {
  data_collection: { label: "Collecting data", cls: "bg-slate-200 text-slate-700" },
  action_planned: { label: "Plan in progress", cls: "bg-isc-light text-isc-blue" },
  action_required: { label: "Further action needed", cls: "bg-orange-100 text-orange-800" },
  verified: { label: "Ready to close", cls: "bg-green-100 text-green-800" },
  closed: { label: "Closed", cls: "bg-slate-700 text-white" },
};

export function StatusBadge({ status }: { status: Status }) {
  const s = STATUS[status];
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${s.cls}`}>{s.label}</span>;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
      <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5">
        <h3 className="font-bold text-isc-navy">{title}</h3>
        {aside}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");
