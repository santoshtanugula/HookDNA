"""The dashboard's server (this computer only), the daily timer and the command line."""
from __future__ import annotations
import argparse
import json
import os
import sqlite3
import sys
import threading
import time
import webbrowser
from datetime import date, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import __version__, backup, brain, demo, engine, links, mcp, packs, research, store, tracking

WEB = Path(__file__).with_name("web")
KINDS = {".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2", ".svg": "image/svg+xml"}
MAX_JSON, MAX_IMPORT = 200_000, 10_000_000
STATUS = ("new", "approved", "made", "posted", "skipped")
job = {"on": False, "step": "", "error": ""}
lock = threading.RLock()


def state() -> dict:
    with store.db() as con:
        engine.seed(con)
        s = store.settings(con)
        have = [p for p in store.PLATFORMS if p in s["platforms"] or con.execute("SELECT 1 FROM posts WHERE platform = ?", (p,)).fetchone()]
        series = {p: tracking.series(con, p) for p in have}
        series["all"] = tracking.together(list(series.values()))
        posts = store.rows(con, "SELECT * FROM posts WHERE id != 'Total' ORDER BY published DESC LIMIT 1000")
        score = {(p["platform"], p["id"]): p["score"] for p in engine.scored(con)}
        for p in posts:
            p["score"] = score.get((p["platform"], p["id"]))
        out = {
            "version": __version__, "demo": store.demo, "packs": packs.load(), "settings": s, "series": series, "posts": posts,
            "finds": store.rows(con, "SELECT * FROM finds ORDER BY id DESC LIMIT 60"),
            "factors": store.rows(con, "SELECT * FROM factors"),
            "ideas": store.rows(con, "SELECT * FROM ideas ORDER BY due"),
            "log": store.rows(con, "SELECT * FROM log ORDER BY id DESC LIMIT 40"),
            "live": store.get(con, "live"), "last": store.get(con, "last"), "used": brain.used(con), "ready": brain.ready(con, "researcher"),
        }
    gb = brain.memory_gb()
    out.update(job=dict(job), keys={k: bool(store.secrets().get(k)) for k in store.KEYS},
               device={"gb": gb, "model": brain.suggested(gb)}, claude=[sys.executable, *([] if getattr(sys, "frozen", False) else [str(Path(__file__).parent)]), "mcp"])  # frozen: HookDNA.exe, which holds its own Python
    return out


def work(only: str = "") -> None:
    try:
        did = research.run(lambda step: job.update(step=step), only)
        job["error"] = " ".join(did["trouble"])
    except Exception as e:  # a background thread has nobody else to tell
        job["error"] = f"Stopped by a fault: {type(e).__name__}."
    finally:
        job.update(on=False, step="")


def start(only: str = "") -> None:
    with lock:
        if job["on"]:
            raise ValueError("A run is already going.")
        job.update(on=True, step="Starting", error="")
    threading.Thread(target=work, args=(only,), daemon=True).start()


def timer() -> None:
    """Once a day, at the time chosen in Controls, while HookDNA is open."""
    while True:
        time.sleep(20)
        try:
            if store.demo or job["on"]:
                continue
            with store.db() as con:
                s, now = store.settings(con), datetime.now()
                due = s["setup"] and not s["paused"] and now.strftime("%H:%M") >= s["run_at"] and store.get(con, "auto") != date.today().isoformat()
                if due:
                    store.put(con, "auto", date.today().isoformat())
            if due:
                start()
        except Exception:  # try again at the next tick
            continue


def text(a: dict, name: str, size: int, need: bool = True) -> str:
    v = a.get(name, "")
    if not isinstance(v, str) or need and not v.strip():
        raise ValueError(f"Fill in: {name}.")
    return v.strip()[:size]


def ticked(con, keys) -> list[str]:
    """The hooks a person ticked on an idea. The measured ones are read from the video itself."""
    if not isinstance(keys, list):
        raise ValueError("Unknown hooks.")
    return [r[0] for r in con.execute("SELECT key FROM factors WHERE kind != 'measured'") if r[0] in keys]


def do(a: dict) -> dict | None:
    """One change from the dashboard. Raises ValueError with words for the person."""
    what = a.get("do")
    if what == "run":
        if a.get("only", "") not in ("", "research", "learn", "plan"):
            raise ValueError("Unknown step.")
        return start(a.get("only", ""))
    if what == "test":
        role = a.get("role", "") if a.get("role") in ("researcher", "planner") else ""
        got = brain.ask('Answer in JSON: {"ok": true}', role=role)
        return {"said": "The brain answered." if got else "Empty answer."}
    if what == "demo":
        if job["on"]:
            raise ValueError("Wait until the run is finished.")
        store.demo = bool(a.get("on"))
        return demo.build() if store.demo else None
    if what == "key":
        return store.set_secret(text(a, "name", 20), text(a, "value", 300, False))
    with lock, store.db() as con:  # one change at a time, or two quick saves overwrite each other
        if what == "settings":
            old, new = store.settings(con), store.check_settings(a.get("values") or {})
            store.put(con, "settings", {**old, **new})
            if new.get("pack", old["pack"]) != old["pack"]:
                packs.use(con, new["pack"])
        elif what == "factor":
            f = con.execute("SELECT * FROM factors WHERE key = ?", (a.get("key"),)).fetchone()
            if not f or a.get("state", "on") not in ("on", "off"):
                raise ValueError("Unknown factor.")
            con.execute("UPDATE factors SET state = ?, locked = ? WHERE key = ?", (a.get("state", f["state"]), int(bool(a.get("locked", f["locked"]))), f["key"]))
            if "state" in a:  # you decided, so an open suggestion about it is settled
                con.execute("UPDATE log SET status = CASE state WHEN ? THEN 'done' ELSE 'refused' END WHERE factor = ? AND status = 'waiting'", (a["state"], f["key"]))
        elif what == "add_factor":
            name = text(a, "name", 70)
            if con.execute("SELECT 1 FROM factors WHERE lower(name) = ?", (name.lower(),)).fetchone():
                raise ValueError("You already have that one.")
            con.execute("INSERT INTO factors (key, name, how, kind, state) VALUES (?, ?, ?, 'own', 'on')", (f"o-{time.time_ns()}", name, text(a, "how", 300, False)))
        elif what == "drop_factor":
            con.execute("DELETE FROM factors WHERE key = ? AND kind != 'measured'", (a.get("key"),))
        elif what == "answer":
            engine.answer(con, a.get("id"), bool(a.get("yes")))
        elif what == "idea":
            i = con.execute("SELECT * FROM ideas WHERE id = ?", (a.get("id"),)).fetchone()
            if not i or a.get("status", "new") not in STATUS:
                raise ValueError("Unknown idea.")
            due = a.get("due", i["due"])
            try:
                datetime.strptime(due, "%Y-%m-%dT%H:%M")
            except (TypeError, ValueError):
                raise ValueError("Pick a day and a time.") from None
            post = a.get("post", i["post"]) or None
            if i["post"] and post != i["post"]:  # you took this video off, so it is not put back by itself
                store.put(con, "apart", store.get(con, "apart", []) + [[i["id"], i["post"]]])
            if post and not con.execute("SELECT 1 FROM posts WHERE platform || ':' || id = ?", (post,)).fetchone():
                raise ValueError("That video is not in your numbers yet.")
            uses = json.loads(i["factors"] or "[]")
            if "factors" in a:
                uses = ticked(con, a["factors"]) + [k for k in uses if k in engine.TESTS]
            con.execute("UPDATE ideas SET title = ?, hook = ?, due = ?, status = ?, post = ?, factors = ? WHERE id = ?",
                        (text({"title": i["title"], **a}, "title", 200), text({"hook": i["hook"], **a}, "hook", 400, False), due, a.get("status", i["status"]), post, json.dumps(uses), i["id"]))
        elif what == "add_idea":
            free = engine.free_slots(con)
            if not free:
                raise ValueError("The next 7 days are full. Add a posting time in Controls.")
            title = text(a, "title", 200)
            engine.add_idea(con, {"title": title, "hook": text(a, "hook", 400, False), "factors": ticked(con, a.get("factors", [])) + [k for k, v in engine.traits({"title": title}).items() if v]}, free[0], "you")
        elif what == "find":
            research.add_find(con, text(a, "url", 500), text(a, "note", 600, False))
        elif what == "drop_find":
            con.execute("DELETE FROM finds WHERE id = ?", (a.get("id"),))
        elif what == "count":
            n = a.get("followers")
            if a.get("platform") not in store.PLATFORMS or type(n) not in (int, float) or not 0 <= n < 1e10:
                raise ValueError("Type how many followers you have.")
            con.execute("INSERT OR REPLACE INTO counts VALUES (?, ?, ?)", (a["platform"], date.today().isoformat(), n))
        elif what == "backup":
            if store.demo:
                raise ValueError("Leave the sample first. It has nothing of yours in it.")
            return backup.make(con)
        elif what == "forget":
            for t in ("posts", "gains", "counts"):
                con.execute(f"DELETE FROM {t}")
        else:
            raise ValueError("Unknown action.")
    return None


def fault(e: Exception) -> str:
    """Words for a problem nobody planned for, so the page always gets an answer."""
    if type(e) is sqlite3.DatabaseError:
        return f"Your data file is damaged. Close HookDNA, rename hookdna.db in {store.home()} and start again."
    return f"That did not work ({type(e).__name__}). Nothing was changed."


class Handler(BaseHTTPRequestHandler):
    def _send(self, code: int, data: bytes, kind: str = "application/json") -> None:
        self.send_response(code)
        self.send_header("Content-Type", kind + ("" if "font" in kind else "; charset=utf-8"))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def _json(self, code: int, value) -> None:
        self._send(code, json.dumps(value).encode())

    def _ours(self) -> bool:
        """Other websites open in the same browser must not reach this server."""
        hosts = {f"{h}:{self.server.server_port}" for h in ("127.0.0.1", "localhost")}
        origin = self.headers.get("Origin")
        return self.headers.get("Host") in hosts and (origin is None or origin in {"http://" + h for h in hosts})

    def do_GET(self) -> None:
        path = self.path.split("?")[0]
        name = "index.html" if path == "/" else path[1:]
        if not self._ours():
            self._json(403, {"error": "Not allowed."})
        elif path == "/api/all":
            try:
                self._json(200, state())
            except sqlite3.Error as e:
                self._json(500, {"error": fault(e)})
        elif name in {p.name for p in WEB.iterdir()}:
            self._send(200, (WEB / name).read_bytes(), KINDS.get(Path(name).suffix, "application/octet-stream"))
        else:
            self._json(404, {"error": "Not found."})

    def do_POST(self) -> None:
        size, kind = self.headers.get("Content-Length", ""), self.headers.get("Content-Type")
        want = {"/api/do": ("application/json", MAX_JSON), "/api/import": ("application/octet-stream", MAX_IMPORT), "/api/restore": ("application/octet-stream", MAX_IMPORT)}.get(self.path)
        if not self._ours() or want and kind != want[0]:
            return self._json(403, {"error": "Not allowed."})
        if not want:
            return self._json(404, {"error": "Not found."})
        if not size.isdecimal() or int(size) > want[1]:
            return self._json(413, {"error": "That file is too large."})
        raw = self.rfile.read(int(size))
        try:
            if self.path == "/api/import":
                if store.demo:
                    raise ValueError("Leave the sample first, then add your file.")
                with store.db() as con:
                    got = tracking.add_export(con, raw)
                    got["linked"] = links.link(con)
                    engine.learn(con)
            elif self.path == "/api/restore":
                if store.demo or job["on"]:
                    raise ValueError("Leave the sample first." if store.demo else "Wait until the run is finished.")
                with lock, store.db() as con:
                    got = backup.restore(con, raw)
            else:
                a = json.loads(raw)
                if not isinstance(a, dict):
                    raise ValueError("Unknown action.")
                got = do(a)
        except (ValueError, brain.Problem) as e:
            return self._json(400, {"error": str(e)})
        except Exception as e:
            return self._json(400, {"error": fault(e)})
        self._json(200, {"got": got, "all": state()})

    def log_message(self, *_) -> None:
        pass


class Server(ThreadingHTTPServer):
    daemon_threads = True
    # On Windows, address reuse would let two copies share one port.
    allow_reuse_address = os.name != "nt"


def serve(port: int) -> Server:
    """Use the port asked for, or the next free one."""
    for p in range(port, port + 20):
        try:
            return Server(("127.0.0.1", p), Handler)
        except OSError:
            continue
    raise SystemExit(f"No free port from {port} to {port + 19}.")


def main() -> None:
    ap = argparse.ArgumentParser(prog="hookdna", description="Find out why videos in your niche take off, and plan what to make next.")
    ap.add_argument("command", nargs="?", choices=("open", "run", "mcp"), default="open", help="open the dashboard (default), run the daily round once, or serve Claude")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-open", action="store_true", help="do not open the browser")
    ap.add_argument("--demo", action="store_true", help="start with made-up numbers")
    a = ap.parse_args()
    if a.command == "mcp":
        return mcp.main()
    if a.command == "run":
        got = research.run(lambda step: print(step, flush=True))
        print("\n".join(got["did"] + ["Problem: " + t for t in got["trouble"]]))
        return
    if a.demo:
        store.demo = True
        demo.build()
    server = serve(a.port)
    url = f"http://127.0.0.1:{server.server_port}/"
    print(f"HookDNA is running at {url}\nYour data: {store.home()}\nKeep this window open while you use HookDNA. Closing it stops the program.", flush=True)
    threading.Thread(target=timer, daemon=True).start()
    if not a.no_open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
