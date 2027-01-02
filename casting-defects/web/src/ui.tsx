import type { ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import type { Status } from "./api";

export const inputCls =
  "w-full rounded border border-neutral-400 bg-white px-3 py-2 text-sm placeholder:text-neutral-500 focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink disabled:bg-neutral-100";
export const primaryBtn =
  "inline-flex items-center justify-center gap-2 rounded bg-brand px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-500";
export const plainBtn =
  "inline-flex items-center justify-center gap-1.5 rounded border border-neutral-400 bg-white px-3 py-2 text-sm font-medium transition-colors hover:border-ink hover:bg-mist disabled:cursor-not-allowed disabled:opacity-50";
export const linkCls = "font-medium text-brand-text underline-offset-4 hover:underline";

export const STATUS: Record<Status, { label: string; cls: string }> = {
  data_collection: { label: "Collecting data", cls: "bg-neutral-200 text-ink" },
  action_planned: { label: "Plan in progress", cls: "bg-white text-ink ring-1 ring-inset ring-iron" },
  action_required: { label: "Further action needed", cls: "bg-brand text-ink" },
  verified: { label: "Ready to close", cls: "bg-green-100 text-green-900" },
  closed: { label: "Closed", cls: "bg-ink text-white" },
};

export function StatusBadge({ status }: { status: Status }) {
  const s = STATUS[status];
  return <span className={`whitespace-nowrap rounded px-2 py-1 text-xs font-semibold ${s.cls}`}>{s.label}</span>;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
      <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-neutral-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-neutral-500">{hint}</span>}
    </label>
  );
}

export function Card({ id, title, aside, children }: { id?: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 rounded-md border border-neutral-300 bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 pt-4 sm:px-6 sm:pt-5">
        <h3 className="text-xl">{title}</h3>
        {aside}
      </div>
      <div className="p-4 pt-3 sm:p-6 sm:pt-4">{children}</div>
    </section>
  );
}

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");
