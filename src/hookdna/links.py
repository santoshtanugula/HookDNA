"""Which posted video came from which planned idea."""
from __future__ import annotations
import re
from datetime import date, timedelta
from unicodedata import category, normalize

from . import store


def plain(title: str) -> str:
    """A title without its hashtags, capitals, spaces and signs, to see if two are the same."""
    title = re.sub(r"#\S+", "", normalize("NFC", (title or "").split("\n")[0])).lower()
    return "".join(c for c in title if category(c)[0] in "LNM" and c != "\ufe0f")


def link(con) -> int:
    """Give a planned idea its posted video: the same title, posted at most 2 weeks before the planned day. Returns how many."""
    places, apart = store.PLATFORMS, store.get(con, "apart", [])
    ideas = store.rows(con, "SELECT * FROM ideas WHERE status != 'skipped' ORDER BY due, id")
    taken, posts = {i["post"] for i in ideas}, {}
    for p in store.rows(con, "SELECT platform, id, title, published FROM posts WHERE id != 'Total' AND published IS NOT NULL"):
        posts.setdefault(plain(p["title"]), []).append(p)
    n = 0
    for i in ideas:
        since = (date.fromisoformat(i["due"][:10]) - timedelta(14)).isoformat()
        same = [] if i["post"] or not plain(i["title"]) else posts.get(plain(i["title"]), [])
        same = [(places.index(p["platform"]), p["published"], f"{p['platform']}:{p['id']}") for p in same if p["published"] >= since]
        same = sorted(p for p in same if p[2] not in taken and [i["id"], p[2]] not in apart)
        if same:
            taken.add(same[0][2])
            con.execute("UPDATE ideas SET post = ?, status = 'posted' WHERE id = ?", (same[0][2], i["id"]))
            n += 1
    return n
