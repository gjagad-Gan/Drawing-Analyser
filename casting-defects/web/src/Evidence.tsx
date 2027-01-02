import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Circle, FileText, Loader2, Upload, X } from "lucide-react";
import { triggerDownload, type CaseDetail, type CaseFile, type ChecklistItem, type DefectsApi } from "./api";
import type { Run } from "./CaseView";
import { Card, errorText, inputCls, plainBtn } from "./ui";

const ACCEPT = ".jpg,.jpeg,.png,.webp,.pdf,.xlsx,.csv,.txt";

export function FilePicker({ label, onFiles }: { label: string; onFiles: (files: File[]) => Promise<boolean> }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className={`${plainBtn} whitespace-nowrap`}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}{busy ? "Uploading" : label}
      </button>
      <input
        ref={input} type="file" multiple accept={ACCEPT} className="hidden" aria-label={label}
        onChange={async (e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (!files.length) return;
          setBusy(true);
          await onFiles(files);
          setBusy(false);
        }}
      />
    </>
  );
}

export function FileChips({ api, files, run, readOnly }: { api: DefectsApi; files: CaseFile[]; run: Run; readOnly: boolean }) {
  const [error, setError] = useState("");
  if (!files.length) return null;
  return (
    <div className="mt-2">
      <ul className="flex flex-wrap gap-2">
        {files.map((f) => (
          <li key={f.id} className="flex max-w-full items-center gap-1 rounded bg-neutral-100 py-1 pl-2 pr-1 text-xs text-neutral-700">
            <button
              type="button" title={`Download ${f.name}`} className="flex min-w-0 items-center gap-1.5 hover:underline"
              onClick={() => { setError(""); api.fileBlob(f.id).then((b) => triggerDownload(b, f.name)).catch((e) => setError(errorText(e))); }}
            >
              <FileText className="h-3.5 w-3.5 flex-shrink-0" /><span className="truncate">{f.name}</span>
            </button>
            {!readOnly && (
              <button
                type="button" aria-label={`Delete ${f.name}`} className="rounded p-1 text-neutral-500 hover:bg-neutral-200 hover:text-red-700"
                onClick={() => { if (confirm(`Delete ${f.name}?`)) run(() => api.removeFile(f.id)); }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

export function Evidence({ api, c, run, readOnly, startOpen }: {
  api: DefectsApi; c: CaseDetail; run: Run; readOnly: boolean; startOpen: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  useEffect(() => setOpen(startOpen), [startOpen]); // fold away once the first plan arrives
  const has = (i: ChecklistItem) => !!c.evidence[i.key]?.note || c.files.some((f) => f.item_key === i.key);
  const uploaded = c.files.filter((f) => f.cycle_n === null).length;
  const essential = c.checklist.filter((i) => i.essential);
  const groups = [
    { title: "Essential", items: essential },
    { title: "Helpful if available", items: c.checklist.filter((i) => !i.essential) },
  ];
  return (
    <Card
      id="data"
      title="Data for this rejection"
      aside={
        <div className="flex items-center gap-3 text-sm text-neutral-500">
          {essential.filter(has).length} of {essential.length} essential items supplied
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="font-medium text-brand-text hover:underline">{open ? "Hide" : "Show"}</button>
        </div>
      }
    >
      {!open ? (
        <p className="text-sm text-neutral-600">{uploaded === 1 ? "1 file" : `${uploaded} files`} uploaded.</p>
      ) : (
        <div className="space-y-6">
          <p className="text-sm text-neutral-600">Upload a file or type the values for each item. Photos, PDF, Excel, CSV and text files up to 20 MB each.</p>
          {groups.map((g) => g.items.length > 0 && (
            <div key={g.title}>
              <h4 className="mb-2 font-semibold">{g.title}</h4>
              <div className="divide-y divide-neutral-200 border-y border-neutral-300">
                {g.items.map((i) => <Item key={i.key} api={api} c={c} item={i} run={run} readOnly={readOnly} supplied={has(i)} />)}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function Item({ api, c, item, run, readOnly, supplied }: {
  api: DefectsApi; c: CaseDetail; item: ChecklistItem; run: Run; readOnly: boolean; supplied: boolean;
}) {
  const entry = c.evidence[item.key] ?? { note: "", not_available: false };
  const [note, setNote] = useState(entry.note);
  const [state, setState] = useState<"" | "saving" | "saved">("");
  useEffect(() => setNote(entry.note), [entry.note]);

  async function saveNote() {
    if (note.trim() === entry.note) return;
    setState("saving");
    const ok = await run(() => api.setEvidence(c.id, item.key, { note, not_available: false }));
    setState(ok ? "saved" : "");
  }

  return (
    <div className="grid gap-x-6 gap-y-2 py-3.5 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="flex gap-2.5">
        {supplied
          ? <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-green-700" aria-label="Supplied" />
          : <Circle className="mt-0.5 h-4 w-4 flex-shrink-0 text-neutral-400" aria-label="Not supplied" />}
        <div>
          <p className="text-sm font-medium">{item.label}</p>
          <p className="text-xs leading-relaxed text-neutral-600">{item.hint}</p>
        </div>
      </div>
      <div className="pl-[26px] md:pl-0">
        {readOnly ? (
          entry.note && <p className="whitespace-pre-wrap text-sm">{entry.note}</p>
        ) : (
          <>
            <div className="flex items-start gap-2">
              <textarea
                aria-label={`${item.label}: values or notes`} placeholder="Values or notes" rows={note.length > 50 || note.includes("\n") ? 3 : 1}
                value={note} onChange={(e) => { setNote(e.target.value); setState(""); }} onBlur={saveNote} className={`${inputCls} min-h-[38px] resize-y`}
              />
              <FilePicker label="Upload" onFiles={(f) => run(() => api.upload(c.id, item.key, f))} />
            </div>
            {state && <p role="status" className="mt-1 text-xs text-neutral-600">{state === "saving" ? "Saving" : "Saved"}</p>}
            {!supplied && (
              <label className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-neutral-600">
                <input type="checkbox" className="accent-ink" checked={entry.not_available} onChange={(e) => run(() => api.setEvidence(c.id, item.key, { note, not_available: e.target.checked }))} />
                Not available
              </label>
            )}
          </>
        )}
        <FileChips api={api} files={c.files.filter((f) => f.item_key === item.key)} run={run} readOnly={readOnly} />
      </div>
    </div>
  );
}
