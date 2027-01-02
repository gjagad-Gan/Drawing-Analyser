"""
SQLite storage for corrective-action cases, plus uploaded evidence on disk.

Everything lives under DATA_DIR, which must be a persistent disk in production.
"""

from __future__ import annotations

import json
import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator

IST = timezone(timedelta(hours=5, minutes=30))

# Case status values
DATA = "data_collection"      # new, no plan yet
PLANNED = "action_planned"    # plan issued, waiting for implementation and results
REQUIRED = "action_required"  # result not satisfactory (or reopened): next plan needed
VERIFIED = "verified"         # result satisfactory, ready to close
CLOSED = "closed"

SCHEMA = """
CREATE TABLE IF NOT EXISTS cases (
  id INTEGER PRIMARY KEY,
  action_no TEXT NOT NULL UNIQUE,
  plant INTEGER NOT NULL,
  year INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  part_number TEXT NOT NULL,
  part_name TEXT NOT NULL,
  customer TEXT NOT NULL,
  material TEXT NOT NULL,
  description TEXT NOT NULL,
  reported_by TEXT NOT NULL,
  inspected_qty INTEGER NOT NULL,
  defects TEXT NOT NULL,
  target_pct REAL,
  evidence TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL,
  plan_running INTEGER NOT NULL DEFAULT 0,
  plan_error TEXT,
  reopen_reason TEXT,
  closure_remarks TEXT,
  created_at TEXT NOT NULL,
  closed_at TEXT,
  UNIQUE (plant, year, seq)
);
CREATE TABLE IF NOT EXISTS cycles (
  id INTEGER PRIMARY KEY,
  case_id INTEGER NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  n INTEGER NOT NULL,
  plan TEXT NOT NULL,
  files_not_read TEXT NOT NULL,
  result TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (case_id, n)
);
CREATE TABLE IF NOT EXISTS actions (
  id INTEGER PRIMARY KEY,
  cycle_id INTEGER NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  details TEXT NOT NULL,
  reason TEXT NOT NULL,
  department TEXT NOT NULL,
  verification TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  owner TEXT NOT NULL DEFAULT '',
  due_date TEXT NOT NULL DEFAULT '',
  remarks TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY,
  case_id INTEGER NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  cycle_n INTEGER,
  name TEXT NOT NULL,
  stored TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  uploaded_at TEXT NOT NULL
);
"""


def data_dir() -> Path:
    return Path(os.getenv("DATA_DIR", "data"))


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    """One transaction: commits on success, rolls back on error. Writers queue up."""
    con = sqlite3.connect(data_dir() / "defects.db", timeout=30, isolation_level=None)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    con.execute("BEGIN IMMEDIATE")
    try:
        yield con
        con.execute("COMMIT")
    except BaseException:
        con.execute("ROLLBACK")
        raise
    finally:
        con.close()


def init() -> None:
    (data_dir() / "files").mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(data_dir() / "defects.db")
    con.executescript(SCHEMA)
    # A plan that was being written when the server stopped will never finish.
    con.execute(
        "UPDATE cases SET plan_running = 0, plan_error = ? WHERE plan_running = 1",
        ("The server restarted while the plan was being prepared. Please try again.",),
    )
    con.commit()
    con.close()


def create_case(con: sqlite3.Connection, c: dict[str, Any]) -> int:
    year = datetime.now(IST).year
    seq = con.execute(
        "SELECT COALESCE(MAX(seq), 0) + 1 FROM cases WHERE plant = ? AND year = ?",
        (c["plant"], year),
    ).fetchone()[0]
    cur = con.execute(
        """INSERT INTO cases (action_no, plant, year, seq, part_number, part_name, customer, material,
             description, reported_by, inspected_qty, defects, target_pct, status, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (
            f"IAN-P{c['plant']}-{year}-{seq:04d}", c["plant"], year, seq, c["part_number"],
            c["part_name"], c["customer"], c["material"], c["description"], c["reported_by"],
            c["inspected_qty"], json.dumps(c["defects"]), c["target_pct"], DATA, now(),
        ),
    )
    return cur.lastrowid


def find_open_case(con: sqlite3.Connection, plant: int, part_number: str) -> sqlite3.Row | None:
    return con.execute(
        """SELECT id, action_no FROM cases
           WHERE plant = ? AND status != ? AND part_number = ? COLLATE NOCASE ORDER BY id DESC""",
        (plant, CLOSED, part_number),
    ).fetchone()


def pct(rejected: int, inspected: int) -> float:
    return round(100 * rejected / inspected, 2)


def _header(row: sqlite3.Row) -> dict[str, Any]:
    c = dict(row)
    c["defects"] = json.loads(c["defects"])
    c["evidence"] = json.loads(c["evidence"])
    c["plan_running"] = bool(c["plan_running"])
    c["baseline_pct"] = pct(sum(d["rejected_qty"] for d in c["defects"]), c["inspected_qty"])
    return c


def list_cases(con: sqlite3.Connection) -> list[dict[str, Any]]:
    out = []
    for row in con.execute("SELECT * FROM cases ORDER BY id DESC"):
        c = _header(row)
        del c["evidence"]
        last = con.execute(
            "SELECT result FROM cycles WHERE case_id = ? AND result IS NOT NULL ORDER BY n DESC", (c["id"],)
        ).fetchone()
        c["latest_pct"] = json.loads(last["result"])["rejection_pct"] if last else None
        c["cycle_count"] = con.execute("SELECT COUNT(*) FROM cycles WHERE case_id = ?", (c["id"],)).fetchone()[0]
        out.append(c)
    return out


def get_case(con: sqlite3.Connection, case_id: int) -> dict[str, Any] | None:
    row = con.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
    if row is None:
        return None
    c = _header(row)
    c["files"] = [
        dict(f) for f in con.execute(
            "SELECT id, item_key, cycle_n, name, mime, size, uploaded_at FROM files WHERE case_id = ? ORDER BY id",
            (case_id,),
        )
    ]
    c["cycles"] = []
    for cy in con.execute("SELECT * FROM cycles WHERE case_id = ? ORDER BY n", (case_id,)):
        c["cycles"].append({
            "n": cy["n"],
            "created_at": cy["created_at"],
            "plan": json.loads(cy["plan"]),
            "files_not_read": json.loads(cy["files_not_read"]),
            "result": json.loads(cy["result"]) if cy["result"] else None,
            "actions": [
                {k: a[k] for k in a.keys() if k != "cycle_id"}
                for a in con.execute("SELECT * FROM actions WHERE cycle_id = ? ORDER BY id", (cy["id"],))
            ],
        })
    return c


def plan_untouched(cycle: dict[str, Any]) -> bool:
    """True while nobody has started working on the plan, so it may be replaced."""
    return cycle["result"] is None and all(
        a["source"] == "ai" and a["status"] == "open" and not (a["owner"] or a["due_date"] or a["remarks"])
        for a in cycle["actions"]
    )


def save_plan(con: sqlite3.Connection, case_id: int, plan: dict[str, Any], not_read: list[str]) -> None:
    """Add the next cycle, replacing the current one if its plan was never started."""
    case = get_case(con, case_id)
    last = case["cycles"][-1] if case["cycles"] else None
    n = last["n"] + 1 if last else 1
    if last and case["status"] == PLANNED:
        con.execute("DELETE FROM cycles WHERE case_id = ? AND n = ?", (case_id, last["n"]))
        n = last["n"]
    actions = plan.pop("actions")
    cycle_id = con.execute(
        "INSERT INTO cycles (case_id, n, plan, files_not_read, created_at) VALUES (?,?,?,?,?)",
        (case_id, n, json.dumps(plan), json.dumps(not_read), now()),
    ).lastrowid
    for a in actions:
        add_action(con, cycle_id, "ai", a)
    con.execute(
        "UPDATE cases SET status = ?, plan_running = 0, plan_error = NULL WHERE id = ?", (PLANNED, case_id)
    )


def add_action(con: sqlite3.Connection, cycle_id: int, source: str, a: dict[str, Any]) -> None:
    con.execute(
        """INSERT INTO actions (cycle_id, source, type, title, details, reason, department, verification)
           VALUES (?,?,?,?,?,?,?,?)""",
        (cycle_id, source, a["type"], a["title"], a["details"], a["reason"], a["department"], a["verification"]),
    )


def add_file(con: sqlite3.Connection, case_id: int, item_key: str, cycle_n: int | None,
             name: str, mime: str, content: bytes) -> None:
    stored = uuid.uuid4().hex
    (data_dir() / "files" / stored).write_bytes(content)
    con.execute(
        """INSERT INTO files (case_id, item_key, cycle_n, name, stored, mime, size, uploaded_at)
           VALUES (?,?,?,?,?,?,?,?)""",
        (case_id, item_key, cycle_n, name, stored, mime, len(content), now()),
    )
