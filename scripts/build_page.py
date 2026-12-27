"""Build HookDNA as one HTML page, to be kept as a private page on claude.ai. Works on an iPad, with nothing to install."""
import base64
import json
import os
import re
import sys
import tempfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT / "src"))
from hookdna import __version__, app, backup, demo, engine, packs, store  # noqa: E402


def base() -> dict:
    """Everything the page's engine shares with the Python one."""
    os.environ["HOOKDNA_HOME"] = tempfile.mkdtemp()
    store.demo = True
    demo.build()
    with store.db() as con:
        def nest(table, cols):
            out = {}
            for r in store.rows(con, f"SELECT * FROM {table}"):
                out.setdefault(r["platform"], {})[r["day"]] = {c: r[c] for c in cols} if len(cols) > 1 else r[cols[0]]
            return out
        sample = {"settings": store.get(con, "settings"), "gains": nest("gains", ["views", "followers"]), "counts": nest("counts", ["followers"]),
                  "last": store.get(con, "last"), "used": None, "id": 1000,
                  **{t: store.rows(con, f"SELECT * FROM {t} ORDER BY rowid") for t in ("factors", "ideas", "log", "finds", "posts")}}
    store.demo = False
    return {"version": __version__, "built": date.today().isoformat(), "defaults": store.defaults(), "sample": sample,
            "measured": [m[:4] for m in engine.MEASURED], "ideas": engine.IDEAS, "labels": store.LABELS, "shape": backup.SHAPE, "packs": packs.load()}


def data(name: str, kind: str) -> str:
    return f"data:{kind};base64," + base64.b64encode((app.WEB / name).read_bytes()).decode()


def build() -> str:
    css = re.sub(r"url\((\S+?\.woff2)\)", lambda m: f"url({data(m[1], 'font/woff2')})", (app.WEB / "app.css").read_text("utf-8"))
    js = "\n".join([f"const BASE = {json.dumps(base())};"] + [p.read_text("utf-8").replace("'use strict';", "") for p in (
        ROOT / "page/engine.js", app.WEB / "guides.js", ROOT / "page/page.js", app.WEB / "app.js")])
    page = (app.WEB / "index.html").read_text("utf-8")
    page = page.replace("<title>HookDNA</title>", '<title>HookDNA</title>\n<meta name="claude:search" content="HookDNA: find out why videos in your niche take off, measure it on your own posts, and plan the week.">')
    page = page.replace('<link rel="icon" href="icon.svg">\n', "").replace('<link rel="stylesheet" href="app.css">', f"<style>{css}</style>")
    js = js.replace("icon.svg", data("icon.svg", "image/svg+xml")).replace("</script", "<\\/script")
    return page.replace('<script src="guides.js"></script>\n<script src="app.js"></script>', f"<script>{js}</script>")


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(build(), "utf-8")
    print(sys.argv[1], Path(sys.argv[1]).stat().st_size // 1000, "KB")
