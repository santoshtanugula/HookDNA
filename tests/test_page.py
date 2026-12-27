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
from hookdna import engine, store, tracking  # noqa: E402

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
