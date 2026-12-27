"""One file with everything you made here, to keep or to move to another device. Your keys are never in it."""
from __future__ import annotations
import json
import math
import re
from datetime import date, datetime

from . import engine, research, store

ON, PLACE = ["on", "off"], list(store.PLATFORMS)
# What may be in each table. The one-page version checks with this same list.
SHAPE = {
    "posts": {"platform": PLACE, "id": "need", "title": "text", "published": "day", "seconds": "num", "views": "num", "likes": "num",
              "comments": "num", "shares": "num", "watched": "num", "url": "text"},
    "factors": {"key": "need", "name": "need", "how": "text", "kind": ["measured", "own", "research"], "state": ON, "locked": "int", "n": "int",
                "ratio": "num", "sure": [None, "few", "clear", "early", "unclear"], "seen": "int"},
    "ideas": {"id": "int", "title": "need", "hook": "text", "beats": "list", "factors": "list", "due": "time",
              "status": ["new", "approved", "made", "posted", "skipped"], "source": "text", "post": "text", "test": "int"},
    "log": {"id": "int", "at": "day", "text": "text", "why": "text", "factor": "need", "state": ON, "was": ON, "n": "int",
            "status": ["waiting", "done", "refused", "undone"]},
    "finds": {"id": "int", "url": "link", "platform": PLACE, "title": "text", "channel": "text", "views": "num", "published": "text", "source": "text",
              "note": "text", "hook": "text", "structure": "text", "ending": "text", "factors": "list", "found": "day"},
    "gains": {"platform": PLACE, "day": "day", "views": "num", "followers": "num"},
    "counts": {"platform": PLACE, "day": "day", "followers": "num"},
}
BAD = "That is not a HookDNA backup, or it is damaged. Nothing was changed."


def make(con) -> dict:
    return {"hookdna": 1, "at": date.today().isoformat(), "settings": store.settings(con),
            **{t: store.rows(con, f"SELECT {', '.join(cols)} FROM {t} ORDER BY rowid") for t, cols in SHAPE.items()}}


def clean(kind, v):
    """The value, if it is what this column holds. Raises ValueError."""
    ok = text = isinstance(v, str) and len(v) <= 2000
    if isinstance(kind, list):
        ok = v in kind
    elif kind == "list":
        ok = isinstance(v, list) and len(v) <= 40 and all(isinstance(x, str) and len(x) <= 500 for x in v)
    elif kind == "int":
        v = v or 0
        ok = type(v) is int and 0 <= v < 2 ** 53
    elif kind == "num":
        ok = v is None or type(v) in (int, float) and math.isfinite(v)
    elif kind == "need":
        ok = text and v.strip() != ""
    elif kind == "link":
        ok = text and bool(research.place(v))
    elif kind == "time":
        ok = text and re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d", v) and bool(datetime.fromisoformat(v))
    elif kind == "day":
        ok = v is None or text and re.fullmatch(r"\d{4}-\d\d-\d\d(T\d\d:\d\d)?", v) and bool(datetime.fromisoformat(v))
    elif kind == "text":
        ok = v is None or text
    if not ok:
        raise ValueError(BAD)
    return json.dumps(v) if kind == "list" else v


def restore(con, raw: bytes) -> dict:
    """Put a backup in place of what is here now. Everything is checked first."""
    try:
        d = json.loads(raw.decode("utf-8-sig"))
        if d["hookdna"] != 1:
            raise ValueError
        tables = {t: [[clean(kind, r.get(c)) for c, kind in cols.items()] for r in d[t]] for t, cols in SHAPE.items()}
        chosen = dict(d["settings"])
    except (ValueError, KeyError, TypeError, AttributeError, RecursionError):
        raise ValueError(BAD) from None
    good = {}
    for k, v in chosen.items():  # a brain or a pack that this device does not have is left out
        try:
            good.update(store.check_settings({k: v}))
        except (ValueError, TypeError, AttributeError):
            continue
    for t, rows in tables.items():
        con.execute(f"DELETE FROM {t}")
        con.executemany(f"INSERT OR REPLACE INTO {t} ({', '.join(SHAPE[t])}) VALUES ({', '.join('?' * len(SHAPE[t]))})", rows)
    store.put(con, "settings", {**good, "setup": True})
    engine.seed(con)
    return {"videos": sum(r[1] != "Total" for r in tables["posts"]), "ideas": len(tables["ideas"])}
