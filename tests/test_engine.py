import json
import os
import random
import subprocess
import sys
import unittest
from datetime import date, datetime, timedelta
from pathlib import Path
from unittest import mock

from base import ROOT, Fresh
from hookdna import brain, demo, engine, research, store


def posts(con, n, title, views, start=0, days=10):
    for i in range(n):
        con.execute("INSERT INTO posts (platform, id, title, views, published, seconds) VALUES ('youtube', ?, ?, ?, ?, 50)",
                    (f"{title}{start + i}", title, views + i, (date.today() - timedelta(days)).isoformat()))


class Learning(Fresh):
    def factor(self, con, key="question"):
        return store.rows(con, "SELECT * FROM factors WHERE key = ?", key)[0]

    def test_clear_pattern_is_suggested_once(self):
        with store.db() as con:
            engine.seed(con)
            con.execute("UPDATE factors SET state = 'off' WHERE key = 'question'")
            posts(con, 8, "Is it?", 1000)
            posts(con, 8, "It is", 100)
            engine.learn(con)
            f = self.factor(con)
            self.assertEqual((f["sure"], f["state"]), ("clear", "off"))
            entry = store.rows(con, "SELECT * FROM log WHERE factor = 'question'")
            self.assertEqual((len(entry), entry[0]["status"]), (1, "waiting"))
            engine.answer(con, entry[0]["id"], False)
            engine.learn(con)
            self.assertEqual(con.execute("SELECT count(*) FROM log WHERE factor = 'question'").fetchone()[0], 1)  # a no is respected
            posts(con, 5, "Is it?", 1000, 20)
            engine.learn(con)
            self.assertEqual(con.execute("SELECT count(*) FROM log WHERE factor = 'question'").fetchone()[0], 2)  # until there is news

    def test_waiting_suggestion_follows_new_numbers(self):
        with store.db() as con:
            engine.seed(con)
            con.execute("UPDATE factors SET state = 'off' WHERE key = 'question'")
            posts(con, 8, "Is it?", 1000)
            posts(con, 8, "It is", 100)
            engine.learn(con)
            ask = "SELECT why FROM log WHERE factor = 'question' AND status = 'waiting'"
            first = con.execute(ask).fetchone()[0]
            con.execute("UPDATE posts SET views = views * 3 WHERE title = 'It is'")
            engine.learn(con)
            self.assertNotEqual(con.execute(ask).fetchone()[0], first)
            con.execute("UPDATE posts SET views = 500")
            engine.learn(con)
            self.assertIsNone(con.execute(ask).fetchone())

    def test_auto_lock_and_undo(self):
        with store.db() as con:
            engine.seed(con)
            store.put(con, "settings", {"learn": "auto"})
            con.execute("UPDATE factors SET state = 'off', locked = 1 WHERE key = 'question'")
            posts(con, 8, "Is it?", 1000)
            posts(con, 8, "It is", 100)
            engine.learn(con)
            self.assertEqual(self.factor(con)["state"], "off")
            con.execute("UPDATE factors SET locked = 0")
            engine.learn(con)
            self.assertEqual(self.factor(con)["state"], "on")
            engine.answer(con, con.execute("SELECT id FROM log WHERE factor = 'question'").fetchone()[0], False)
            self.assertEqual(self.factor(con)["state"], "off")

    def test_few_or_new_posts_prove_nothing(self):
        with store.db() as con:
            engine.seed(con)
            posts(con, 4, "Is it?", 1000)
            posts(con, 9, "It is", 100)
            posts(con, 9, "Is it?", 9, 50, days=1)
            engine.learn(con)
            self.assertEqual((self.factor(con)["n"], self.factor(con)["sure"]), (4, "few"))

    def test_other_platforms_do_not_thin_a_result(self):
        with store.db() as con:
            engine.seed(con)
            posts(con, 10, "Is it?", 300)
            posts(con, 10, "It is", 1000)
            for i in range(60):
                con.execute("INSERT INTO posts (platform, id, title, views, published, seconds) VALUES ('tiktok', ?, 'It is', ?, ?, 50)",
                            (f"t{i}", 500 + i, (date.today() - timedelta(10)).isoformat()))
            engine.learn(con)
            f = self.factor(con)
            self.assertAlmostEqual(f["ratio"], .3, delta=.02)
            self.assertEqual((f["sure"], f["n"]), ("clear", 10))

    def test_luck_is_rarely_called_clear(self):
        rnd = random.Random(7)
        hits = sum(engine.compare([rnd.lognormvariate(0, 1) for _ in range(12)], [rnd.lognormvariate(0, 1) for _ in range(12)])[1] == "clear" for _ in range(200))
        self.assertLess(hits, 14)

    def grown(self, con, seed, lift=1.0):
        """A channel that grew tenfold over 60 posts and took up question titles on the way."""
        rnd = random.Random(seed)
        con.execute("DELETE FROM posts")
        con.execute("DELETE FROM log")
        for i in range(60):
            ask = rnd.random() < .1 + .8 * i / 59
            con.execute("INSERT INTO posts (platform, id, title, views, published, seconds) VALUES ('youtube', ?, ?, ?, ?, 50)",
                        (str(i), "Is it?" if ask else "It is", 1000 * 10 ** (i / 59) * rnd.lognormvariate(0, .8) * (lift if ask else 1),
                         (date.today() - timedelta(4 + 3 * (59 - i))).isoformat()))
        engine.learn(con)
        return self.factor(con)

    def test_growth_is_not_credited_to_a_hook(self):
        with store.db() as con:
            clear = sum(self.grown(con, seed)["sure"] == "clear" for seed in range(30))
        self.assertLessEqual(clear, 3)

    def test_a_real_hook_is_still_found_on_a_growing_channel(self):
        with store.db() as con:
            found = [self.grown(con, seed, 3.0) for seed in range(20)]
        self.assertGreaterEqual(sum(f["sure"] == "clear" and f["ratio"] >= engine.BETTER for f in found), 14)

    def test_a_post_is_scored_against_posts_of_its_own_time(self):
        with store.db() as con:
            posts(con, 20, "Then", 100, days=300)
            posts(con, 30, "Now", 10000, days=10)
            con.execute("INSERT INTO posts (platform, id, title, views, published) VALUES ('youtube', 'hit', 'Hit', 300, ?)", ((date.today() - timedelta(299)).isoformat(),))
            con.execute("INSERT INTO posts (platform, id, title, views) VALUES ('youtube', 'undated', 'No date', 10000)")
            score = {p["id"]: p["score"] for p in engine.scored(con)}
        self.assertAlmostEqual(score["hit"], 2.73, delta=.05)
        self.assertAlmostEqual(score["undated"], 1, delta=.05)

    def test_starters_fill_the_right_slots(self):
        with store.db() as con:
            store.put(con, "settings", {"niche": "Food", "topics": ["bread", "spices"], "days": [0, 2], "times": ["18:00"]})
        self.assertEqual(research.plan(), 2)
        self.assertEqual(research.plan(), 0)
        with store.db() as con:
            i = store.rows(con, "SELECT * FROM ideas")
        self.assertEqual({datetime.fromisoformat(x["due"]).weekday() for x in i}, {0, 2})
        self.assertEqual(len({x["title"] for x in i}), 2)

    def test_titles_in_hindi_script(self):
        def has(title):
            return {k for k, v in engine.traits({"title": title}).items() if v}
        self.assertLessEqual({"mystery", "question"}, has("पुल क्यों झुकते हैं?"))
        self.assertIn("mystery", has("ज़िप का राज़"))
        self.assertIn("you", has("आपकी पहली गलती"))
        self.assertIn("versus", has("सोना या चाँदी"))
        self.assertIn("number", has("३ बातें"))
        self.assertFalse({"mystery", "you", "versus"} & has("क्यारी में आपसी यात्रा"))  # those words inside longer ones

    def test_words_in_other_scripts_are_unknown_not_missing(self):
        t = engine.traits({"title": "వంతెనలు ఎందుకు వంగుతాయి?"})
        self.assertEqual([t[k] for k in ("mystery", "you", "versus", "question")], [None, None, None, True])
        self.assertTrue(engine.traits({"title": "Why వంతెనలు?"})["mystery"])

    def test_sample_leaves_real_data_alone(self):
        with store.db() as con:
            posts(con, 1, "Mine", 5)
        store.demo = True
        demo.build()
        store.demo = False
        with store.db() as con:
            self.assertEqual(con.execute("SELECT count(*) FROM posts").fetchone()[0], 1)


class Home(Fresh):
    def test_ipad_cannot_write_to_its_home_folder(self):
        base = Path(os.environ.pop("HOOKDNA_HOME"))
        with mock.patch.object(Path, "home", return_value=base):
            self.assertEqual(store.home(), base / ".hookdna")
            with mock.patch.object(os, "access", return_value=False):
                self.assertEqual(store.home(), base / "Documents" / ".hookdna")


class Brains(Fresh):
    def setUp(self):
        super().setUp()
        store.set_secret("gemini", "k")
        with store.db() as con:
            engine.seed(con)
            store.put(con, "settings", {"brain": "cloud", "calls": 2, "niche": "Food", "topics": ["bread"]})

    def said(self, value):
        return mock.patch.object(brain, "fetch", return_value={"candidates": [{"content": {"parts": [{"text": json.dumps(value)}]}}]})

    def test_study_reuses_factors(self):
        with store.db() as con:
            for i in range(3):
                research.add_find(con, f"https://www.youtube.com/watch?v={i}", "")
        with self.said({"hook": "h", "factors": [{"name": "Starts a mystery", "how": "x"}, {"name": "Loop", "how": "y"}, "junk"]}) as f:
            self.assertRaises(brain.Problem, research.study)  # stops at the limit of 2 calls
            self.assertIn("fileData", json.dumps(f.call_args[0][1]))
            self.assertNotIn("key=", f.call_args[0][0])
        with store.db() as con:
            self.assertEqual({r["key"]: r["seen"] for r in store.rows(con, "SELECT key, seen FROM factors WHERE seen > 0")}, {"mystery": 2, "r-loop": 2})

    def test_bad_answers_fall_back_to_starters(self):
        with self.said({"ideas": "no"}), self.assertRaises(brain.Problem):
            research.plan()
        with self.said({"ideas": [{"title": ""}]}), self.assertRaises(brain.Problem):
            research.ideas(1)
        with store.db() as con:
            self.assertGreater(con.execute("SELECT count(*) FROM ideas WHERE source = 'starter'").fetchone()[0], 0)

    def test_ideas(self):
        with self.said({"ideas": [{"title": "T", "hook": "h", "beats": ["a"], "factors": ["mystery", "made-up"]}]}):
            self.assertEqual(research.plan(), 1)
        with store.db() as con:
            self.assertEqual(store.rows(con, "SELECT * FROM ideas")[0]["factors"], ["mystery"])

    def test_each_role_uses_its_own_brain(self):
        with store.db() as con:
            store.put(con, "settings", {"brain": "claude", "researcher": "cloud", "planner": "local", "model": "", "calls": 9})
            self.assertFalse(brain.ready(con))
            self.assertTrue(brain.ready(con, "planner"))
        with mock.patch.object(store, "secrets", return_value={"gemini": "k"}), mock.patch.object(brain, "fetch", side_effect=[
                {"candidates": [{"content": {"parts": [{"text": '{"ok": 1}'}]}}]}, {"message": {"content": '{"ok": 2}'}}]) as f:
            self.assertEqual((brain.ask("a", role="researcher"), brain.ask("b", role="planner")), ({"ok": 1}, {"ok": 2}))
            self.assertIn("generativelanguage", f.call_args_list[0][0][0])
            self.assertEqual(f.call_args_list[1][0][1]["model"], "qwen3.5:2b")
            self.assertRaises(brain.Problem, brain.ask, "c")

    def test_search_and_30_day_rule(self):
        store.set_secret("youtube", "secret")
        with store.db() as con:
            con.execute("INSERT INTO finds (url, platform, title, views, source, hook, found) VALUES ('u', 'youtube', 'Old', 5, 'youtube', 'kept', '2020-01-01')")
        answers = [{"items": [{"id": {"videoId": "x1"}}]}, {"items": [{"id": "x1", "snippet": {"title": "New", "channelTitle": "C", "publishedAt": "2026-12-20T00:00:00Z"}, "statistics": {"viewCount": "9"}}]}]
        with mock.patch.object(brain, "fetch", side_effect=answers) as f:
            self.assertEqual(research.search(), 1)
            self.assertNotIn("secret", f.call_args[0][0])
        with store.db() as con:
            old, new = store.rows(con, "SELECT * FROM finds ORDER BY id")
        self.assertEqual((old["title"], old["views"], old["hook"], new["title"]), ("", None, "kept", "New"))

    def test_links(self):
        for bad in ("https://evil.com/youtube.com/", "javascript:alert(1)", "https://notyoutube.com/x"):
            with self.assertRaises(ValueError):
                research.place(bad)
        self.assertEqual([research.place(u) for u in ("https://youtu.be/x", "https://m.facebook.com/r", "https://www.tiktok.com/@a/video/1")], ["youtube", "facebook", "tiktok"])


class Claude(Fresh):
    def test_conversation(self):
        def m(i, how, **p):
            return json.dumps({"jsonrpc": "2.0", "id": i, "method": how, "params": p})
        with store.db() as con:
            store.put(con, "settings", {"niche": "Food"})
        lines = [m(1, "initialize", protocolVersion="2025-06-18"), json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}), m(2, "tools/list"),
                 m(3, "tools/call", name="overview"), m(4, "tools/call", name="add_ideas", arguments={"ideas": [{"title": "Ünï", "hook": "h", "beats": [], "factors": []}]}),
                 m(5, "tools/call", name="save_study", arguments={"id": 99}), m(6, "nope")]
        r = subprocess.run([sys.executable, str(ROOT / "src/hookdna"), "mcp"], input="\n".join(lines).encode(), capture_output=True, timeout=30)
        out = {x["id"]: x for x in map(json.loads, r.stdout.decode().splitlines())}
        self.assertEqual(sorted(out), [1, 2, 3, 4, 5, 6], r.stderr)
        self.assertEqual(len(out[2]["result"]["tools"]), 6)
        self.assertIn("Food", out[3]["result"]["content"][0]["text"])
        self.assertIn("1 ideas", out[4]["result"]["content"][0]["text"])
        self.assertTrue(out[5]["result"]["isError"])
        self.assertIn("error", out[6])
        with store.db() as con:
            self.assertEqual(store.rows(con, "SELECT * FROM ideas")[0]["title"], "Ünï")


if __name__ == "__main__":
    unittest.main()
