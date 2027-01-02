import { useState, type FormEvent } from "react";
import { ArrowLeft, Loader2, Plus, X } from "lucide-react";
import { DuplicateError, type DefectsApi, type DefectType } from "./api";
import { Card, ErrorNote, Field, errorText, inputCls, plainBtn, primaryBtn } from "./ui";

export default function NewCaseForm({ api, types }: { api: DefectsApi; types: DefectType[] }) {
  const [plant, setPlant] = useState<"" | "1" | "2">("");
  const [text, setText] = useState({ part_number: "", part_name: "", customer: "", material: "", description: "", reported_by: "" });
  const [inspected, setInspected] = useState("");
  const [target, setTarget] = useState("");
  const [rows, setRows] = useState([{ code: "", qty: "" }]);
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState<DuplicateError | null>(null);
  const [saving, setSaving] = useState(false);

  const bind = (k: keyof typeof text) => ({
    value: text[k],
    onChange: (e: { target: { value: string } }) => { setText({ ...text, [k]: e.target.value }); setDuplicate(null); },
    className: inputCls,
  });
  const setRow = (i: number, patch: Partial<(typeof rows)[0]>) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const rejected = rows.reduce((n, r) => n + Number(r.qty || 0), 0);
  const pct = Number(inspected) > 0 && rejected > 0 ? ((100 * rejected) / Number(inspected)).toFixed(2) : null;

  async function save(allowDuplicate: boolean) {
    setError("");
    setDuplicate(null);
    setSaving(true);
    try {
      const c = await api.create({
        ...text,
        plant: Number(plant) as 1 | 2,
        inspected_qty: Number(inspected),
        target_pct: target === "" ? null : Number(target),
        defects: rows.map((r) => ({ code: r.code, rejected_qty: Number(r.qty) })),
        allow_duplicate: allowDuplicate,
      });
      location.hash = `#/defects/${c.id}`;
    } catch (e) {
      if (e instanceof DuplicateError) setDuplicate(e);
      else setError(errorText(e));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); save(false); }} className="mx-auto max-w-3xl space-y-5">
      <a href="#/defects" className="inline-flex items-center gap-1 text-sm text-isc-blue hover:underline"><ArrowLeft className="h-4 w-4" />All defects</a>
      <h2 className="text-2xl font-bold text-isc-navy">Report a defect</h2>

      <Card title="Part">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plant">
            <select required value={plant} onChange={(e) => { setPlant(e.target.value as typeof plant); setDuplicate(null); }} className={inputCls}>
              <option value="">Select plant</option>
              <option value="1">Plant 1</option>
              <option value="2">Plant 2</option>
            </select>
          </Field>
          <Field label="Part number"><input required maxLength={200} {...bind("part_number")} /></Field>
          <Field label="Part name (optional)"><input {...bind("part_name")} /></Field>
          <Field label="Customer (optional)"><input {...bind("customer")} /></Field>
          <Field label="Material grade (optional)"><input placeholder="e.g. SG 500/7" {...bind("material")} /></Field>
          <Field label="Reported by (optional)"><input {...bind("reported_by")} /></Field>
        </div>
      </Card>

      <Card title="Rejection" aside={pct && <span className="text-sm text-slate-600">Rejection now: <b className="text-isc-navy">{pct}%</b></span>}>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Quantity inspected"><input required type="number" min={1} step={1} value={inspected} onChange={(e) => setInspected(e.target.value)} className={inputCls} /></Field>
            <Field label="Target rejection % (optional)"><input type="number" min={0} max={100} step="any" value={target} onChange={(e) => setTarget(e.target.value)} className={inputCls} /></Field>
          </div>
          {rows.map((r, i) => (
            <div key={i} className="flex items-end gap-3">
              <div className="flex-1">
                <Field label={rows.length > 1 ? `Defect ${i + 1}` : "Defect"}>
                  <select required value={r.code} onChange={(e) => setRow(i, { code: e.target.value })} className={inputCls}>
                    <option value="">Select defect</option>
                    {types.map((t) => (
                      <option key={t.code} value={t.code} disabled={rows.some((o, j) => j !== i && o.code === t.code)}>{t.name}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="w-28 sm:w-36">
                <Field label="Rejected qty"><input required type="number" min={1} step={1} value={r.qty} onChange={(e) => setRow(i, { qty: e.target.value })} className={inputCls} /></Field>
              </div>
              {rows.length > 1 && (
                <button type="button" aria-label={`Remove defect ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))} className={`${plainBtn} !px-2.5`}><X className="h-5 w-4" /></button>
              )}
            </div>
          ))}
          <button type="button" onClick={() => setRows([...rows, { code: "", qty: "" }])} className={plainBtn}><Plus className="h-4 w-4" />Add another defect</button>
          <Field label="What is happening? (optional)" hint="When it started, how it was found, and anything already tried.">
            <textarea rows={4} {...bind("description")} />
          </Field>
        </div>
      </Card>

      {error && <ErrorNote>{error}</ErrorNote>}
      {duplicate && (
        <div role="alert" className="rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm text-orange-900">
          <p className="font-semibold">{duplicate.message}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={`#/defects/${duplicate.caseId}`} className={primaryBtn}>Open {duplicate.actionNo}</a>
            <button type="button" onClick={() => save(true)} className={plainBtn}>Create a separate case anyway</button>
          </div>
        </div>
      )}
      <button type="submit" disabled={saving} className={primaryBtn}>
        {saving && <Loader2 className="h-4 w-4 animate-spin" />}Create action number
      </button>
    </form>
  );
}
