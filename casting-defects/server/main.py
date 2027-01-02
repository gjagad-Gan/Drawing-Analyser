"""Casting Defects: one server for the web page (/) and its API (/api)."""

import os
import secrets
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.staticfiles import StaticFiles

import store
from routes import router

load_dotenv()

ACCESS_KEY = os.getenv("APP_API_KEY", "")
if not ACCESS_KEY:
    raise RuntimeError("Set APP_API_KEY to the access key your team will use to open the app.")

store.init()
app = FastAPI(title="Casting Defects")


def verify_key(x_api_key: str = Header("")):
    if not secrets.compare_digest(x_api_key.encode(), ACCESS_KEY.encode()):
        raise HTTPException(401, "Invalid access key")


app.include_router(router, dependencies=[Depends(verify_key)])


@app.get("/health")
def health():
    return {"status": "ok"}


WEB = Path(os.getenv("WEB_DIR", Path(__file__).parent.parent / "web" / "dist"))
if WEB.is_dir():  # absent in development, where Vite serves the page
    app.mount("/", StaticFiles(directory=WEB, html=True))
