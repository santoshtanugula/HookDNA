"""The learning loop: measure factors on your own posts, suggest changes, fill the plan."""
from __future__ import annotations
import json
import random
import re
from bisect import bisect_left, bisect_right
from datetime import date, datetime, timedelta
from statistics import median
from unicodedata import normalize

from . import packs, store

ENOUGH = 5  # posts needed with a factor, and without it
NEAR = 12  # a post is compared with this many others from around the same day
BETTER, WORSE = 1.25, 0.8


LETTER = r"\w\u0900-\u0963\u0966-\u097f"  # \w leaves out the vowel signs of Hindi, so \b would cut its words in two
OURS = re.compile(r"[A-Za-z\u00c0-\u024f\u0900-\u097f]").match


def words(pattern):
    """Is one of these words in the title? None when it is written in a script the list does not cover."""
    find = re.compile(f"(?<![{LETTER}])(?:{pattern})(?![{LETTER}])", re.I).search

    def test(p):
        t = normalize("NFC", p["title"])
        return True if find(t) else None if any(c.isalpha() and not OURS(c) for c in t) else False
    return test


def hour(p):
    return int(p["published"][11:13]) if len(p["published"] or "") > 10 else None


# key, name, how to use it, on at the start, test on a post (None = cannot tell)
MEASURED = [
    ("short", "Under 35 seconds", "Cut everything that does not move the story on.", True, lambda p: p["seconds"] < 35 if p["seconds"] else None),
    ("mystery", "Starts a mystery", "Open with how, why, what or a secret, and answer it at the end.", True, words("how|why|what|secret|hidden|truth|never|nobody|kyun|kaise|kya|क्यों|कैसे|क्या|राज़?|रहस्य|सच|सच्चाई|कभी नहीं|कोई नहीं")),
    ("question", "Title asks a question", "Ask one question the viewer wants answered.", True, lambda p: bool(re.search("[?？؟]", p["title"]))),
    ("number", "Number in the title", "Promise an exact amount: 3 things, 7 days.", False, lambda p: bool(re.search(r"\d", re.sub(r"#\w+", "", p["title"])))),
    ("versus", "Compares two things", "Put two things side by side and make people pick.", False, words("vs?|versus|or|then and now|better|biggest|ya|बनाम|या|बेहतर|तब और अब|सबसे बड़[ाीे]")),
    ("you", "Speaks to the viewer", "Say you and your, not people and they.", False, words("you|your|aap|tum|apka|aapka|आप|आपक[ाीेो]|तुम|तुम्हार[ाीे]|तुम्हें")),
    ("brief", "Title under 45 characters", "Short enough to read in one glance on a phone.", True, lambda p: len(p["title"]) < 45),
    ("evening", "Posted 5 to 9 in the evening", "Set the posting times in Controls.", False, lambda p: None if hour(p) is None else 17 <= hour(p) < 21),
    ("weekend", "Posted at the weekend", "Set the posting days in Controls.", False, lambda p: datetime.fromisoformat(p["published"]).weekday() > 4 if p["published"] else None),
]
TESTS = {m[0]: m[4] for m in MEASURED}

# Titles that stay correct for one thing or many ("bread", "old clocks").
IDEAS = [
    ("The secret behind {t}", "Show the part nobody sees, close up.", ["The question on screen", "The surprising part", "The answer in one picture"]),
    ("3 things nobody tells you about {t}", "Say number 3 is the strange one.", ["Thing 1, fast", "Thing 2, faster", "Thing 3, with proof"]),
    ("{t}: then and now", "Show both at once, split down the middle.", ["Then", "What changed", "Now, same angle"]),
    ("What is the best thing about {t}?", "Give two choices and make people pick one.", ["Choice one", "Choice two", "Your pick, and why"]),
    ("{t}: cheap or expensive, can you tell?", "Put two in front of the viewer and wait one second.", ["Look at both", "One clue", "The reveal"]),
    ("The hard part about {t}", "Start with the moment it goes wrong.", ["The easy-looking part", "The hidden problem", "How experts do it"]),
    ("Your first mistake with {t}", "Show the mistake before you name it.", ["The mistake", "Why it happens", "The fix"]),
    ("{t} in 30 seconds", "Start a timer on screen.", ["What to know", "Why it matters", "One thing to remember"]),
    ("What changed about {t} this year?", "Show the newest thing first.", ["Before", "The change", "What it means for you"]),
    ("Why do people get {t} wrong?", "Show the wrong way and stop just before it fails.", ["The wrong way", "The reason", "The right way"]),
]


def seed(con) -> None:
    for key, name, how, on, _ in MEASURED:
        con.execute("INSERT OR IGNORE INTO factors (key, name, how, kind, state) VALUES (?, ?, ?, 'measured', ?)",
                    (key, name, how, "on" if on else "off"))


def traits(post: dict) -> dict:
    """Which measured factors a post has: True, False or None for unknown."""
    p = {"seconds": None, "published": None, **post, "title": (post.get("title") or "").split("\n")[0]}
    return {k: t(p) for k, t in TESTS.items()}


def usual(posts: list[dict]) -> dict:
    """Day -> median views of the posts nearest to it, so a growing channel does not flatter its newest posts."""
    dated = sorted((date.fromisoformat(p["published"][:10]).toordinal(), p["views"]) for p in posts if p["published"])
    days = [d for d, _ in dated]
    out = {None: median(p["views"] for p in posts)}
    for at in set(days):
        i = bisect_left(days, at)
        far = sorted(abs(d - at) for d in days[max(0, i - NEAR):bisect_right(days, at) + NEAR])
        reach = far[min(NEAR, len(far) - 1)]  # everything on the furthest day counts too
        out[date.fromordinal(at).isoformat()] = median(v for _, v in dated[bisect_left(days, at - reach):bisect_right(days, at + reach)])
    return out


def scored(con) -> list[dict]:
    """Posts at least 3 days old, each compared with what was usual on its own platform around that time."""
    old = (date.today() - timedelta(3)).isoformat()
    posts = store.rows(con, "SELECT * FROM posts WHERE id != 'Total' AND views IS NOT NULL AND (published IS NULL OR published < ?)", old)
    out = []
    for place in {p["platform"] for p in posts}:
        mine = [p for p in posts if p["platform"] == place]
        mid = usual(mine)
        for p in mine:
            if m := mid[p["published"][:10] if p["published"] else None]:
                out.append({**p, "score": p["views"] / m})
    return out


def compare(having: list[float], without: list[float]) -> tuple:
    """How many times better, and how sure: clear, early or unclear."""
    if min(len(having), len(without)) < ENOUGH:
        return None, "few"
    low = median(without)
    ratio = median(having) / low if low else None
    if ratio is None:
        return None, "few"
    # Shuffle the labels: how often does luck alone give a gap this big?
    gap, pool, rnd = abs(median(having) - low), having + without, random.Random(1)
    luck = 0
    for _ in range(400):
        rnd.shuffle(pool)
        luck += abs(median(pool[:len(having)]) - median(pool[len(having):])) >= gap
    return round(ratio, 2), "clear" if luck <= 12 else "early" if luck <= 80 else "unclear"


def fair(having: list[tuple], without: list[tuple]) -> tuple:
    """Scores from platforms that have posts of both kinds, so one platform's result is not thinned by another's."""
    both = {place for place, _ in having} & {place for place, _ in without}
    return [s for place, s in having if place in both], [s for place, s in without if place in both]


def learn(con, today: date | None = None) -> int:
    """Measure every factor, then suggest or make changes. Returns how many."""
    seed(con)
    mode = store.settings(con)["learn"]
    posts = scored(con)
    has = {id(p): traits(p) for p in posts}
    tagged = {r["post"]: r["factors"] for r in store.rows(con, "SELECT post, factors FROM ideas WHERE post IS NOT NULL")}
    changes = 0
    for f in store.rows(con, "SELECT * FROM factors"):
        yes, no = [], []
        for p in posts:
            tags = tagged.get(f"{p['platform']}:{p['id']}")
            v = has[id(p)][f["key"]] if f["kind"] == "measured" else f["key"] in tags if tags is not None else None
            if v is not None:
                (yes if v else no).append((p["platform"], p["score"]))
        total = len(yes)
        yes, no = fair(yes, no)
        ratio, sure = compare(yes, no)
        con.execute("UPDATE factors SET n = ?, ratio = ?, sure = ? WHERE key = ?", (total if sure == "few" else len(yes), ratio, sure, f["key"]))
        to = why = None
        if sure == "clear" and ratio >= BETTER:
            to, why = "on", f"{len(yes)} of your posts with it did {ratio:g} times as well as the rest."
        elif sure == "clear" and ratio <= WORSE:
            to, why = "off", f"{len(yes)} of your posts with it did only {ratio:g} times as well as the rest."
        elif f["kind"] == "research" and sure == "few" and f["seen"] >= 3:
            to, why = "on", f"Seen in {f['seen']} of the videos studied. Not tested on your posts yet."
        # New numbers: a suggestion still waiting gets the new reason, or goes away. Claude's own words stay.
        con.execute("UPDATE log SET why = ? WHERE factor = ? AND state = ? AND status = 'waiting' AND why NOT LIKE 'Claude:%'", (why, f["key"], to))
        con.execute("DELETE FROM log WHERE factor = ? AND state IS NOT ? AND status = 'waiting' AND why NOT LIKE 'Claude:%'", (f["key"], to))
        if mode == "off" or f["locked"] or to is None or to == f["state"]:
            continue
        last = con.execute("SELECT n, status FROM log WHERE factor = ? AND state = ? ORDER BY id DESC LIMIT 1", (f["key"], to)).fetchone()
        size = max(len(yes), f["seen"])
        if last and (last["status"] == "waiting" or size < last["n"] + ENOUGH):
            continue  # already asked, or you said no and little is new
        change(con, f, to, why, size, "done" if mode == "auto" else "waiting", today)
        changes += 1
    return changes


def change(con, f: dict, to: str, why: str, n: int, status: str, today: date | None = None) -> None:
    con.execute("INSERT INTO log (at, text, why, factor, state, was, n, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                ((today or date.today()).isoformat(), f"{f['name']}: switch {to}", why, f["key"], to, f["state"], n, status))
    if status == "done":
        con.execute("UPDATE factors SET state = ? WHERE key = ?", (to, f["key"]))


def answer(con, entry: int, yes: bool) -> None:
    """Accept or refuse a suggestion, or undo one that was made."""
    e = con.execute("SELECT * FROM log WHERE id = ?", (entry,)).fetchone()
    if not e:
        raise ValueError("That change no longer exists.")
    if e["status"] == "waiting":
        con.execute("UPDATE log SET status = ? WHERE id = ?", ("done" if yes else "refused", entry))
        if yes:
            con.execute("UPDATE factors SET state = ? WHERE key = ?", (e["state"], e["factor"]))
    elif e["status"] == "done" and not yes:
        con.execute("UPDATE log SET status = 'undone' WHERE id = ?", (entry,))
        con.execute("UPDATE factors SET state = ? WHERE key = ?", (e["was"], e["factor"]))


def free_slots(con, now: datetime | None = None) -> list[str]:
    """Posting times in the next 7 days that have no idea yet."""
    s, now = store.settings(con), now or datetime.now()
    taken = {r[0] for r in con.execute("SELECT due FROM ideas WHERE status != 'skipped'")}
    out = []
    for d in range(8):
        day = now.date() + timedelta(d)
        if day.weekday() in s["days"]:
            out += [t for t in (f"{day}T{x}" for x in s["times"]) if t > now.isoformat(timespec="minutes") and t not in taken]
    return out[:56]


def active(con) -> tuple[set, set]:
    f = store.rows(con, "SELECT key, state FROM factors")
    return {x["key"] for x in f if x["state"] == "on"}, {x["key"] for x in f if x["state"] == "off"}


def add_idea(con, idea: dict, due: str, source: str, test: bool = False) -> None:
    status = "approved" if store.settings(con)["plan"] == "auto" else "new"
    con.execute("INSERT INTO ideas (title, hook, beats, factors, due, status, source, test) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (idea["title"][:200], idea.get("hook", "")[:400], json.dumps([str(b)[:200] for b in idea.get("beats", [])][:6]),
                 json.dumps(idea.get("factors", [])[:8]), due, status, source, int(test)))


def starters(con, want: int) -> list[tuple[dict, bool]]:
    """Ideas without any AI: your topics, in shapes that carry the factors you switched on."""
    s = store.settings(con)
    topics = s["topics"] or [s["niche"]]
    if not topics[0]:
        raise ValueError("Add a niche or some topics first.")
    on, off = active(con)
    used = {r[0] for r in con.execute("SELECT title FROM ideas")}
    pack = packs.load().get(s["pack"])
    shapes = [(x["title"], x["hook"], x["beats"], [f"p-{s['pack']}-{n}" for n in x["uses"]]) for x in pack["ideas"]] if pack else [(*x, []) for x in IDEAS]
    pool = []
    for i, (shape, hook, beats, uses) in enumerate(shapes):
        for j, t in enumerate(topics):
            title = shape.replace("{t}", t)
            title = title[0].upper() + title[1:]
            if title in used:
                continue
            has = [k for k, v in traits({"title": title, "seconds": s["seconds"]}).items() if v] + uses
            pool.append((len(on & set(has)) - len(off & set(has)), (i + j) % len(shapes), {"title": title, "hook": hook, "beats": beats, "factors": has}))
    pool.sort(key=lambda x: (-x[0], x[1], x[2]["title"]))
    out, bold, done = [], s["bold"], []
    while pool and len(out) < want:
        n = len(out) + 1
        test = n * bold // 100 > (n - 1) * bold // 100  # spread the experiments evenly
        # Best score first, but every shape gets its turn before one comes back.
        pick = min(range(len(pool)), key=lambda i: (done.count(pool[i][2]["hook"]), -i if test else i))
        idea = pool.pop(pick)[2]
        done.append(idea["hook"])
        out.append((idea, test))
    return out


def fill(con, ideas: list[tuple[dict, bool]], source: str) -> int:
    n = 0
    for (idea, test), due in zip(ideas, free_slots(con)):
        add_idea(con, idea, due, source, test)
        n += 1
    return n
