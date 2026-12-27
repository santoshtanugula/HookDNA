"""The one-page version must give the same answers as the Python engine."""
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from base import ROOT, Fresh
from test_tracking import CHART, FB, IG, TOTALS, TT, YT, zipped

sys.path.insert(0, str(ROOT / "scripts"))
import build_page  # noqa: E402
from hookdna import engine, links, store, tracking  # noqa: E402

NODE = shutil.which("node")


@unittest.skipUnless(NODE, "needs Node")
class Page(Fresh):
    def js(self, base, code, **files):
        d = Path(tempfile.mkdtemp())
        (d / "run.js").write_text(f"const BASE={json.dumps(base)};\n" + (ROOT / "page/engine.js").read_text("utf-8") + "\nconst fs=require('fs'),dir=__dirname+'/';(async()=>{" + code + "})().then(x=>process.stdout.write(JSON.stringify(x)))", "utf-8")
        for n, b in files.items():
            (d / n).write_bytes(b)
        r = subprocess.run([NODE, str(d / "run.js")], capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def test_same_numbers_from_exports(self):
        raws = {"yt": zipped(t=YT, d=TOTALS, c=CHART), "fb": FB.encode(), "ig": IG.encode(), "tt": TT.encode()}
        base = build_page.base()
        out = self.js(base, "const d=Engine.empty(),got=[];for(const f of ['yt','fb','ig','tt'])got.push(await Engine.add(d,new Uint8Array(fs.readFileSync(dir+f))));const s=Object.fromEntries(Engine.PLATFORMS.map(p=>[p,Engine.series(d,p)]));return {got,s,all:Engine.together(Object.values(s)),posts:d.posts}", **raws)
        with tempfile.TemporaryDirectory() as home:
            import os
            os.environ["HOOKDNA_HOME"] = home
            with store.db() as con:
                got = [tracking.add_export(con, r) for r in raws.values()]
                s = {p: tracking.series(con, p) for p in store.PLATFORMS}
                posts = store.rows(con, "SELECT * FROM posts ORDER BY rowid")
        self.assertEqual(out["got"], got)
        self.assertEqual(out["s"], s)
        self.assertEqual(out["all"], tracking.together(list(s.values())))
        self.assertEqual(out["posts"], [{k: v for k, v in p.items() if v is not None} for p in posts])

    def test_same_links_between_ideas_and_videos(self):
        ideas = [(1, "Why do zips fail?", "2026-05-10T18:00", "approved", None), (2, "why do ZIPS fail", "2026-05-20T18:00", "new", None), (3, "ज़िप का राज़", "2026-05-11T18:00", "posted", None),
                 (4, "Skipped one", "2026-05-12T18:00", "skipped", None), (5, "???", "2026-05-13T18:00", "new", None), (6, "Has one", "2026-05-13T18:00", "posted", "youtube:e"), (7, "Too old", "2026-05-14T18:00", "made", None)]
        posts = [("tiktok", "a", "Why do zips fail? #fyp", "2026-05-09"), ("youtube", "b", "WHY do zips fail?!", "2026-05-11T09:00"), ("youtube", "c", "ज़िप का राज़ ❤️ #shorts", "2026-05-11"),
                 ("youtube", "d", "Skipped one", "2026-05-12"), ("youtube", "e", "Has one", "2026-05-13"), ("youtube", "f", "Has one", "2026-05-14"), ("youtube", "g", "Too old", "2026-04-29"), ("youtube", "h", "!!!", "2026-05-13")]
        code = f"const d=Engine.empty();d.ideas={json.dumps([dict(zip(('id', 'title', 'due', 'status', 'post'), i)) for i in ideas])};d.posts={json.dumps([dict(zip(('platform', 'id', 'title', 'published'), p)) for p in posts])};return [Engine.link(d),d.ideas.map(i=>[i.id,i.post,i.status])]"
        out = self.js(build_page.base(), code)
        with tempfile.TemporaryDirectory() as home:
            import os
            os.environ["HOOKDNA_HOME"] = home
            with store.db() as con:
                con.executemany("INSERT INTO ideas (id, title, due, status, post) VALUES (?, ?, ?, ?, ?)", ideas)
                con.executemany("INSERT INTO posts (platform, id, title, published) VALUES (?, ?, ?, ?)", posts)
                got = [links.link(con), [list(r) for r in con.execute("SELECT id, post, status FROM ideas ORDER BY id")]]
        self.assertEqual(out, got)
        self.assertEqual({r[0]: r[1] for r in got[1]}, {1: "youtube:b", 2: "tiktok:a", 3: "youtube:c", 4: None, 5: None, 6: "youtube:e", 7: None})

    def test_same_learning_and_planning(self):
        base = build_page.base()  # leaves HOOKDNA_HOME on the made-up data
        out = self.js(base, "const d=structuredClone(BASE.sample);d.settings={...Engine.empty().settings,...d.settings};const score=Engine.scored(d).map(p=>[p.platform+p.id,p.score]).sort();Engine.learn(d);return {score,factors:d.factors.map(f=>[f.key,f.n,f.ratio,f.sure==='few']).sort(),ideas:Engine.starters(d,12),slots:Engine.slots(d),series:Object.fromEntries(Engine.PLATFORMS.map(p=>[p,Engine.series(d,p)]))}")
        store.demo = True
        with store.db() as con:
            score = sorted([p["platform"] + p["id"], p["score"]] for p in engine.scored(con))
            engine.learn(con)
            factors = sorted([f["key"], f["n"], f["ratio"], f["sure"] == "few"] for f in store.rows(con, "SELECT * FROM factors"))
            ideas, slots = engine.starters(con, 12), engine.free_slots(con)
            series = {p: tracking.series(con, p) for p in store.PLATFORMS}
        self.assertEqual([x[0] for x in out["score"]], [x[0] for x in score])
        for a, b in zip(out["score"], score):
            self.assertAlmostEqual(a[1], b[1])
        for a, b in zip(out["factors"], factors):
            self.assertEqual((a[0], a[1], a[3]), (b[0], b[1], b[3]))
            self.assertAlmostEqual(a[2] or 0, b[2] or 0, delta=0.011)
        self.assertEqual(out["ideas"], json.loads(json.dumps(ideas)))
        self.assertEqual(out["slots"], slots)
        for p in series:
            for kind in series[p]:
                self.assertEqual(out["series"][p][kind]["end"], series[p][kind]["end"])
                for a, b in zip(out["series"][p][kind]["values"], series[p][kind]["values"]):
                    self.assertAlmostEqual(a, b)

    def test_same_traits_in_any_script(self):
        titles = ["पुल क्यों झुकते हैं?", "ज़िप का राज़", "आपकी पहली गलती", "सोना या चाँदी", "३ बातें", "क्यारी में आपसी यात्रा", "వంతెనలు ఎందుకు వంగుతాయి?",
                  "Why వంతెనలు?", "Pul kyun jhukte hain", "How are you؟", "これは何？", "123", ""]
        out = self.js(build_page.base(), f"return {json.dumps(titles)}.map(title=>Engine.traits({{title}}))")
        self.assertEqual(out, [engine.traits({"title": t}) for t in titles])

    def test_page_is_one_file(self):
        page = build_page.build()
        self.assertNotRegex(page, r'<(script|link)[^>]+(src|href)="(?!data:)')
        for js in re.findall(r"<script>(.*?)</script>", page, re.S):
            f = Path(tempfile.mkdtemp()) / "p.js"
            f.write_text(js, "utf-8")
            self.assertEqual(subprocess.run([NODE, "--check", str(f)]).returncode, 0)


if __name__ == "__main__":
    unittest.main()
