import { useEffect, useState } from "react";
import { Loader2, Plus, Search } from "lucide-react";
import type { CaseSummary, DefectsApi, DefectType, Status } from "./api";
import { ErrorNote, STATUS, StatusBadge, errorText, formatDate, inputCls, primaryBtn } from "./ui";

export default function CaseList({ api, types }: { api: DefectsApi; types: DefectType[] }) {
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [error, setError] = useState("");
  const [plant, setPlant] = useState<1 | 2>(() => (localStorage.getItem("isc_plant") === "2" ? 2 : 1));
  const [status, setStatus] = useState<Status | "open">("open");
  const [query, setQuery] = useState("");

  useEffect(() => {
    api.list().then(setCases).catch((e) => setError(errorText(e)));
  }, [api]);

  const names = Object.fromEntries(types.map((t) => [t.code, t.name]));
  const inPlant = (cases ?? []).filter((c) => c.plant === plant);
  const q = query.trim().toLowerCase();
  const shown = inPlant.filter(
    (c) =>
      (status === "open" ? c.status !== "closed" : c.status === status) &&
      [c.action_no, c.part_number, c.part_name, c.customer, ...c.defects.map((d) => names[d.code])]
        .join(" ").toLowerCase().includes(q)
  );

  const count = (k: Status | "open") => inPlant.filter((c) => (k === "open" ? c.status !== "closed" : c.status === k)).length;
  const tabs: { key: Status | "open"; label: string }[] = [
    { key: "open", label: "All open" },
    ...(Object.keys(STATUS) as Status[]).map((key) => ({ key, label: STATUS[key].label })),
  ];
  const scale = Math.max(...shown.map((c) => Math.max(c.baseline_pct, c.latest_pct ?? 0)), 1);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-5">
          <h2 className="text-3xl">Defect cases</h2>
          <div className="flex overflow-hidden rounded border border-ink" role="group" aria-label="Plant">
            {([1, 2] as const).map((p) => (
              <button
                key={p} aria-pressed={plant === p}
                onClick={() => { setPlant(p); localStorage.setItem("isc_plant", String(p)); }}
                className={`px-3.5 py-1.5 text-sm font-medium ${plant === p ? "bg-ink text-white" : "bg-white hover:bg-mist"}`}
              >
                Plant {p}
              </button>
            ))}
          </div>
        </div>
        <a href="#/cases/new" className={primaryBtn}><Plus className="h-4 w-4" />Report a defect</a>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}
      {!cases && !error && <Loader2 className="mx-auto h-6 w-6 animate-spin text-iron" aria-label="Loading" />}
      {cases && (
        <div className="rounded-md border border-neutral-300 bg-white">
          <div className="flex gap-1 overflow-x-auto border-b border-neutral-300 px-2" role="group" aria-label="Status">
            {tabs.map((t) => (
              <button
                key={t.key} aria-pressed={status === t.key} onClick={() => setStatus(t.key)}
                className={`-mb-px whitespace-nowrap border-b-4 px-3 pb-2.5 pt-3 text-sm ${status === t.key ? "border-brand font-semibold" : "border-transparent text-neutral-600 hover:text-ink"}`}
              >
                {t.label} <span className="ml-1 font-display tabular-nums text-neutral-600">{count(t.key)}</span>
              </button>
            ))}
          </div>
          <div className="relative p-3">
            <Search className="absolute left-6 top-[22px] h-4 w-4 text-iron" />
            <input aria-label="Search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search action number, part, customer or defect" className={`${inputCls} pl-9`} />
          </div>

          {shown.length === 0 ? (
            <p className="px-6 pb-12 pt-8 text-center text-sm text-neutral-600">
              {inPlant.length === 0 ? `No defects reported for Plant ${plant} yet. Report one to get its action number.` : q ? "No cases match this search." : "No cases at this stage."}
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-y border-neutral-300 bg-mist text-xs text-neutral-600">
                <tr>
                  <th className="px-4 py-2 font-medium">Case</th>
                  <th className="hidden px-4 py-2 font-medium md:table-cell">Defects</th>
                  <th className="px-4 py-2 font-medium">Rejection, start and latest</th>
                  <th className="hidden px-4 py-2 font-medium md:table-cell">Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.id} onClick={() => { location.hash = `#/cases/${c.id}`; }} className="cursor-pointer border-b border-neutral-200 align-top last:border-0 hover:bg-brand-tint">
                    <td className="px-4 py-3.5">
                      <a href={`#/cases/${c.id}`} onClick={(e) => e.stopPropagation()} className="whitespace-nowrap font-display text-base font-semibold underline-offset-4 hover:underline">{c.action_no}</a>
                      <p className="mt-0.5">{c.part_number}{c.part_name && <span className="text-neutral-600"> {c.part_name}</span>}</p>
                      <p className="text-xs text-neutral-600">{c.customer ? `${c.customer}, ` : ""}{formatDate(c.created_at)}</p>
                      <div className="mt-2 space-y-1.5 md:hidden">
                        <p className="text-xs">{c.defects.map((d) => names[d.code]).join(", ")}</p>
                        <StatusBadge status={c.status} />
                      </div>
                    </td>
                    <td className="hidden px-4 py-3.5 md:table-cell">{c.defects.map((d) => <p key={d.code}>{names[d.code]}</p>)}</td>
                    <td className="w-[40%] px-4 py-3.5 md:w-64"><MiniBars c={c} scale={scale} /></td>
                    <td className="hidden px-4 py-3.5 md:table-cell"><StatusBadge status={c.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

/** Starting and latest rejection on one scale for the whole list. */
function MiniBars({ c, scale }: { c: CaseSummary; scale: number }) {
  const bar = (pct: number, cls: string) => (
    <div className="flex items-center gap-2">
      <div className="h-2.5 flex-1"><div className={`h-full rounded-r ${cls}`} style={{ width: `${(100 * pct) / scale}%`, minWidth: 2 }} /></div>
      <span className="w-12 text-right font-display tabular-nums">{pct}%</span>
    </div>
  );
  return (
    <div>
      {bar(c.baseline_pct, "bg-neutral-300")}
      {c.latest_pct !== null && <div className="font-semibold">{bar(c.latest_pct, "bg-brand")}</div>}
      <p className="mt-0.5 text-xs text-neutral-600">{c.target_pct !== null ? `Target ${c.target_pct}%` : "No target set"}</p>
    </div>
  );
}
