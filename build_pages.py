"""Build the GitHub Pages client from the same UI and synthetic API fixtures."""

import os, json, shutil, subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

with TemporaryDirectory() as tmp:
    os.environ["DATABASE_URL"] = "sqlite:///" + str(Path(tmp) / "demo.db")
    os.environ.pop("FARO_ADMIN_PASSWORD", None)
    os.environ["FARO_HTTPS"] = "0"
    from fastapi.testclient import TestClient
    from api.main import app

    with TestClient(app) as c:
        c.post("/api/session", headers={"X-Faro": "1"}).raise_for_status()
        state = c.get("/api/state").json()
        assert len(state["products"]) == 9 and len(state["orders"]) == 221
        state = {
            k: state[k]
            for k in (
                "role",
                "version",
                "products",
                "orders",
                "events",
                "today",
                "protected",
                "transitions",
                "undo",
            )
        }
        Path("docs/sample.json").write_text(
            json.dumps(state, ensure_ascii=False, separators=(",", ":"))
        )
shutil.copyfile("examples/faro-500.xlsx", "docs/faro-500.xlsx")
subprocess.run(
    [
        "npm",
        "run",
        "build",
        "--",
        "--mode",
        "pages",
        "--base",
        "./",
        "--outDir",
        "../docs",
        "--assetsDir",
        "assets",
    ],
    cwd="web",
    check=True,
)
