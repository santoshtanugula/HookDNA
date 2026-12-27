import http.client
import json
import threading
import unittest

from base import Fresh
from hookdna import app, engine, store


class Page(Fresh):
    def setUp(self):
        super().setUp()
        self.server = app.serve(18765)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.port = self.server.server_port

    def ask(self, how, path, body=None, **head):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=20)
        c.request(how, path, body, {"Content-Type": "application/json", **{k.replace("_", "-"): v for k, v in head.items()}})
        r = c.getresponse()
        return r.status, r.read().decode("utf-8", "replace")

    def do(self, **a):
        code, text = self.ask("POST", "/api/do", json.dumps(a))
        return code, json.loads(text)

    def test_files(self):
        for path in ("/", "/app.js", "/app.css", "/guides.js", "/unbounded.woff2"):
            self.assertEqual(self.ask("GET", path)[0], 200, path)
        for path in ("/../store.py", "/..%2fstore.py", "/keys.json", "/web/app.js"):
            self.assertEqual(self.ask("GET", path)[0], 404, path)

    def test_other_websites_are_refused(self):
        self.assertEqual(self.ask("GET", "/api/all", Host="evil.example")[0], 403)
        self.assertEqual(self.ask("POST", "/api/do", "{}", Origin="http://evil.example")[0], 403)
        self.assertEqual(self.ask("POST", "/api/do", "{}", Content_Type="text/plain")[0], 403)

    def test_settings(self):
        self.assertEqual(self.do(do="settings", values={"niche": "Food", "seconds": 40, "strange": 1})[1]["all"]["settings"]["niche"], "Food")
        for bad in ({"seconds": True}, {"seconds": 1}, {"learn": "always"}, {"times": ["25:00"]}, {"days": []}, {"platforms": ["x"]},
                    {"goals": [{"kind": "likes", "platform": "all", "target": 1, "by": "2027-01-01"}]}, {"goals": [{"kind": "views", "platform": "all", "target": 1, "by": "soon"}]}):
            self.assertEqual(self.do(do="settings", values=bad)[0], 400, bad)

    def test_keys_never_come_back(self):
        code, r = self.do(do="key", name="gemini", value="very-secret")
        self.assertTrue(r["all"]["keys"]["gemini"])
        self.assertNotIn("very-secret", self.ask("GET", "/api/all")[1])
        self.assertFalse(self.do(do="key", name="gemini", value="")[1]["all"]["keys"]["gemini"])
        self.assertEqual(self.do(do="key", name="other", value="x")[0], 400)

    def test_ideas_factors_and_followers(self):
        i = self.do(do="add_idea", title="<b>Hi</b>?")[1]["all"]["ideas"][0]
        self.assertIn("question", i["factors"])
        self.assertEqual(self.do(do="idea", id=i["id"], status="approved", title="New")[1]["all"]["ideas"][0]["title"], "New")
        self.assertEqual(self.do(do="idea", id=i["id"], due="tomorrow")[0], 400)
        self.assertEqual(self.do(do="idea", id=i["id"], post="youtube:none")[0], 400)
        self.assertEqual(self.do(do="add_factor", name="Hands")[0], 200)
        self.assertEqual(self.do(do="add_factor", name="hands")[0], 400)
        self.assertEqual(self.do(do="count", platform="tiktok", followers=12)[1]["all"]["settings"]["setup"], False)
        self.assertEqual(self.do(do="count", platform="tiktok", followers="12")[0], 400)

    def test_own_hooks_can_be_ticked_and_measured(self):
        own = [f["key"] for f in self.do(do="add_factor", name="Shows my hands")[1]["all"]["factors"] if f["kind"] == "own"][0]
        self.do(do="settings", values={"times": ["09:00", "18:00"]})
        rows = "".join(f"v{n},Video {n},2026-01-{n + 1:02},{900 if n < 6 else 100}\n" for n in range(12))
        self.ask("POST", "/api/import", "Content,Video title,Video publish time,Views\n" + rows, Content_Type="application/octet-stream")
        for n in range(12):
            self.do(do="add_idea", title=f"Is it {n}?", factors=[own, "gone"] if n < 5 else [])
        ideas = {i["title"]: i for i in self.do(do="count", platform="youtube", followers=1)[1]["all"]["ideas"]}
        self.assertEqual(ideas["Is it 0?"]["factors"][0], own)
        self.assertIn("question", ideas["Is it 0?"]["factors"])
        self.assertNotIn("gone", ideas["Is it 0?"]["factors"])
        self.do(do="idea", id=ideas["Is it 5?"]["id"], factors=[own])  # forgot to tick it at first
        for n in range(12):
            r = self.do(do="idea", id=ideas[f"Is it {n}?"]["id"], post=f"youtube:v{n}", status="posted")[1]["all"]
        self.assertIn("question", [i for i in r["ideas"] if i["title"] == "Is it 5?"][0]["factors"])  # what the title does stays
        with store.db() as con:
            engine.learn(con)
            f = store.rows(con, "SELECT * FROM factors WHERE key = ?", own)[0]
        self.assertEqual((f["n"], f["ratio"]), (6, 9))
        self.assertEqual(self.do(do="idea", id=ideas["Is it 0?"]["id"], factors="x")[0], 400)

    def test_faults_get_an_answer(self):
        for bad in ({"do": "idea", "id": 10 ** 30}, {"do": "factor", "key": ["x"]}, {"do": "drop_find", "id": {}}):
            self.assertEqual(self.do(**bad)[0], 400, bad)
        (store.home() / "hookdna.db").write_bytes(b"not a database" * 50)
        code, text = self.ask("GET", "/api/all")
        self.assertEqual(code, 500)
        self.assertIn("damaged", text)

    def test_quick_saves_do_not_overwrite_each_other(self):
        new = {"niche": "n", "tone": "t", "audience": "a", "language": "l", "channel": "c", "region": "IN"}
        for _ in range(5):
            self.do(do="settings", values={k: "" for k in new})
            jobs = [threading.Thread(target=self.do, kwargs={"do": "settings", "values": {k: v}}) for k, v in new.items()]
            [j.start() for j in jobs]
            [j.join() for j in jobs]
            with store.db() as con:
                s = store.settings(con)
            self.assertEqual({k: s[k] for k in new}, new)

    def test_unlink_a_video(self):
        self.ask("POST", "/api/import", "Content,Video title,Views\nabc,Hi,5\n", Content_Type="application/octet-stream")
        i = self.do(do="add_idea", title="Hi")[1]["all"]["ideas"][0]["id"]
        self.assertEqual(self.do(do="idea", id=i, post="youtube:abc")[1]["all"]["ideas"][0]["post"], "youtube:abc")
        self.assertIsNone(self.do(do="idea", id=i, post="")[1]["all"]["ideas"][0]["post"])

    def test_a_posted_video_finds_its_idea(self):
        def add(rows):
            return json.loads(self.ask("POST", "/api/import", "Content,Video title,Video publish time,Views\n" + rows, Content_Type="application/octet-stream")[1])
        today = self.do(do="add_idea", title="Why do zips fail?")[1]["all"]["ideas"][0]["due"][:10]
        r = add(f"new,WHY do zips fail?! #shorts,{today},50\nold,Why do zips fail?,2020-01-01,9\n")
        idea = r["all"]["ideas"][0]
        self.assertEqual((r["got"]["linked"], idea["post"], idea["status"]), (1, "youtube:new", "posted"))
        self.do(do="idea", id=idea["id"], post="", status="made")  # the wrong one, says the person
        r = add(f"new,Why do zips fail?,{today},60\n")
        self.assertEqual((r["got"]["linked"], r["all"]["ideas"][0]["post"]), (0, None))

    def test_import_and_sample(self):
        head = {"Content_Type": "application/octet-stream"}
        self.assertEqual(self.ask("POST", "/api/import", "Content,Video title,Views\nabc,Hi,5\n", **head)[0], 200)
        self.assertEqual(self.ask("POST", "/api/import", "junk", **head)[0], 400)
        self.assertGreater(len(self.do(do="demo", on=True)[1]["all"]["posts"]), 100)
        self.assertEqual(self.ask("POST", "/api/import", "Content,Views\nx,5\n", **head)[0], 400)
        ask = [x for x in self.do(do="factor", key="question", state="on")[1]["all"]["log"] if x["factor"] == "question"]
        self.assertEqual(ask[0]["status"], "done")
        self.assertEqual(len(self.do(do="demo", on=False)[1]["all"]["posts"]), 1)
        self.assertEqual(self.do(do="forget")[1]["all"]["posts"], [])

    def test_nonsense(self):
        for a in ({"do": "x"}, {"do": "factor", "key": "x"}, {"do": "answer", "id": 9}, {"do": "find", "url": "https://evil.example"}, {"do": "run", "only": "x"}):
            self.assertEqual(self.do(**a)[0], 400, a)
        self.assertEqual(self.ask("POST", "/api/do", "[1]")[0], 400)
        self.assertEqual(self.ask("POST", "/api/do", "{")[0], 400)


if __name__ == "__main__":
    unittest.main()
