import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, CheckCircle2, Loader2, Plus, Sparkles } from "lucide-react";
import type { CaseDetail, Cycle, DefectsApi, DefectType } from "./api";
import { Evidence, FileChips, FilePicker } from "./Evidence";
import RejectionChart from "./RejectionChart";
import Steps from "./Steps";
import ActionCard from "./ActionCard";
import { Card, ErrorNote, Field, StatusBadge, errorText, formatDate, inputCls, plainBtn, primaryBtn } from "./ui";

export type Run = (call: () => Promise<CaseDetail>) => Promise<boolean>;

export default function CaseView({ api, types, id }: { api: DefectsApi; types: DefectType[]; id: number }) {
  const [c, setCase] = useState<CaseDetail | null>(null);
  const [error, setError] = useState("");

  /** Run a change, show the returned case, and report success. */
  const run: Run = useCallback(async (call) => {
    setError("");
    try {
      setCase(await call());
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    }
  }, []);

  useEffect(() => { run(() => api.get(id)); }, [api, id, run]);

  const running = c?.plan_running ?? false;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => { api.get(id).then(setCase).catch(() => {}); }, 3000);
    return () => clearInterval(t);
  }, [running, api, id]);

  const back = <a href="#/" className="inline-flex items-center gap-1 text-sm text-brand-text hover:underline"><ArrowLeft className="h-4 w-4" />All cases</a>;
  if (!c) {
    return (
      <div className="space-y-4">
        {back}
        {error ? <ErrorNote>{error}</ErrorNote> : <Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-text" aria-label="Loading" />}
      </div>
    );
  }

  const names = Object.fromEntries(types.map((t) => [t.code, t.name]));
  const closed = c.status === "closed";
  const last = c.cycles[c.cycles.length - 1];

  const facts = [
    ["Plant", `Plant ${c.plant}`], ["Customer", c.customer], ["Material", c.material],
    ["Reported by", c.reported_by], ["Opened", formatDate(c.created_at)],
  ].filter(([, v]) => v);

  return (
    <div className="space-y-4">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-3xl sm:text-4xl">{c.action_no}</h2>
          <p className="mt-1 text-lg">{c.part_number}{c.part_name && <span className="text-neutral-600"> {c.part_name}</span>}</p>
        </div>
        <StatusBadge status={c.status} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
        <aside className="lg:sticky lg:top-6 lg:self-start">
          <Steps c={c} />
          <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm lg:mt-6 lg:block lg:space-y-3">
            {facts.map(([k, v]) => <div key={k}><dt className="text-xs text-neutral-600">{k}</dt><dd className="font-medium">{v}</dd></div>)}
          </dl>
        </aside>

        <div className="min-w-0 space-y-5">
          <section className="rounded-md border border-neutral-300 bg-white p-4 sm:p-6">
            <Progress c={c} names={names} />
            {c.description && <p className="mt-5 max-w-[75ch] whitespace-pre-wrap text-sm leading-relaxed">{c.description}</p>}
            {closed && (
              <p className="mt-5 border-l-4 border-ink bg-mist p-3 text-sm">
                <b>Closed {c.closed_at && formatDate(c.closed_at)}.</b> {c.closure_remarks}
              </p>
            )}
            {c.reopen_reason && !closed && (
              <p className="mt-5 border-l-4 border-brand bg-brand-tint p-3 text-sm"><b>Reopened:</b> {c.reopen_reason}</p>
            )}
          </section>

          {error && <ErrorNote>{error}</ErrorNote>}

          <Evidence api={api} c={c} run={run} readOnly={closed} startOpen={c.cycles.length === 0} />

          {c.cycles.map((cy) => (
            <CycleCard key={`${cy.n}-${cy.created_at}`} api={api} c={c} cycle={cy} names={names} run={run} current={cy === last} />
          ))}

          <div id="next" className="scroll-mt-4 space-y-5">
            {(c.can_plan || running) && !closed && <PlanRequest api={api} c={c} run={run} />}
            {c.status === "verified" && (
              <RemarksForm
                title="Close this case" label="Closing remarks" button="Close case"
                hint="What fixed it, and what was updated to stop it returning (control plan, work instruction, training)."
                onSubmit={(t) => run(() => api.close(c.id, t))}
              />
            )}
            {closed && (
              <RemarksForm
                title="Defect came back?" label="Reason for reopening" button="Reopen case"
                onSubmit={(t) => run(() => api.reopen(c.id, t))}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Rejection % at the start and after each plan, overall and by defect. */
function Progress({ c, names }: { c: CaseDetail; names: Record<string, string> }) {
  const columns = [
    { label: "Start", inspected: c.inspected_qty, defects: c.defects, total: c.baseline_pct },
    ...c.cycles.filter((cy) => cy.result).map((cy) => ({
      label: `After plan ${cy.n}`, inspected: cy.result!.inspected_qty, defects: cy.result!.defects, total: cy.result!.rejection_pct,
    })),
  ];
  const codes = [...new Set(columns.flatMap((col) => col.defects.map((d) => d.code)))];
  return (
    <div className="grid items-start gap-6 md:grid-cols-2">
      <RejectionChart steps={columns.map((col) => ({ label: col.label, pct: col.total, inspected: col.inspected }))} target={c.target_pct} />
      <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-neutral-500">
          <tr>
            <th className="py-1 pr-6 text-left font-medium">Rejection</th>
            {columns.map((col) => <th key={col.label} className="px-2 py-1 text-right font-medium">{col.label}</th>)}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {codes.map((code) => (
            <tr key={code} className="border-t border-neutral-100">
              <td className="py-1.5 pr-6 text-neutral-600">{names[code]}</td>
              {columns.map((col) => {
                const d = col.defects.find((x) => x.code === code);
                return (
                  <td key={col.label} className="px-2 py-1.5 text-right text-neutral-600">
                    {d ? `${((100 * d.rejected_qty) / col.inspected).toFixed(2)}%` : "–"}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="border-t border-neutral-300 font-semibold text-neutral-900">
            <td className="py-1.5 pr-6">Total</td>
            {columns.map((col) => <td key={col.label} className="px-2 py-1.5 text-right">{col.total.toFixed(2)}%</td>)}
          </tr>
          <tr className="text-xs text-neutral-500">
            <td className="py-1 pr-6">Inspected</td>
            {columns.map((col) => <td key={col.label} className="px-2 py-1 text-right">{col.inspected.toLocaleString("en-IN")}</td>)}
          </tr>
        </tbody>
      </table>
      </div>
    </div>
  );
}

function PlanRequest({ api, c, run }: { api: DefectsApi; c: CaseDetail; run: Run }) {
  const replacing = c.status === "action_planned";
  const next = replacing ? c.cycles.length : c.cycles.length + 1;
  const gaps = c.checklist.filter(
    (i) => i.essential && !c.evidence[i.key]?.note && !c.evidence[i.key]?.not_available && !c.files.some((f) => f.item_key === i.key)
  );
  if (c.plan_running) {
    return (
      <div role="status" className="flex items-center gap-3 rounded-md border border-brand bg-brand-tint p-5 text-sm text-ink">
        <Loader2 className="h-5 w-5 flex-shrink-0 animate-spin" />
        Claude is studying the evidence and preparing plan {next}. This can take a few minutes. You can leave this page and come back.
      </div>
    );
  }
  return (
    <Card title={replacing ? "Added more data?" : next === 1 ? "Get the corrective action plan" : `Get plan ${next}`}>
      <div className="space-y-3">
        {c.plan_error && <ErrorNote>{c.plan_error}</ErrorNote>}
        <p className="text-sm text-neutral-600">
          {replacing
            ? "Nobody has started this plan yet, so it can be prepared again using everything uploaded so far."
            : next === 1
              ? "Claude will use the data above to rank the likely causes and suggest actions."
              : "The next plan takes into account what was done so far and the results you recorded. Add any new data above first."}
        </p>
        {gaps.length > 0 && !replacing && (
          <p className="rounded bg-brand-tint p-3 text-sm text-ink">
            <b>Essential data still missing:</b> {gaps.map((g) => g.label).join(", ")}. You can go ahead, but the diagnosis will be less certain.
          </p>
        )}
        <button onClick={() => run(() => api.plan(c.id))} className={replacing ? plainBtn : primaryBtn}>
          <Sparkles className="h-4 w-4" />{replacing ? "Prepare the plan again" : "Suggest corrective actions"}
        </button>
      </div>
    </Card>
  );
}

const LIKELIHOOD = { high: "bg-ink text-white", medium: "bg-neutral-300 text-ink", low: "bg-white text-neutral-600 ring-1 ring-inset ring-neutral-300" };

function CycleCard({ api, c, cycle, names, run, current }: {
  api: DefectsApi; c: CaseDetail; cycle: Cycle; names: Record<string, string>; run: Run; current: boolean;
}) {
  const [open, setOpen] = useState(current);
  const [adding, setAdding] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  useEffect(() => setOpen(current), [current]);

  const { plan, result } = cycle;
  const live = current && c.status !== "closed" && !c.plan_running;
  const editable = live && !result;
  const done = cycle.actions.filter((a) => a.status === "done").length;
  const resultFiles = c.files.filter((f) => f.cycle_n === cycle.n);
  const canCorrect = live && !!result && !(c.status === "action_required" && result.satisfactory);

  return (
    <Card
      id={current ? "plan" : undefined}
      title={`Corrective action plan ${cycle.n}`}
      aside={
        <div className="flex items-center gap-3 text-sm text-neutral-500">
          {formatDate(cycle.created_at)}
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="font-medium text-brand-text hover:underline">{open ? "Hide" : "Show"}</button>
        </div>
      }
    >
      {!open ? (
        <p className="text-sm text-neutral-600">{plan.summary}</p>
      ) : (
        <div className="space-y-6">
          <div className="space-y-3 text-sm leading-relaxed text-neutral-700">
            {plan.previous_review && <p><b className="text-neutral-900">From the last result: </b>{plan.previous_review}</p>}
            <p>{plan.summary}</p>
            {cycle.files_not_read.length > 0 && (
              <div className="rounded bg-brand-tint p-3 text-ink">
                <b>Some files were not fully used for this plan:</b>
                <ul className="mt-1 list-disc pl-5">{cycle.files_not_read.map((f) => <li key={f}>{f}</li>)}</ul>
              </div>
            )}
          </div>

          <div>
            <h4 className="mb-2 font-semibold text-neutral-900">Likely causes</h4>
            <ol className="divide-y divide-neutral-100 rounded border border-neutral-200">
              {plan.causes.map((x, i) => (
                <li key={i} className="p-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium text-neutral-900">{i + 1}. {x.cause}</p>
                    <span className={`flex-shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${LIKELIHOOD[x.likelihood]}`}>{{ high: "Most likely", medium: "Possible", low: "Less likely" }[x.likelihood]}</span>
                  </div>
                  <p className="mt-1 text-neutral-600">{x.evidence}</p>
                  <p className="mt-1 text-neutral-600"><span className="font-medium text-neutral-700">To confirm:</span> {x.how_to_confirm}</p>
                </li>
              ))}
            </ol>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="font-semibold text-neutral-900">Actions</h4>
              <span className="text-sm text-neutral-500">{done} of {cycle.actions.length} done</span>
            </div>
            <div className="space-y-3">
              {cycle.actions.map((a) => (
                <ActionCard key={a.id} action={a} readOnly={!editable} onSave={(v) => run(() => api.updateAction(c.id, a.id, v))} />
              ))}
            </div>
            {editable && (adding
              ? <AddAction onCancel={() => setAdding(false)} onSave={async (v) => { if (await run(() => api.addAction(c.id, v))) setAdding(false); }} />
              : <button onClick={() => setAdding(true)} className={`${plainBtn} mt-3`}><Plus className="h-4 w-4" />Add your own action</button>)}
          </div>

          <div className="text-sm text-neutral-700">
            <h4 className="mb-1 font-semibold text-neutral-900">Trial</h4>
            <p className="whitespace-pre-wrap">{plan.trial}</p>
          </div>
          {plan.missing_data.length > 0 && (
            <div className="text-sm text-neutral-700">
              <h4 className="mb-1 font-semibold text-neutral-900">Data that would sharpen the diagnosis</h4>
              <ul className="list-disc space-y-1 pl-5">{plan.missing_data.map((m, i) => <li key={i}><b>{m.item}:</b> {m.why}</li>)}</ul>
            </div>
          )}
        </div>
      )}

      {(result || (editable && open)) && (
        <div id={current ? "result" : undefined} className="mt-6 scroll-mt-4 border-t border-neutral-300 pt-5">
          <h4 className="mb-3 font-display text-lg font-semibold">Result</h4>
          {result && !correcting ? (
            <div className="space-y-2 text-sm text-neutral-700">
              <p className="flex items-center gap-2">
                {result.satisfactory && <CheckCircle2 className="h-4 w-4 text-green-700" />}
                <b>{result.satisfactory ? "Satisfactory" : "Not satisfactory"}.</b>
                Rejection {result.rejection_pct}% on {result.inspected_qty.toLocaleString("en-IN")} castings, implemented {formatDate(result.implemented_on)}.
              </p>
              {result.observations && <p className="whitespace-pre-wrap">{result.observations}</p>}
              <FileChips api={api} files={resultFiles} run={run} readOnly={!live} />
              {canCorrect && <button onClick={() => setCorrecting(true)} className="font-medium text-brand-text hover:underline">Correct this result</button>}
            </div>
          ) : done === 0 ? (
            <p className="text-sm text-neutral-600">Mark the actions you have carried out as done. You can then record the result here.</p>
          ) : (
            <div className="space-y-4">
              <div>
                <FilePicker label="Upload result photos or reports" onFiles={(f) => run(() => api.upload(c.id, "result", f))} />
                <FileChips api={api} files={resultFiles} run={run} readOnly={false} />
              </div>
              <ResultForm c={c} cycle={cycle} names={names} onCancel={correcting ? () => setCorrecting(false) : undefined}
                onSave={async (v) => { if (await run(() => api.result(c.id, v))) setCorrecting(false); }} />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function AddAction({ onSave, onCancel }: { onSave: (v: Parameters<DefectsApi["addAction"]>[1]) => Promise<void>; onCancel: () => void }) {
  const [v, setV] = useState<Parameters<DefectsApi["addAction"]>[1]>({ type: "corrective", title: "", details: "", department: "" });
  const [saving, setSaving] = useState(false);
  return (
    <form
      onSubmit={async (e: FormEvent) => { e.preventDefault(); setSaving(true); await onSave(v); setSaving(false); }}
      className="mt-3 space-y-3 rounded border border-neutral-300 p-4"
    >
      <Field label="Action"><input required maxLength={200} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={inputCls} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Type">
          <select value={v.type} onChange={(e) => setV({ ...v, type: e.target.value as typeof v.type })} className={inputCls}>
            <option value="containment">Containment</option><option value="corrective">Corrective</option><option value="preventive">Preventive</option>
          </select>
        </Field>
        <Field label="Department"><input value={v.department} onChange={(e) => setV({ ...v, department: e.target.value })} className={inputCls} /></Field>
      </div>
      <Field label="Details"><textarea rows={2} value={v.details} onChange={(e) => setV({ ...v, details: e.target.value })} className={inputCls} /></Field>
      <div className="flex gap-2">
        <button disabled={saving} className={primaryBtn}>Add action</button>
        <button type="button" onClick={onCancel} className={plainBtn}>Cancel</button>
      </div>
    </form>
  );
}

function ResultForm({ c, cycle, names, onSave, onCancel }: {
  c: CaseDetail; cycle: Cycle; names: Record<string, string>;
  onSave: (v: Parameters<DefectsApi["result"]>[1]) => Promise<void>; onCancel?: () => void;
}) {
  const old = cycle.result;
  const [inspected, setInspected] = useState(old ? String(old.inspected_qty) : "");
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(c.defects.map((d) => [d.code, String(old?.defects.find((x) => x.code === d.code)?.rejected_qty ?? "")]))
  );
  const [on, setOn] = useState(old?.implemented_on ?? "");
  const [notes, setNotes] = useState(old?.observations ?? "");
  const [ok, setOk] = useState<boolean | null>(old?.satisfactory ?? null);
  const [saving, setSaving] = useState(false);

  const filled = Number(inspected) > 0 && Object.values(qty).every((q) => q !== "");
  const pct = filled ? (100 * Object.values(qty).reduce((n, q) => n + Number(q), 0)) / Number(inspected) : null;
  const verdict =
    pct === null ? "" : c.target_pct === null
      ? (pct < c.baseline_pct ? "Lower than at the start." : "No improvement from the start.")
      : pct <= c.target_pct ? "Target met." : "Target not met.";

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        await onSave({
          inspected_qty: Number(inspected), implemented_on: on, observations: notes, satisfactory: ok!,
          defects: c.defects.map((d) => ({ code: d.code, rejected_qty: Number(qty[d.code]) })),
        });
        setSaving(false);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Implemented on"><input required type="date" value={on} onChange={(e) => setOn(e.target.value)} className={inputCls} /></Field>
        <Field label="Quantity inspected"><input required type="number" min={1} step={1} value={inspected} onChange={(e) => setInspected(e.target.value)} className={inputCls} /></Field>
        {c.defects.map((d) => (
          <Field key={d.code} label={`Rejected: ${names[d.code]}`}>
            <input required type="number" min={0} step={1} value={qty[d.code]} onChange={(e) => setQty({ ...qty, [d.code]: e.target.value })} className={inputCls} />
          </Field>
        ))}
      </div>
      {pct !== null && (
        <p className="text-sm text-neutral-700">
          Rejection is now <b>{pct.toFixed(2)}%</b>, from {c.baseline_pct}% at the start{c.target_pct !== null && `, against a target of ${c.target_pct}%`}. <b>{verdict}</b>
        </p>
      )}
      <Field label="What did you observe? (optional)"><textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} /></Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-neutral-700">Is the result satisfactory?</legend>
        <div className="flex flex-wrap gap-5 text-sm">
          <label className="flex items-center gap-2"><input required type="radio" name={`ok-${cycle.n}`} checked={ok === true} onChange={() => setOk(true)} />Yes, ready to close</label>
          <label className="flex items-center gap-2"><input required type="radio" name={`ok-${cycle.n}`} checked={ok === false} onChange={() => setOk(false)} />No, suggest further action</label>
        </div>
      </fieldset>
      <div className="flex gap-2">
        <button disabled={saving} className={primaryBtn}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}Save result</button>
        {onCancel && <button type="button" onClick={onCancel} className={plainBtn}>Cancel</button>}
      </div>
    </form>
  );
}

function RemarksForm({ title, label, hint, button, onSubmit }: {
  title: string; label: string; hint?: string; button: string; onSubmit: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <Card title={title}>
      <form onSubmit={async (e) => { e.preventDefault(); setSaving(true); if (!(await onSubmit(text))) setSaving(false); }} className="space-y-3">
        <Field label={label} hint={hint}><textarea required rows={3} value={text} onChange={(e) => setText(e.target.value)} className={inputCls} /></Field>
        <button disabled={saving || !text.trim()} className={primaryBtn}>{button}</button>
      </form>
    </Card>
  );
}
