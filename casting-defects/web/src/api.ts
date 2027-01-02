// Client for the API (see server/routes.py).

export type Status = "data_collection" | "action_planned" | "action_required" | "verified" | "closed";
export type ActionStatus = "open" | "in_progress" | "done" | "dropped";

export interface DefectType { code: string; name: string }
export interface DefectQty { code: string; rejected_qty: number }

export interface CaseSummary {
  id: number;
  action_no: string;
  plant: 1 | 2;
  part_number: string;
  part_name: string;
  customer: string;
  material: string;
  description: string;
  reported_by: string;
  inspected_qty: number;
  defects: DefectQty[];
  target_pct: number | null;
  baseline_pct: number;
  latest_pct: number | null;
  cycle_count: number;
  status: Status;
  plan_running: boolean;
  plan_error: string | null;
  reopen_reason: string | null;
  closure_remarks: string | null;
  created_at: string;
  closed_at: string | null;
}

export interface CaseFile { id: number; item_key: string; cycle_n: number | null; name: string; size: number }
export interface ChecklistItem { key: string; label: string; hint: string; essential: boolean }

export interface Action {
  id: number;
  source: "ai" | "user";
  type: "containment" | "corrective" | "preventive";
  title: string;
  details: string;
  reason: string;
  department: string;
  verification: string;
  status: ActionStatus;
  owner: string;
  due_date: string;
  remarks: string;
}

export interface ResultIn {
  inspected_qty: number;
  defects: DefectQty[];
  implemented_on: string;
  observations: string;
  satisfactory: boolean;
}

export interface Cycle {
  n: number;
  created_at: string;
  files_not_read: string[];
  plan: {
    previous_review: string;
    summary: string;
    causes: { cause: string; likelihood: "high" | "medium" | "low"; evidence: string; how_to_confirm: string }[];
    trial: string;
    missing_data: { item: string; why: string }[];
  };
  actions: Action[];
  result: (ResultIn & { rejection_pct: number }) | null;
}

export interface CaseDetail extends Omit<CaseSummary, "latest_pct" | "cycle_count"> {
  evidence: Record<string, { note: string; not_available: boolean }>;
  checklist: ChecklistItem[];
  files: CaseFile[];
  cycles: Cycle[];
  can_plan: boolean;
}

export interface NewCase {
  plant: 1 | 2;
  part_number: string;
  part_name: string;
  customer: string;
  material: string;
  description: string;
  reported_by: string;
  inspected_qty: number;
  defects: DefectQty[];
  target_pct: number | null;
  allow_duplicate: boolean;
}

export class DuplicateError extends Error {
  constructor(message: string, public caseId: number, public actionNo: string) {
    super(message);
  }
}

async function request(key: string, method: string, path: string, body?: unknown): Promise<Response> {
  const isForm = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { "X-API-Key": key, ...(body && !isForm ? { "Content-Type": "application/json" } : {}) },
      body: isForm ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }
  if (res.ok) return res;

  const detail = (await res.json().catch(() => null))?.detail;
  if (res.status === 401) throw new Error("The access key was not accepted. Use Change Key at the top to enter it again.");
  if (detail?.case_id) throw new DuplicateError(detail.message, detail.case_id, detail.action_no);
  if (Array.isArray(detail)) {
    throw new Error(detail.map((d) => String(d.msg).replace(/^Value error, /, "")).join(". "));
  }
  throw new Error(typeof detail === "string" ? detail : `Server error ${res.status}. Please try again.`);
}

export function defectsApi(key: string) {
  const json = async <T,>(method: string, path: string, body?: unknown): Promise<T> =>
    (await request(key, method, path, body)).json();
  return {
    types: () => json<DefectType[]>("GET", "/types"),
    list: () => json<CaseSummary[]>("GET", "/cases"),
    get: (id: number) => json<CaseDetail>("GET", `/cases/${id}`),
    create: (body: NewCase) => json<CaseDetail>("POST", "/cases", body),
    setEvidence: (id: number, item: string, body: { note: string; not_available: boolean }) =>
      json<CaseDetail>("PUT", `/cases/${id}/evidence/${item}`, body),
    upload: (id: number, item: string, files: File[]) => {
      const form = new FormData();
      form.append("item_key", item);
      files.forEach((f) => form.append("files", f));
      return json<CaseDetail>("POST", `/cases/${id}/files`, form);
    },
    removeFile: (fileId: number) => json<CaseDetail>("DELETE", `/files/${fileId}`),
    fileBlob: async (fileId: number) => (await request(key, "GET", `/files/${fileId}`)).blob(),
    plan: (id: number) => json<CaseDetail>("POST", `/cases/${id}/plan`),
    addAction: (id: number, body: Pick<Action, "type" | "title" | "details" | "department">) =>
      json<CaseDetail>("POST", `/cases/${id}/actions`, body),
    updateAction: (id: number, actionId: number, body: Pick<Action, "status" | "owner" | "due_date" | "remarks">) =>
      json<CaseDetail>("PUT", `/cases/${id}/actions/${actionId}`, body),
    result: (id: number, body: ResultIn) => json<CaseDetail>("PUT", `/cases/${id}/result`, body),
    close: (id: number, remarks: string) => json<CaseDetail>("POST", `/cases/${id}/close`, { remarks }),
    reopen: (id: number, remarks: string) => json<CaseDetail>("POST", `/cases/${id}/reopen`, { remarks }),
  };
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export type DefectsApi = ReturnType<typeof defectsApi>;
