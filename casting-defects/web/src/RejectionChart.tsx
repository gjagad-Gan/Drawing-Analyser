/** Total rejection % at the start and after each plan, against the target. Exact values are in the table beside it. */
export default function RejectionChart({ steps, target }: {
  steps: { label: string; pct: number; inspected: number }[]; target: number | null;
}) {
  const max = Math.max(...steps.map((s) => s.pct), target ?? 0) * 1.15 || 1;
  return (
    <figure className="w-full" aria-label={`Total rejection: ${steps.map((s) => `${s.label} ${s.pct}%`).join(", ")}${target === null ? "" : `. Target ${target}%`}`}>
      <div className="relative flex h-40 items-end gap-3 border-b border-neutral-400 pr-20">
        {steps.map((s, i) => (
          <div
            key={s.label} title={`${s.label}: ${s.pct}% of ${s.inspected.toLocaleString("en-IN")} castings`}
            className="flex h-full min-w-0 max-w-[88px] flex-1 flex-col items-center justify-end"
          >
            <span className={`relative z-10 mb-1 bg-white px-1 font-display tabular-nums ${i === steps.length - 1 ? "text-2xl font-bold leading-none" : "text-base text-neutral-600"}`}>{s.pct}%</span>
            <div
              className={`w-full max-w-[56px] flex-shrink-0 rounded-t ${i === steps.length - 1 ? "bg-brand" : "bg-neutral-300"}`}
              style={{ height: `${(s.pct / max) * 78}%`, minHeight: 2 }}
            />
          </div>
        ))}
        {target !== null && (
          <div className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-ink" style={{ bottom: `${(target / max) * 78}%` }}>
            <span className="absolute bottom-0.5 right-0 bg-white pl-1 text-xs font-medium">Target {target}%</span>
          </div>
        )}
      </div>
      <div className="flex gap-3 pr-20 pt-1.5 text-center text-xs text-neutral-600">
        {steps.map((s) => <span key={s.label} className="min-w-0 max-w-[88px] flex-1">{s.label}</span>)}
      </div>
    </figure>
  );
}
