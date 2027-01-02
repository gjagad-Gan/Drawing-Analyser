"""HTTP routes for casting defect corrective-action cases."""

from __future__ import annotations

import io
import json
import logging
import sqlite3
from datetime import date
from typing import Annotated, Any, Literal

from fastapi import APIRouter, BackgroundTasks, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from PIL import Image
from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

import defect_advisor
import defect_store as store
from defect_catalogue import DEFECTS, ITEMS, catalogue, checklist

log = logging.getLogger("defects")
router = APIRouter(prefix="/defects", tags=["defects"])

MAX_FILE_BYTES = 20 * 1024 * 1024
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

Text = Annotated[str, StringConstraints(strip_whitespace=True, max_length=5000)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


# ── Request bodies ───────────────────────────────────────────────────────────


class DefectQty(BaseModel):
    code: str
    rejected_qty: int = Field(ge=0)

    @field_validator("code")
    @classmethod
    def known(cls, v: str) -> str:
        if v not in DEFECTS:
            raise ValueError("Unknown defect type")
        return v


class Quantities(BaseModel):
    inspected_qty: int = Field(gt=0)
    defects: list[DefectQty] = Field(min_length=1)

    @model_validator(mode="after")
    def consistent(self):
        codes = [d.code for d in self.defects]
        if len(set(codes)) != len(codes):
            raise ValueError("The same defect is listed twice")
        if sum(d.rejected_qty for d in self.defects) > self.inspected_qty:
            raise ValueError("Rejected quantity is more than inspected quantity")
        return self


class NewCase(Quantities):
    plant: Literal[1, 2]
    part_number: Name
    part_name: Text = ""
    customer: Text = ""
    material: Text = ""
    description: Text = ""
    reported_by: Text = ""
    target_pct: float | None = Field(default=None, ge=0, le=100)
    allow_duplicate: bool = False


class Evidence(BaseModel):
    note: Text = ""
    not_available: bool = False


class NewAction(BaseModel):
    type: Literal["containment", "corrective", "preventive"]
    title: Name
    details: Text = ""
    department: Text = ""


class ActionUpdate(BaseModel):
    status: Literal["open", "in_progress", "done", "dropped"]
    owner: Text = ""
    due_date: date | Literal[""] = ""
    remarks: Text = ""


class Result(Quantities):
    implemented_on: date
    observations: Text = ""
    satisfactory: bool


class Remarks(BaseModel):
    remarks: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]


# ── Helpers ──────────────────────────────────────────────────────────────────


def _load(con: sqlite3.Connection, case_id: int) -> dict[str, Any]:
    case = store.get_case(con, case_id)
    if case is None:
        raise HTTPException(404, "Case not found")
    return case


def _editable(con: sqlite3.Connection, case_id: int) -> dict[str, Any]:
    case = _load(con, case_id)
    if case["status"] == store.CLOSED:
        raise HTTPException(409, "This case is closed. Reopen it to make changes.")
    return case


def _current_cycle(case: dict[str, Any]) -> dict[str, Any]:
    if not case["cycles"]:
        raise HTTPException(409, "There is no action plan yet.")
    if case["plan_running"]:
        raise HTTPException(409, "A new plan is being prepared. Wait for it to finish.")
    return case["cycles"][-1]


def _can_plan(case: dict[str, Any]) -> bool:
    return case["status"] in (store.DATA, store.REQUIRED) or (
        case["status"] == store.PLANNED and store.plan_untouched(case["cycles"][-1])
    )


def _view(con: sqlite3.Connection, case_id: int) -> dict[str, Any]:
    case = _load(con, case_id)
    case["checklist"] = checklist([d["code"] for d in case["defects"]])
    case["can_plan"] = _can_plan(case)
    return case


def _detect_mime(name: str, content: bytes) -> str:
    """File type from the content, so a renamed file is caught at upload."""
    ext = name.rsplit(".", 1)[-1].lower()
    if ext == "pdf" and b"%PDF" in content[:1024]:
        return "application/pdf"
    if ext in ("jpg", "jpeg", "png", "webp"):
        try:
            img = Image.open(io.BytesIO(content))
            img.load()
            if img.format in ("JPEG", "PNG", "WEBP", "MPO"):
                return "image/jpeg" if img.format == "MPO" else f"image/{img.format.lower()}"
        except Exception:
            pass
    if ext == "xlsx" and content[:2] == b"PK":
        return XLSX
    if ext in ("csv", "txt") and b"\0" not in content:
        return "text/plain"
    raise HTTPException(415, f"{name}: use a JPG, PNG, WEBP, PDF, XLSX, CSV or TXT file that opens correctly.")


# ── Cases ────────────────────────────────────────────────────────────────────


@router.get("/types")
def defect_types():
    return catalogue()


@router.get("/cases")
def list_cases():
    with store.connect() as con:
        return store.list_cases(con)


@router.post("/cases", status_code=201)
def create_case(body: NewCase):
    if sum(d.rejected_qty for d in body.defects) == 0:
        raise HTTPException(422, "Enter the rejected quantity for at least one defect.")
    with store.connect() as con:
        existing = store.find_open_case(con, body.plant, body.part_number)
        if existing and not body.allow_duplicate:
            raise HTTPException(409, {
                "message": f"{existing['action_no']} is already open for this part number.",
                "case_id": existing["id"], "action_no": existing["action_no"],
            })
        return _view(con, store.create_case(con, body.model_dump()))


@router.get("/cases/{case_id}")
def get_case(case_id: int):
    with store.connect() as con:
        return _view(con, case_id)


@router.put("/cases/{case_id}/evidence/{item_key}")
def set_evidence(case_id: int, item_key: str, body: Evidence):
    if item_key not in ITEMS:
        raise HTTPException(404, "Unknown evidence item")
    with store.connect() as con:
        evidence = _editable(con, case_id)["evidence"]
        evidence[item_key] = body.model_dump()
        con.execute("UPDATE cases SET evidence = ? WHERE id = ?", (json.dumps(evidence), case_id))
        return _view(con, case_id)


# ── Files ────────────────────────────────────────────────────────────────────


@router.post("/cases/{case_id}/files", status_code=201)
def upload_files(case_id: int, files: list[UploadFile] = File(...), item_key: str = Form(...)):
    """item_key is a checklist item, or 'result' for evidence on the current plan's result."""
    if item_key != "result" and item_key not in ITEMS:
        raise HTTPException(422, "Unknown evidence item")
    checked = []
    for f in files:
        name = (f.filename or "file").replace("\\", "/").rsplit("/", 1)[-1]
        content = f.file.read(MAX_FILE_BYTES + 1)
        if len(content) > MAX_FILE_BYTES:
            raise HTTPException(413, f"{name} is larger than 20 MB.")
        checked.append((name, _detect_mime(name, content), content))
    with store.connect() as con:
        case = _editable(con, case_id)
        cycle_n = _current_cycle(case)["n"] if item_key == "result" else None
        for name, mime, content in checked:
            store.add_file(con, case_id, item_key, cycle_n, name, mime, content)
        return _view(con, case_id)


@router.get("/files/{file_id}")
def download_file(file_id: int):
    with store.connect() as con:
        f = con.execute("SELECT * FROM files WHERE id = ?", (file_id,)).fetchone()
    if f is None:
        raise HTTPException(404, "File not found")
    return FileResponse(store.data_dir() / "files" / f["stored"], media_type=f["mime"], filename=f["name"])


@router.delete("/files/{file_id}")
def delete_file(file_id: int):
    with store.connect() as con:
        f = con.execute("SELECT * FROM files WHERE id = ?", (file_id,)).fetchone()
        if f is None:
            raise HTTPException(404, "File not found")
        _editable(con, f["case_id"])
        con.execute("DELETE FROM files WHERE id = ?", (file_id,))
        view = _view(con, f["case_id"])
    (store.data_dir() / "files" / f["stored"]).unlink(missing_ok=True)
    return view


# ── Plan, actions, result ────────────────────────────────────────────────────


def _run_plan(case_id: int) -> None:
    try:
        with store.connect() as con:
            case = store.get_case(con, case_id)
            files = [dict(f) for f in con.execute("SELECT * FROM files WHERE case_id = ? ORDER BY id", (case_id,))]
        plan, not_read = defect_advisor.make_plan(case, files)
        with store.connect() as con:
            store.save_plan(con, case_id, plan, not_read)
    except Exception as e:
        if isinstance(e, defect_advisor.PlanError):
            message = str(e)
        else:
            log.exception("Plan failed for case %s", case_id)
            message = "Something went wrong while preparing the plan. Please try again."
        with store.connect() as con:
            con.execute("UPDATE cases SET plan_running = 0, plan_error = ? WHERE id = ?", (message, case_id))


@router.post("/cases/{case_id}/plan", status_code=202)
def request_plan(case_id: int, tasks: BackgroundTasks):
    """Start preparing the next plan. Poll the case until plan_running is false."""
    with store.connect() as con:
        case = _editable(con, case_id)
        if case["plan_running"]:
            raise HTTPException(409, "A plan is already being prepared.")
        if not _can_plan(case):
            raise HTTPException(409, "Record the result of the current plan before asking for another.")
        con.execute("UPDATE cases SET plan_running = 1, plan_error = NULL WHERE id = ?", (case_id,))
        view = _view(con, case_id)
    tasks.add_task(_run_plan, case_id)
    return view


@router.post("/cases/{case_id}/actions", status_code=201)
def add_action(case_id: int, body: NewAction):
    with store.connect() as con:
        cycle = _current_cycle(_editable(con, case_id))
        if cycle["result"]:
            raise HTTPException(409, "This plan already has a result.")
        cycle_id = con.execute(
            "SELECT id FROM cycles WHERE case_id = ? AND n = ?", (case_id, cycle["n"])
        ).fetchone()["id"]
        store.add_action(con, cycle_id, "user", {**body.model_dump(), "reason": "", "verification": ""})
        return _view(con, case_id)


@router.put("/cases/{case_id}/actions/{action_id}")
def update_action(case_id: int, action_id: int, body: ActionUpdate):
    with store.connect() as con:
        cycle = _current_cycle(_editable(con, case_id))
        if action_id not in [a["id"] for a in cycle["actions"]]:
            raise HTTPException(404, "Action not found in the current plan")
        if cycle["result"]:
            raise HTTPException(409, "This plan already has a result.")
        con.execute(
            "UPDATE actions SET status = ?, owner = ?, due_date = ?, remarks = ? WHERE id = ?",
            (body.status, body.owner, str(body.due_date), body.remarks, action_id),
        )
        return _view(con, case_id)


@router.put("/cases/{case_id}/result")
def record_result(case_id: int, body: Result):
    """Record (or correct) the outcome of the current plan."""
    with store.connect() as con:
        case = _editable(con, case_id)
        cycle = _current_cycle(case)
        if case["status"] == store.REQUIRED and cycle["result"]["satisfactory"]:
            raise HTTPException(409, "This case was reopened. Get the next action plan first.")
        if not any(a["status"] == "done" for a in cycle["actions"]):
            raise HTTPException(409, "Mark at least one action as done before recording the result.")
        if not {d["code"] for d in case["defects"]} <= {d.code for d in body.defects}:
            raise HTTPException(422, "Enter a rejected quantity for every defect in this case (0 if none).")
        result = body.model_dump(mode="json")
        result["rejection_pct"] = store.pct(sum(d.rejected_qty for d in body.defects), body.inspected_qty)
        result["recorded_at"] = store.now()
        con.execute(
            "UPDATE cycles SET result = ? WHERE case_id = ? AND n = ?", (json.dumps(result), case_id, cycle["n"])
        )
        con.execute(
            "UPDATE cases SET status = ? WHERE id = ?",
            (store.VERIFIED if body.satisfactory else store.REQUIRED, case_id),
        )
        return _view(con, case_id)


@router.post("/cases/{case_id}/close")
def close_case(case_id: int, body: Remarks):
    with store.connect() as con:
        if _editable(con, case_id)["status"] != store.VERIFIED:
            raise HTTPException(409, "A case can be closed only after a satisfactory result.")
        con.execute(
            "UPDATE cases SET status = ?, closure_remarks = ?, closed_at = ? WHERE id = ?",
            (store.CLOSED, body.remarks, store.now(), case_id),
        )
        return _view(con, case_id)


@router.post("/cases/{case_id}/reopen")
def reopen_case(case_id: int, body: Remarks):
    with store.connect() as con:
        if _load(con, case_id)["status"] != store.CLOSED:
            raise HTTPException(409, "Only a closed case can be reopened.")
        con.execute(
            "UPDATE cases SET status = ?, reopen_reason = ?, closed_at = NULL WHERE id = ?",
            (store.REQUIRED, body.remarks, case_id),
        )
        return _view(con, case_id)
