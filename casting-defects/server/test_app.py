"""End-to-end tests of the defect workflow. Claude is replaced by a local HTTP server."""

import io
import json
import os
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import anthropic
import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook
from PIL import Image

os.environ["APP_API_KEY"] = "k"
os.environ["DATA_DIR"] = tempfile.mkdtemp()  # importing main creates the database

PLAN = {
    "previous_review": "", "summary": "Resin gas.",
    "causes": [{"cause": "High LOI", "likelihood": "high", "evidence": "LOI 3.1%", "how_to_confirm": "Retest"}],
    "actions": [{"type": "corrective", "title": "Lower resin", "details": "3.0 to 2.5%", "reason": "Less gas",
                 "department": "Moulding", "verification": "LOI test"}],
    "trial": "200 pieces", "missing_data": [],
}


@pytest.fixture
def claude(monkeypatch):
    """Fake API. Requests are kept in .seen; .stop_reason and .status can be changed."""
    class State:
        seen, stop_reason, status = [], "end_turn", 200
    state = State()
    state.seen = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            state.seen.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            self.send_response(state.status)
            if state.status != 200:
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(b'{"type":"error","error":{"type":"invalid_request_error","message":"bad pdf"}}')
                return
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            for e in [
                {"type": "message_start", "message": {"id": "m", "type": "message", "role": "assistant", "content": [],
                 "model": "x", "stop_reason": None, "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1}}},
                {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}},
                {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": json.dumps(PLAN)}},
                {"type": "content_block_stop", "index": 0},
                {"type": "message_delta", "delta": {"stop_reason": state.stop_reason, "stop_sequence": None},
                 "usage": {"output_tokens": 9}},
                {"type": "message_stop"},
            ]:
                self.wfile.write(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n".encode())

        def log_message(self, *a):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    import advisor
    fake = anthropic.Anthropic(api_key="test", base_url=f"http://127.0.0.1:{server.server_port}", max_retries=0)
    monkeypatch.setattr(advisor, "_get_client", lambda: fake)
    yield state
    server.shutdown()


@pytest.fixture
def api(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    import store
    import main
    store.init()
    monkeypatch.setattr(main, "ACCESS_KEY", "k")
    return TestClient(main.app, headers={"X-API-Key": "k"})


NEW = {"plant": 1, "part_number": "3049437/4", "inspected_qty": 1000, "target_pct": 2,
       "defects": [{"code": "PS", "rejected_qty": 60}, {"code": "SK", "rejected_qty": 20}]}


def new_case(api, **kw):
    r = api.post("/api/cases", json={**NEW, **kw})
    assert r.status_code == 201, r.text
    return r.json()


def result(rejected, ok):
    return {"inspected_qty": 500, "implemented_on": "2027-01-05", "satisfactory": ok, "observations": "trial",
            "defects": [{"code": "PS", "rejected_qty": rejected}, {"code": "SK", "rejected_qty": 0}]}


def png():
    b = io.BytesIO()
    Image.new("RGBA", (3000, 2000)).save(b, "PNG")
    return b.getvalue()


def plan(api, cid):
    assert api.post(f"/api/cases/{cid}/plan").status_code == 202
    return api.get(f"/api/cases/{cid}").json()  # background task has run by now


def finish_action(api, c):
    a = c["cycles"][-1]["actions"][0]["id"]
    assert api.put(f"/api/cases/{c['id']}/actions/{a}", json={"status": "done", "owner": "QA"}).status_code == 200


def test_requires_key(api):
    assert api.get("/api/cases", headers={"X-API-Key": "no"}).status_code == 401


def test_numbering_per_plant_and_duplicate_part(api):
    a = new_case(api)
    assert a["action_no"].startswith("IAN-P1-") and a["action_no"].endswith("-0001")
    assert a["baseline_pct"] == 8.0
    dup = api.post("/api/cases", json={**NEW, "part_number": " 3049437/4 "})
    assert dup.status_code == 409 and dup.json()["detail"]["case_id"] == a["id"]
    assert new_case(api, allow_duplicate=True)["action_no"].endswith("-0002")
    assert new_case(api, part_number="B")["action_no"].endswith("-0003")
    p2 = new_case(api, plant=2)
    assert "-P2-" in p2["action_no"] and p2["action_no"].endswith("-0001")
    assert len(api.get("/api/cases").json()) == 4


@pytest.mark.parametrize("bad", [
    {"inspected_qty": 0}, {"inspected_qty": 50}, {"part_number": " "}, {"defects": []},
    {"defects": [{"code": "ZZ", "rejected_qty": 1}]}, {"defects": [{"code": "PS", "rejected_qty": 0}]},
    {"defects": [{"code": "PS", "rejected_qty": 1}] * 2},
])
def test_bad_case_rejected(api, bad):
    assert api.post("/api/cases", json={**NEW, **bad}).status_code == 422


def test_full_loop_until_closed(api, claude):
    cid = new_case(api)["id"]
    wb = Workbook(); wb.active.append(["LOI", 3.1]); x = io.BytesIO(); wb.save(x)
    up = lambda key, *f: api.post(f"/api/cases/{cid}/files", data={"item_key": key}, files=[("files", i) for i in f])
    assert up("photos", ("p.png", png()), ("q.png", png())).status_code == 201
    assert up("sand", ("s.xlsx", x.getvalue())).status_code == 201
    assert up("result", ("r.png", png())).status_code == 409  # no plan yet
    api.put(f"/api/cases/{cid}/evidence/pouring", json={"note": "1390 C first mould"})
    api.put(f"/api/cases/{cid}/evidence/core", json={"not_available": True})

    c = plan(api, cid)
    assert c["status"] == "action_planned" and c["plan_error"] is None and c["can_plan"]
    req = claude.seen[0]
    kinds = [b["type"] for b in req["messages"][0]["content"]]
    assert kinds.count("image") == 2
    text = json.dumps(req["messages"])
    assert "LOI,3.1" in text and "1390 C" in text and "Core details (plant says not available)" in text

    # Untouched plan is replaced, not stacked.
    assert len(plan(api, cid)["cycles"]) == 1

    url = f"/api/cases/{cid}"
    assert api.put(f"{url}/result", json=result(20, False)).status_code == 409  # nothing done yet
    finish_action(api, api.get(url).json())
    assert api.post(f"{url}/plan").status_code == 409  # started: needs a result first
    assert api.post(f"{url}/close", json={"remarks": "x"}).status_code == 409
    assert up("result", ("r.png", png())).status_code == 201
    only_ps = {**result(20, False), "defects": [{"code": "PS", "rejected_qty": 1}]}
    assert api.put(f"{url}/result", json=only_ps).status_code == 422
    c = api.put(f"{url}/result", json=result(20, False)).json()
    assert c["status"] == "action_required" and c["cycles"][0]["result"]["rejection_pct"] == 4.0

    c = plan(api, cid)
    assert [cy["n"] for cy in c["cycles"]] == [1, 2]
    sent = claude.seen[-1]["messages"][0]["content"][-1]["text"]
    assert '"rejection_pct": 4.0' in sent and "plan 2" in sent

    finish_action(api, c)
    assert api.put(f"{url}/result", json=result(5, True)).json()["status"] == "verified"
    assert api.post(f"{url}/close", json={"remarks": " "}).status_code == 422
    c = api.post(f"{url}/close", json={"remarks": "Control plan updated"}).json()
    assert c["status"] == "closed" and c["closed_at"]
    assert up("photos", ("p.png", png())).status_code == 409
    assert api.get("/api/cases").json()[0]["latest_pct"] == 1.0

    c = api.post(f"{url}/reopen", json={"remarks": "Came back"}).json()
    assert c["status"] == "action_required" and c["can_plan"]
    assert api.put(f"{url}/result", json=result(5, True)).status_code == 409
    assert len(plan(api, cid)["cycles"]) == 3


def test_plan_failures_are_reported_and_retryable(api, claude):
    cid = new_case(api)["id"]
    claude.status = 400
    c = plan(api, cid)
    assert "bad pdf" in c["plan_error"] and not c["plan_running"] and c["status"] == "data_collection"
    claude.status, claude.stop_reason = 200, "refusal"
    assert "refusal" in plan(api, cid)["plan_error"]
    claude.stop_reason = "end_turn"
    assert plan(api, cid)["plan_error"] is None


def test_missing_claude_key_is_explained(api, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    assert "ANTHROPIC_API_KEY" in plan(api, new_case(api)["id"])["plan_error"]


def test_restart_clears_stuck_plan(api):
    import store
    cid = new_case(api)["id"]
    with store.connect() as con:
        con.execute("UPDATE cases SET plan_running = 1")
    store.init()
    c = api.get(f"/api/cases/{cid}").json()
    assert not c["plan_running"] and "restarted" in c["plan_error"]


def test_files(api):
    cid = new_case(api)["id"]
    up = lambda n, d: api.post(f"/api/cases/{cid}/files", data={"item_key": "photos"}, files={"files": (n, d)})
    for name, data in [("a.exe", b"MZ"), ("a.pdf", b"nope"), ("a.jpg", b"nope"), ("a.xlsx", b"nope")]:
        assert up(name, data).status_code == 415
    f = up("../../a b.png", png()).json()["files"][0]
    assert f["name"] == "a b.png"
    r = api.get(f"/api/files/{f['id']}")
    assert r.content == png() and r.headers["content-type"] == "image/png"
    assert api.delete(f"/api/files/{f['id']}").json()["files"] == []
    assert api.get(f"/api/files/{f['id']}").status_code == 404


def test_unreadable_and_oversized_files_are_named(api, claude, monkeypatch):
    import advisor
    cid = new_case(api)["id"]
    for n, d in [("bad.xlsx", b"PKjunk"), ("big.csv", b"x" * 5000)]:
        api.post(f"/api/cases/{cid}/files", data={"item_key": "sand"}, files={"files": (n, d)})
    monkeypatch.setattr(advisor, "MAX_TOTAL_BYTES", 1000)
    notes = plan(api, cid)["cycles"][0]["files_not_read"]
    assert len(notes) == 2 and any("bad.xlsx" in n for n in notes) and any("big.csv" in n for n in notes)
