import io
import json
import re
import shutil
import subprocess
import unittest
import zipfile
from datetime import date, timedelta

from base import ROOT, Fresh
from hookdna import store, tracking

YT = 'Content,Video title,Video publish time,Duration,Views,Likes,Average percentage viewed (%)\nTotal,,,,"1,500",30,\nabc,"One, two","Dec 1, 2026",30,1000,20,61.5\ndef,Three,"Dec 2, 2026",40,500,10,50\n'
TOTALS = "Date,Views,Subscribers\n2026-12-01,10,1\n2026-12-02,20,2\n2026-12-03,0,0\n"
CHART = "Date,Content,Video title,Views\n2026-12-01,abc,x,5\n"
FB = '\ufeff"Post ID","Page ID","Page name",Title,Description,"Duration (sec)","Publish time",Permalink,"Post type",Date,Views,Reactions,Comments,Shares\n77,1,Shop,,"From the description",20,"12/03/2026 18:05",https://example.com/p,Reel,Lifetime,900,12,3,4\n'
IG = '\ufeff"Post ID","Account ID","Account username","Account name",Description,"Duration (sec)","Publish time",Permalink,"Post type",Date,Views,Reach,Likes,Shares,Follows,Comments,Saves\n88,1,shop,Shop,Hello,15,"12/04/2026 09:00",https://example.com/i,"IG reel",Lifetime,300,200,9,1,0,2,5\n'
TT = '\ufeff"Time","Video title","Video link","Post time","Total likes","Total comments","Total shares","Total views"\n"July 1 - July 28","Cat","https://example.com/v/9","July 16","5","1","0","120"\n'


def zipped(**files):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        for n, t in files.items():
            z.writestr(n + ".csv", t)
    return b.getvalue()


class Exports(Fresh):
    def add(self, raw):
        with store.db() as con:
            return tracking.add_export(con, raw if isinstance(raw, bytes) else raw.encode())

    def post(self, platform):
        with store.db() as con:
            return store.rows(con, "SELECT * FROM posts WHERE platform = ? AND id != 'Total'", platform)

    def test_youtube(self):
        self.assertEqual(self.add(zipped(t=YT, d=TOTALS, c=CHART)), {"platform": "youtube", "videos": 2, "days": 3})
        with store.db() as con:
            s = tracking.series(con, "youtube")
        self.assertEqual(s["views"]["end"], "2026-12-02")  # the newest 0 is not counted yet
        self.assertEqual(s["views"]["values"], [1470, 1480, 1500])
        self.assertEqual(s["followers"]["values"][-1], 3)

    def test_facebook_instagram_tiktok(self):
        for raw, place in ((FB, "facebook"), (IG, "instagram"), (TT, "tiktok")):
            self.assertEqual(self.add(raw), {"platform": place, "videos": 1, "days": 0})
        fb, ig, tt = (self.post(p)[0] for p in ("facebook", "instagram", "tiktok"))
        self.assertEqual((fb["title"], fb["published"], fb["likes"]), ("From the description", "2026-12-03T18:05", 12))
        self.assertEqual((ig["title"], ig["views"]), ("Hello", 300))
        self.assertEqual((tt["title"], tt["views"], tt["published"][5:]), ("Cat", 120, "07-16"))
        self.assertLessEqual(tt["published"], date.today().isoformat())

    def test_missing_column_keeps_old_value(self):
        self.add(YT)
        self.add('Content,Video title,Views\nabc,"One, two",2000\n')
        self.assertEqual([(p["views"], p["likes"]) for p in self.post("youtube") if p["id"] == "abc"], [(2000, 20)])

    def test_bad_files(self):
        for raw in (b"", b"\xff\xfe\x00", b"PKbroken", b"a,b\n1,2\n", b"Content,Video title\nabc,x\n"):
            with self.assertRaises(ValueError):
                self.add(raw)

    def test_typed_followers(self):
        with store.db() as con:
            for back, n in ((14, 100), (0, 240)):
                con.execute("INSERT INTO counts VALUES ('tiktok', ?, ?)", ((date.today() - timedelta(back)).isoformat(), n))
            v = tracking.series(con, "tiktok")["followers"]["values"]
        self.assertEqual((round(v[0]), round(v[-1]), round(v[-1] - v[-8])), (100, 240, 70))

    def test_platforms_together(self):
        t = tracking.together([{"views": {"end": "2026-12-03", "values": [1, 2, 3]}}, {"views": {"end": "2026-12-02", "values": [10, 20]}}])
        self.assertEqual(t["views"], {"end": "2026-12-03", "values": [11, 22, 23]})


@unittest.skipUnless(shutil.which("node"), "needs Node to run the page's own forecast code")
class Forecast(unittest.TestCase):
    def test_known_numbers(self):
        code = re.search(r"// forecast:start.*?\n(.*?)// forecast:end", (ROOT / "src/hookdna/web/app.js").read_text("utf-8"), re.S)[1]
        h = [0]
        for p in (1, 2, 3, 6):
            h += [h[-1] + p * (i + 1) for i in range(7)]
        r = subprocess.run(["node", "-e", f"{code}console.log(JSON.stringify([forecast({h},10),forecast([1,2],10)]))"], capture_output=True, text=True)
        self.assertEqual(json.loads(r.stdout), [{"mean": 3, "lo": 94, "mid": 114, "hi": 144}, None], r.stderr)


@unittest.skipUnless(shutil.which("node"), "needs Node to run the page's own code")
class Picture(unittest.TestCase):
    def test_only_proven_hooks_are_on_it(self):
        code = re.search(r"// winners:start.*?\n(.*?)// winners:end", (ROOT / "src/hookdna/web/app.js").read_text("utf-8"), re.S)[1]
        f = [("luck", 9, "unclear"), ("few", None, "few"), ("worse", .5, "clear"), ("same", 1.05, "clear"), ("hint", 3, "early"), ("b", 1.5, "clear"), ("a", 2, "clear"), ("c", 1.2, "clear")]
        s = json.dumps({"factors": [dict(zip(("name", "ratio", "sure"), x)) for x in f]})
        r = subprocess.run(["node", "-e", f"const S={s};{code}const c={{measureText:t=>({{width:t.length}})}};console.log(JSON.stringify([winners().map(f=>f.name),lines(c,'one two three four five',9),lines(c,'one',9)]))"], capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(json.loads(r.stdout), [["a", "b", "c"], ["one two", "three…"], ["one"]], r.stderr)


if __name__ == "__main__":
    unittest.main()
