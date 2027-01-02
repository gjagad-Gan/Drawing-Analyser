import { useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Search } from "lucide-react";
import { defectsApi, type CaseSummary, type DefectType, type Status } from "./api";
import NewCaseForm from "./NewCaseForm";
import CaseView from "./CaseView";
import { ErrorNote, STATUS, StatusBadge, errorText, formatDate, inputCls, primaryBtn } from "./ui";

/** Routes: #/defects, #/defects/new, #/defects/<id> */
export default function DefectsPage({ apiKey, hash }: { apiKey: string; hash: string }) {
  const api = useMemo(() => defectsApi(apiKey), [apiKey]);
  const [types, setTypes] = useState<DefectType[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    api.types().then(setTypes).catch((e) => setError(errorText(e)));
  }, [api]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!types) return <Loader2 className="mx-auto mt-16 h-6 w-6 animate-spin text-isc-blue" aria-label="Loading" />;

  const route = hash.split("/")[2] ?? "";
  if (route === "new") return <NewCaseForm api={api} types={types} />;
  if (/^\d+$/.test(route)) return <CaseView key={route} api={api} types={types} id={Number(route)} />;
  return <CaseList api={api} types={types} />;
}

function CaseList({ api, types }: { api: ReturnType<typeof defectsApi>; types: DefectType[] }) {
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [error, setError] = useState("");
  const [plant, setPlant] = useState<1 | 2>(() => (localStorage.getItem("isc_plant") === "2" ? 2 : 1));
  const [status, setStatus] = useState<Status | "open" | "all">("open");
  const [query, setQuery] = useState("");

  useEffect(() => {
    api.list().then(setCases).catch((e) => setError(errorText(e)));
  }, [api]);

  const names = Object.fromEntries(types.map((t) => [t.code, t.name]));
  const inPlant = (cases ?? []).filter((c) => c.plant === plant);
  const q = query.trim().toLowerCase();
  const shown = inPlant.filter(
    (c) =>
      (status === "all" || (status === "open" ? c.status !== "closed" : c.status === status)) &&
      [c.action_no, c.part_number, c.part_name, c.customer, ...c.defects.map((d) => names[d.code])]
        .join(" ").toLowerCase().includes(q)
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-isc-navy">Casting defects</h2>
        <a href="#/defects/new" className={primaryBtn}><Plus className="h-4 w-4" />Report a defect</a>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Plant">
          {([1, 2] as const).map((p) => (
            <button
              key={p}
              aria-pressed={plant === p}
              onClick={() => { setPlant(p); localStorage.setItem("isc_plant", String(p)); }}
              className={`px-4 py-2 text-sm font-medium ${plant === p ? "bg-isc-navy text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
            >
              Plant {p}
            </button>
          ))}
        </div>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className={`${inputCls} !w-auto`}>
          <option value="open">All open</option>
          {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
          <option value="all">All, including closed</option>
        </select>
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input aria-label="Search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Action number, part, customer or defect" className={`${inputCls} pl-9`} />
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}
      {!cases && !error && <Loader2 className="mx-auto h-6 w-6 animate-spin text-isc-blue" aria-label="Loading" />}
      {cases && shown.length === 0 && (
        <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          {inPlant.length === 0 ? `No defects reported for Plant ${plant} yet.` : "No cases match these filters."}
        </p>
      )}

      {shown.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Action number</th>
                <th className="px-4 py-2.5 font-medium">Part</th>
                <th className="px-4 py-2.5 font-medium">Defects</th>
                <th className="px-4 py-2.5 text-right font-medium">Start</th>
                <th className="px-4 py-2.5 text-right font-medium">Latest</th>
                <th className="px-4 py-2.5 text-right font-medium">Target</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} className="border-b border-slate-100 align-top last:border-0 hover:bg-slate-50">
                  <td className="whitespace-nowrap px-4 py-3">
                    <a href={`#/defects/${c.id}`} className="font-semibold text-isc-blue underline-offset-2 hover:underline">{c.action_no}</a>
                    <p className="text-xs text-slate-500">{formatDate(c.created_at)}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-800">{c.part_number}</p>
                    <p className="text-xs text-slate-500">{[c.part_name, c.customer].filter(Boolean).join(", ")}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{c.defects.map((d) => names[d.code]).join(", ")}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{c.baseline_pct}%</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{c.latest_pct === null ? "–" : `${c.latest_pct}%`}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-500">{c.target_pct === null ? "–" : `${c.target_pct}%`}</td>
                  <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
