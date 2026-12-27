"""A backup must come back the same, on this device and in the one-page version, and a bad file must change nothing."""
import copy
import json
import unittest

from base import Fresh
from hookdna import app, backup, demo, store
from test_page import NODE, Page as OnePage, build_page


def filled():
    """The sample, as if it were somebody's own data."""
    store.demo = True
    demo.build()
    with store.db() as con:
        return backup.make(con)


def spoil(d, table, **change):
    d = copy.deepcopy(d)
    d[table][0].update(change)
    return d


class Backup(Fresh):
    def test_comes_back_the_same(self):
        d = filled()
        self.assertGreater(len(d["posts"]), 100)
        self.assertNotIn("keys", json.dumps(d))
        store.demo = False
        with store.db() as con:
            con.execute("INSERT INTO posts (platform, id) VALUES ('tiktok', 'mine')")
            self.assertEqual(backup.restore(con, json.dumps(d).encode()), {"videos": len(d["posts"]), "ideas": len(d["ideas"])})
            self.assertEqual(backup.make(con), d)
        self.assertEqual(app.state()["settings"], d["settings"])

    def test_a_bad_file_changes_nothing(self):
        d = filled()
        store.demo = False
        with store.db() as con:
            con.execute("INSERT INTO posts (platform, id) VALUES ('tiktok', 'mine')")
        script = "<img src=x onerror=alert(1)>"
        bad = [b"", b"{", b"[]", b"null", b"\xff", b"[" * 100_000, json.dumps({**d, "hookdna": 2}).encode(), json.dumps({**d, "posts": None}).encode(), json.dumps({**d, "ideas": [1]}).encode()]
        bad += [json.dumps(x).encode() for x in (
            spoil(d, "finds", url="javascript:alert(1)//youtube.com/"), spoil(d, "factors", ratio=script), spoil(d, "factors", n=True), spoil(d, "ideas", status=script), spoil(d, "ideas", id=script),
            spoil(d, "ideas", due="2026-13-01T10:00"), spoil(d, "posts", views=float("nan")), spoil(d, "posts", platform="x"), spoil(d, "log", state="x"), spoil(d, "ideas", factors=[1]))]
        for raw in bad:
            with self.assertRaises(ValueError, msg=raw[:80]), store.db() as con:
                backup.restore(con, raw)
        with store.db() as con:
            self.assertEqual([r["id"] for r in store.rows(con, "SELECT id FROM posts")], ["mine"])

    def test_a_brain_this_device_does_not_know_is_left_out(self):
        d = filled()
        d["settings"].update(brain="other", pack="gone", niche="Bread")
        with store.db() as con:
            backup.restore(con, json.dumps(d).encode())
            s = store.settings(con)
        self.assertEqual((s["brain"], s["pack"], s["niche"], s["setup"]), ("none", "", "Bread", True))


@unittest.skipUnless(NODE, "needs Node")
class BothWays(OnePage):
    test_same_numbers_from_exports = test_same_learning_and_planning = test_page_is_one_file = None  # they run in test_page

    def test_the_page_and_the_app_read_each_other(self):
        base, d = build_page.base(), filled()
        d["settings"]["brain"] = "cloud"
        out = self.js(base, "const d=Engine.restore(fs.readFileSync(dir+'b.json','utf8'));return {again:Engine.backup(d),next:d.id,series:Engine.series(d,'youtube')}", **{"b.json": json.dumps(d).encode()})
        d["settings"]["brain"] = "none"  # the page has no Gemini
        day = lambda t: sorted(t, key=lambda r: (r["platform"], r["day"]))  # noqa: E731
        for t in ("gains", "counts"):
            out["again"][t], d[t] = day(out["again"][t]), day(d[t])
        self.assertEqual(out["again"], d)
        self.assertGreater(out["next"], max(x["id"] for t in ("ideas", "log", "finds") for x in d[t]))
        with store.db() as con:
            backup.restore(con, json.dumps(out["again"]).encode())
            self.assertEqual(len(backup.make(con)["posts"]), len(d["posts"]))

    def test_the_page_refuses_the_same_files(self):
        base, d = build_page.base(), filled()
        bad = [{}, [], None, {**d, "hookdna": 2}, {**d, "posts": None}, {**d, "ideas": [1]}, spoil(d, "finds", url="javascript:alert(1)//youtube.com/"), spoil(d, "factors", ratio="<b>"),
               spoil(d, "factors", n=True), spoil(d, "ideas", status="<b>"), spoil(d, "ideas", id="<b>"), spoil(d, "ideas", due="2026-13-01T10:00"), spoil(d, "posts", platform="x"), spoil(d, "ideas", factors=[1])]
        out = self.js(base, "return JSON.parse(fs.readFileSync(dir+'b.json','utf8')).map(x=>{try{Engine.restore(JSON.stringify(x));return 'taken'}catch(e){return e.message}})", **{"b.json": json.dumps(bad).encode()})
        self.assertEqual(out, [backup.BAD] * len(bad))


if __name__ == "__main__":
    unittest.main()
