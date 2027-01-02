import { useState } from "react";
import type { Action, ActionStatus } from "./api";
import { Field, inputCls, primaryBtn } from "./ui";

const TYPE = { containment: "Containment", corrective: "Corrective", preventive: "Preventive" };
const STATUS: Record<ActionStatus, string> = { open: "Not started", in_progress: "In progress", done: "Done", dropped: "Not doing" };

type Editable = Pick<Action, "status" | "owner" | "due_date" | "remarks">;

export default function ActionCard({ action: a, readOnly, onSave }: {
  action: Action; readOnly: boolean; onSave: (v: Editable) => Promise<boolean>;
}) {
  const saved: Editable = { status: a.status, owner: a.owner, due_date: a.due_date, remarks: a.remarks };
  const [v, setV] = useState(saved);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(v) !== JSON.stringify(saved);

  return (
    <div className={`rounded border p-4 ${a.status === "done" ? "border-green-600 bg-green-50/40" : "border-neutral-200"}`}>
      <p className={`font-medium text-neutral-900 ${a.status === "dropped" ? "line-through" : ""}`}>{a.title}</p>
      <p className="mt-0.5 text-xs text-neutral-500">
        {[TYPE[a.type], a.department, a.source === "user" && "added by your team"].filter(Boolean).join(", ")}
      </p>
      <div className="mt-2 space-y-1.5 text-sm leading-relaxed text-neutral-700">
        {a.details && <p className="whitespace-pre-wrap">{a.details}</p>}
        {a.reason && <p><span className="font-medium">Why:</span> {a.reason}</p>}
        {a.verification && <p><span className="font-medium">Check:</span> {a.verification}</p>}
      </div>
      {readOnly ? (
        <p className="mt-3 text-sm text-neutral-600">
          <b>{STATUS[a.status]}</b>{[a.owner, a.due_date && `due ${a.due_date}`, a.remarks].filter(Boolean).map((t) => `, ${t}`).join("")}
        </p>
      ) : (
        <form
          className="mt-3 grid gap-3 border-t border-neutral-200 pt-3 sm:grid-cols-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            const clean = { ...v, owner: v.owner.trim(), remarks: v.remarks.trim() };
            setV(clean);
            await onSave(clean);
            setSaving(false);
          }}
        >
          <Field label="Status">
            <select value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as ActionStatus })} className={inputCls}>
              {Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Responsible"><input value={v.owner} onChange={(e) => setV({ ...v, owner: e.target.value })} className={inputCls} /></Field>
          <Field label="Due date"><input type="date" value={v.due_date} onChange={(e) => setV({ ...v, due_date: e.target.value })} className={inputCls} /></Field>
          <div className="sm:col-span-3">
            <Field label="What was actually done"><input value={v.remarks} onChange={(e) => setV({ ...v, remarks: e.target.value })} className={inputCls} /></Field>
          </div>
          {dirty && <div><button disabled={saving} className={primaryBtn}>Save action</button></div>}
        </form>
      )}
    </div>
  );
}
