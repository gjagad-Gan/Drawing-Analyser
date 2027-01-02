import { Check } from "lucide-react";
import type { CaseDetail } from "./api";

/** The five steps from report to closure, with the one that needs attention now. */
export default function Steps({ c }: { c: CaseDetail }) {
  const last = c.cycles[c.cycles.length - 1];
  const planNo = c.status === "action_required" ? c.cycles.length + 1 : Math.max(c.cycles.length, 1);
  const started = !!last?.actions.some((a) => a.status === "done");
  const current =
    c.status === "data_collection" ? (c.plan_running ? 1 : 0)
    : c.status === "action_required" ? 1
    : c.status === "action_planned" ? (started ? 3 : 2)
    : c.status === "verified" ? 4 : 5;
  const steps = [
    { label: "Supply the data", to: "data" },
    { label: planNo > 1 ? `Get plan ${planNo}` : "Get the action plan", to: current === 1 ? "next" : "plan" },
    { label: "Carry out the actions", to: "plan" },
    { label: "Record the result", to: "result" },
    { label: "Close the case", to: "next" },
  ];
  const go = (id: string) => document.getElementById(id)?.scrollIntoView();

  return (
    <nav aria-label="Steps to closure">
      <p className="mb-2 text-sm font-medium lg:hidden">{current < 5 ? `Step ${current + 1} of 5: ${steps[current].label}` : "All steps complete"}</p>
      <ol className="flex gap-1 lg:block">
        {steps.map((s, i) => {
          const done = i < current;
          const now = i === current;
          return (
            <li key={i} className="flex-1" aria-current={now ? "step" : undefined}>
              <div className={`h-1.5 rounded-sm lg:hidden ${now ? "bg-brand" : done ? "bg-ink" : "bg-neutral-300"}`} />
              <button
                onClick={() => go(s.to)} disabled={i > current}
                className={`hidden w-full items-center gap-3 border-l-4 py-2.5 pl-3 text-left text-sm lg:flex ${
                  now ? "border-brand bg-white font-semibold" : done ? "border-ink hover:bg-white" : "border-neutral-300 text-neutral-500"}`}
              >
                <span className="w-4 flex-shrink-0 font-display tabular-nums">{done ? <Check className="h-4 w-4" aria-label="Done" /> : i + 1}</span>
                {s.label}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
