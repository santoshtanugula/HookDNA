// The Python engine again, for the version that is one private claude.ai page.
// BASE (factor list, idea shapes, defaults, sample) comes from the Python code when the page is built.
'use strict';
const Engine = (() => {
  const PLATFORMS = ['youtube', 'facebook', 'instagram', 'tiktok'], DAY = 864e5, SPAN = 57, ENOUGH = 5, NEAR = 12;
  const pad = n => String(n).padStart(2, '0');
  const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => isoDay(new Date()), stamp = () => { const d = new Date(); return `${isoDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const num = day => Date.UTC(+day.slice(0, 4), day.slice(5, 7) - 1, +day.slice(8, 10)) / DAY;
  const shift = (day, n) => new Date((num(day) + n) * DAY).toISOString().slice(0, 10);
  const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const bad = t => { throw Error(t); };
  const weekday = day => (num(day) + 3) % 7; // 0 is Monday

  function empty() {
    const d = { settings: { ...structuredClone(BASE.defaults) }, factors: [], ideas: [], log: [], finds: [], posts: [], gains: {}, counts: {}, last: null, used: null, id: 1 };
    d.settings.goals[0].by = shift(today(), 90);
    return seed(d);
  }
  function seed(d) {
    for (const [key, name, how, on] of BASE.measured) if (!d.factors.some(f => f.key === key)) d.factors.push({ key, name, how, kind: 'measured', state: on ? 'on' : 'off', locked: 0, n: 0, ratio: null, sure: null, seen: 0 });
    return d;
  }

  // ---- reading exports ----
  const COLUMNS = { id: ['content', 'post id', 'video link'], title: ['video title', 'title', 'description'], published: ['video publish time', 'publish time', 'post time'],
    seconds: ['duration', 'duration (sec)'], views: ['views', 'total views', 'plays', 'impressions'], likes: ['likes', 'total likes', 'reactions'],
    comments: ['comments', 'total comments'], shares: ['shares', 'total shares'], watched: ['average percentage viewed (%)'], url: ['permalink', 'video link'] };
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function when(text) {
    const t = text.trim(); let m;
    const make = (y, mo, d, h, mi) => { const day = `${y}-${pad(mo)}-${pad(d)}`; return shift(day, 0) === day ? day + (h == null ? '' : `T${pad(h)}:${mi}`) : null; };
    if ((m = /^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d\d):(\d\d)(?::\d\d)?)?$/.exec(t))) return make(m[1], +m[2], +m[3], m[4] && +m[4], m[5]);
    if ((m = /^(\d\d?)\/(\d\d?)\/(\d{4})(?: (\d\d?):(\d\d))?$/.exec(t))) return make(m[3], +m[1], +m[2], m[4] && +m[4], m[5]);
    if ((m = /^([A-Za-z]{3,9})\.? (\d\d?)(?:, (\d{4}))?$/.exec(t))) {
      const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1; if (!mo) return null;
      if (m[3]) return make(m[3], mo, +m[2]);
      const y = +today().slice(0, 4); // TikTok leaves the year out: the latest date that is not in the future
      return [y, y - 1].map(x => make(x, mo, +m[2])).find(x => x && x <= today()) || null;
    }
    return null;
  }
  const number = t => { const s = t.replace(/,/g, '').trim(); return s && isFinite(s) ? +s : null; };
  function csv(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += c; i++; } else q = false; } else cell += c; }
      else if (c === '"' && !cell) q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  async function texts(raw) {
    const read = b => { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { bad('That file could not be read as CSV.'); } };
    if (raw[0] !== 0x50 || raw[1] !== 0x4b) return [read(raw)];
    const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), out = [];
    try {
      let e = raw.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
      let at = v.getUint32(e + 16, true);
      for (let n = v.getUint16(e + 10, true); n--;) {
        const how = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), full = v.getUint32(at + 24, true), nl = v.getUint16(at + 28, true), head = v.getUint32(at + 42, true);
        const name = new TextDecoder().decode(raw.subarray(at + 46, at + 46 + nl));
        at += 46 + nl + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
        if (!/\.csv$/i.test(name) || full > 3e7) continue;
        const from = head + 30 + v.getUint16(head + 26, true) + v.getUint16(head + 28, true), body = raw.subarray(from, from + size);
        out.push(read(how ? new Uint8Array(await new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : body));
      }
    } catch { bad('That zip file could not be opened.'); }
    return out;
  }
  async function add(d, raw) {
    const got = { platform: '', videos: 0, days: 0 };
    const index = new Map(d.posts.map((p, i) => [p.platform + ':' + p.id, i]));
    for (const text of await texts(raw)) {
      const [top, ...lines] = csv(text); if (!top) continue;
      const head = top.map(h => h.trim().toLowerCase()), has = h => head.includes(h);
      const where = has('content') ? 'youtube' : has('account username') ? 'instagram' : has('page id') || has('page name') ? 'facebook' : has('video link') ? 'tiktok' : '';
      if (where === 'youtube' && has('date')) continue; // every video on every day, not needed
      if (where) {
        const at = Object.fromEntries(Object.entries(COLUMNS).map(([c, names]) => [c, head.indexOf(names.find(has))]));
        if (at.views < 0) bad('The file has no Views column.');
        for (const r of lines) {
          const id = r.length === head.length && r[at.id].trim(); if (!id) continue;
          const p = { platform: where, id: id.slice(0, 200) };
          for (const [c, i] of Object.entries(at)) if (i >= 0 && c !== 'id') p[c] = c === 'title' ? r[i].trim().slice(0, 160) : c === 'url' ? r[i].trim().slice(0, 500) || null : c === 'published' ? when(r[i]) : number(r[i]);
          if (where === 'facebook' && !p.title && has('description')) p.title = r[head.indexOf('description')].trim().slice(0, 160);
          for (const k in p) if (p[k] == null) delete p[k];
          const k = where + ':' + p.id, i = index.get(k);
          if (i == null) { index.set(k, d.posts.length); d.posts.push(p); } else d.posts[i] = { ...d.posts[i], ...p };
          got.videos += id !== 'Total';
        }
        got.platform = where;
      } else if (has('date') && (has('views') || has('subscribers'))) {
        const y = d.gains.youtube ||= {};
        for (const r of lines) {
          const day = r.length === head.length && when(r[head.indexOf('date')]); if (!day) continue;
          const g = y[day.slice(0, 10)] ||= {};
          for (const [h, c] of [['views', 'views'], ['subscribers', 'followers']]) if (has(h)) { const n = number(r[head.indexOf(h)]); if (n != null) g[c] = n; }
          got.days++; got.platform = 'youtube';
        }
      }
    }
    if (!got.videos && !got.days) bad('No numbers found. Use the export steps for your platform, with the site set to English.');
    return got;
  }

  // ---- numbers over time ----
  function history(gains, total) {
    const days = Object.keys(gains).sort(), end = days.at(-1), span = Math.min(SPAN, num(end) - num(days[0]) + 2), v = [total];
    for (let b = 0; b < span - 1; b++) v.push(v.at(-1) - (gains[shift(end, -b)] || 0));
    return { end, values: v.reverse() };
  }
  const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  function series(d, place) {
    const out = {}, all = d.posts.filter(p => p.platform === place), total = all.find(p => p.id === 'Total')?.views, posts = all.filter(p => p.id !== 'Total');
    for (const kind of ['views', 'followers']) {
      const g = Object.fromEntries(Object.entries(d.gains[place] || {}).filter(([, x]) => x[kind] != null).map(([k, x]) => [k, x[kind]]));
      for (const k of Object.keys(g).sort().reverse().slice(0, 3)) { if (g[k]) break; delete g[k]; } // not counted yet
      if (Object.keys(g).length) out[kind] = history(g, kind === 'views' && total != null ? total : sum(g));
    }
    const typed = d.counts[place] || {}, days = Object.keys(typed).sort();
    if (days.length) {
      const last = typed[days.at(-1)];
      if (out.followers) { const more = last - out.followers.values.at(-1); out.followers.values = out.followers.values.map(v => v + more); }
      else {
        const g = {};
        for (let i = 1; i < days.length; i++) { const n = num(days[i]) - num(days[i - 1]); for (let k = 1; k <= n; k++) g[shift(days[i - 1], k)] = (typed[days[i]] - typed[days[i - 1]]) / n; }
        out.followers = { ...history(days.length > 1 ? g : { [days[0]]: 0 }, last), thin: days.length < 2 };
      }
    }
    const count = {}, seen = {};
    for (const p of posts) if (p.published) { const k = p.published.slice(0, 10); count[k] = (count[k] || 0) + 1; seen[k] = (seen[k] || 0) + (p.views || 0); }
    if (Object.keys(count).length) {
      const end = [...Object.keys(count), ...Object.values(out).map(s => s.end)].sort().at(-1);
      count[end] ??= 0; out.posts = history(count, sum(count));
      if (!out.views) { seen[end] ??= 0; out.views = { ...history(seen, sum(seen)), by_post: true }; }
    }
    return out;
  }
  function together(parts) {
    const out = {};
    for (const kind of ['views', 'followers', 'posts']) {
      const have = parts.map(p => p[kind]).filter(Boolean); if (!have.length) continue;
      const end = have.map(s => s.end).sort().at(-1), size = Math.max(...have.map(s => s.values.length)), total = Array(size).fill(0);
      for (const s of have) { let v = [...s.values, ...Array(num(end) - num(s.end)).fill(s.values.at(-1))]; v = [...Array(size).fill(v[0]), ...v].slice(-size); v.forEach((x, i) => total[i] += x); }
      out[kind] = { end, values: total };
    }
    return out;
  }

  // ---- learning ----
  const hour = p => (p.published || '').length > 10 ? +p.published.slice(11, 13) : null;
  // Is one of these words in the title? Null when it is written in a script the list does not cover.
  const LETTER = '\\p{L}\\p{N}_\\u0900-\\u0963\\u0966-\\u097f', OTHER = /[^\P{L}A-Za-z\u00c0-\u024f\u0900-\u097f]/u;
  const words = list => { const find = RegExp(`(?:^|[^${LETTER}])(?:${list})(?![${LETTER}])`, 'iu'); return p => { const t = p.title.normalize('NFC'); return find.test(t) || (OTHER.test(t) ? null : false); }; };
  const TESTS = {
    short: p => p.seconds ? p.seconds < 35 : null,
    mystery: words('how|why|what|secret|hidden|truth|never|nobody|kyun|kaise|kya|क्यों|कैसे|क्या|राज़?|रहस्य|सच|सच्चाई|कभी नहीं|कोई नहीं'),
    question: p => /[?？؟]/.test(p.title), number: p => /\p{Nd}/u.test(p.title.replace(/#[\p{L}\p{N}_]+/gu, '')),
    versus: words('vs?|versus|or|then and now|better|biggest|ya|बनाम|या|बेहतर|तब और अब|सबसे बड़[ाीे]'), you: words('you|your|aap|tum|apka|aapka|आप|आपक[ाीेो]|तुम|तुम्हार[ाीे]|तुम्हें'),
    brief: p => p.title.length < 45, evening: p => hour(p) == null ? null : hour(p) >= 17 && hour(p) < 21, weekend: p => p.published ? weekday(p.published) > 4 : null,
  };
  const traits = post => { const p = { ...post, title: (post.title || '').split('\n')[0] }; return Object.fromEntries(Object.entries(TESTS).map(([k, t]) => [k, t(p)])); };
  function usual(posts) { // day -> median views of the posts nearest to it, so a growing channel does not flatter its newest posts
    const dated = posts.filter(p => p.published).map(p => [num(p.published), p.views]).sort((a, b) => a[0] - b[0]), out = new Map([[null, median(posts.map(p => p.views))]]);
    for (let i = 0, end; i < dated.length; i = end) {
      const at = dated[i][0], gap = k => Math.abs(dated[k][0] - at);
      for (end = i; end < dated.length && !gap(end);) end++;
      let from = i, to = end; // [from, to) grows to the nearest day on either side; everything on that day counts
      while (to - from <= NEAR && to - from < dated.length) {
        const reach = Math.min(from ? gap(from - 1) : Infinity, to < dated.length ? gap(to) : Infinity);
        while (from && gap(from - 1) <= reach) from--;
        while (to < dated.length && gap(to) <= reach) to++;
      }
      out.set(at, median(dated.slice(from, to).map(x => x[1])));
    }
    return out;
  }
  function scored(d) {
    const old = shift(today(), -3), posts = d.posts.filter(p => p.id !== 'Total' && p.views != null && (!p.published || p.published < old)), out = [];
    for (const place of new Set(posts.map(p => p.platform))) {
      const mine = posts.filter(p => p.platform === place), mid = usual(mine);
      for (const p of mine) { const m = mid.get(p.published ? num(p.published) : null); if (m) out.push({ ...p, score: p.views / m }); }
    }
    return out;
  }
  function compare(yes, no) {
    if (Math.min(yes.length, no.length) < ENOUGH) return [null, 'few'];
    const low = median(no); if (!low) return [null, 'few'];
    const gap = Math.abs(median(yes) - low), pool = [...yes, ...no]; let s = 1, luck = 0;
    const rnd = () => (s = Math.imul(s ^ s >>> 15, s | 1) + 0x6d2b79f5 | 0, ((s ^ s >>> 14) >>> 0) / 4294967296);
    for (let i = 0; i < 400; i++) { // shuffle the labels: how often does luck alone give a gap this big?
      for (let k = pool.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [pool[k], pool[j]] = [pool[j], pool[k]]; }
      luck += Math.abs(median(pool.slice(0, yes.length)) - median(pool.slice(yes.length))) >= gap;
    }
    return [Math.round(median(yes) / low * 100) / 100, luck <= 12 ? 'clear' : luck <= 80 ? 'early' : 'unclear'];
  }
  function learn(d) {
    const mode = d.settings.learn, posts = scored(d).map(p => ({ p, has: traits(p) })), tagged = new Map(d.ideas.filter(i => i.post).map(i => [i.post, i.factors])); let n = 0;
    for (const f of d.factors) {
      let yes = [], no = [];
      for (const { p, has: h } of posts) { const tags = tagged.get(p.platform + ':' + p.id), v = f.kind === 'measured' ? h[f.key] : tags ? tags.includes(f.key) : null; if (v != null) (v ? yes : no).push(p); }
      const total = yes.length, on = l => new Set(l.map(p => p.platform)), a = on(yes), b = on(no); // only platforms with posts of both kinds
      yes = yes.filter(p => b.has(p.platform)).map(p => p.score); no = no.filter(p => a.has(p.platform)).map(p => p.score);
      const [ratio, sure] = compare(yes, no); Object.assign(f, { n: sure === 'few' ? total : yes.length, ratio, sure });
      let to, why;
      if (sure === 'clear' && ratio >= 1.25) [to, why] = ['on', `${yes.length} of your posts with it did ${ratio} times as well as the rest.`];
      else if (sure === 'clear' && ratio <= .8) [to, why] = ['off', `${yes.length} of your posts with it did only ${ratio} times as well as the rest.`];
      else if (f.kind === 'research' && sure === 'few' && f.seen >= 3) [to, why] = ['on', `Seen in ${f.seen} of the videos studied. Not tested on your posts yet.`];
      d.log = d.log.filter(l => l.factor !== f.key || l.status !== 'waiting' || l.why.startsWith('Claude:') || l.state === to);
      for (const l of d.log) if (l.factor === f.key && l.status === 'waiting' && !l.why.startsWith('Claude:')) l.why = why;
      if (mode === 'off' || f.locked || !to || to === f.state) continue;
      const last = d.log.filter(l => l.factor === f.key && l.state === to).at(-1), size = Math.max(yes.length, f.seen);
      if (last && (last.status === 'waiting' || size < last.n + ENOUGH)) continue;
      d.log.push({ id: d.id++, at: today(), text: `${f.name}: switch ${to}`, why, factor: f.key, state: to, was: f.state, n: size, status: mode === 'auto' ? 'done' : 'waiting' });
      if (mode === 'auto') f.state = to;
      n++;
    }
    return n;
  }

  // ---- which posted video is which idea ----
  const plain = title => (title || '').split('\n')[0].normalize('NFC').replace(/#\S+/g, '').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]|\ufe0f/gu, '');
  function link(d) {
    const taken = new Set(d.ideas.map(i => i.status !== 'skipped' && i.post)), posts = new Map(); let n = 0;
    for (const p of d.posts) if (p.id !== 'Total' && p.published) { const k = plain(p.title); if (!posts.has(k)) posts.set(k, []); posts.get(k).push(p); }
    for (const i of d.ideas.filter(i => i.status !== 'skipped' && !i.post && plain(i.title)).sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : a.id - b.id)) {
      const key = p => p.platform + ':' + p.id, at = p => `${PLATFORMS.indexOf(p.platform)} ${p.published} ${key(p)}`;
      const same = (posts.get(plain(i.title)) || []).filter(p => p.published >= shift(i.due.slice(0, 10), -14) && !taken.has(key(p)) && !i.apart?.includes(key(p))).sort((a, b) => at(a) < at(b) ? -1 : 1)[0];
      if (same) { i.post = key(same); i.status = 'posted'; taken.add(i.post); n++; }
    }
    return n;
  }

  // ---- planning ----
  function slots(d) {
    const s = d.settings, now = stamp(), taken = new Set(d.ideas.filter(i => i.status !== 'skipped').map(i => i.due)), out = [];
    for (let k = 0; k < 8; k++) { const day = shift(today(), k); if (s.days.includes(weekday(day))) out.push(...s.times.map(t => `${day}T${t}`).filter(t => t > now && !taken.has(t))); }
    return out;
  }
  const addIdea = (d, i, due, source, test) => d.ideas.push({ id: d.id++, title: String(i.title).slice(0, 200), hook: String(i.hook || '').slice(0, 400), beats: (i.beats || []).map(b => String(b).slice(0, 200)).slice(0, 6), factors: (i.factors || []).slice(0, 8), due, status: d.settings.plan === 'auto' ? 'approved' : 'new', source, post: null, test: +!!test });
  const spread = (n, bold) => Math.floor(n * bold / 100) > Math.floor((n - 1) * bold / 100);
  function starters(d, want) {
    const s = d.settings, topics = s.topics.length ? s.topics : [s.niche]; if (!topics[0]) bad('Add a niche or some topics first.');
    const on = d.factors.filter(f => f.state === 'on').map(f => f.key), off = d.factors.filter(f => f.state === 'off').map(f => f.key), used = new Set(d.ideas.map(i => i.title)), pool = [];
    const shapes = BASE.packs[s.pack] ? BASE.packs[s.pack].ideas.map(x => [x.title, x.hook, x.beats, x.uses.map(n => `p-${s.pack}-${n}`)]) : BASE.ideas.map(x => [...x, []]);
    shapes.forEach(([shape, hook, beats, uses], i) => topics.forEach((t, j) => {
      let title = shape.replaceAll('{t}', () => t); title = title[0].toUpperCase() + title.slice(1); if (used.has(title)) return;
      const h = Object.entries(traits({ title, seconds: s.seconds })).filter(x => x[1]).map(x => x[0]).concat(uses);
      pool.push({ score: h.filter(k => on.includes(k)).length - h.filter(k => off.includes(k)).length, turn: (i + j) % shapes.length, title, hook, beats, factors: h });
    }));
    pool.sort((a, b) => b.score - a.score || a.turn - b.turn || (a.title < b.title ? -1 : 1));
    const out = [], count = {};
    while (pool.length && out.length < want) { // every shape gets its turn before one comes back
      const test = spread(out.length + 1, s.bold); let pick = 0;
      pool.forEach((x, i) => { const a = count[x.hook] || 0, b = count[pool[pick].hook] || 0; if (a < b || a === b && test) pick = i; });
      const [x] = pool.splice(pick, 1); count[x.hook] = (count[x.hook] || 0) + 1; const { title, hook, beats, factors } = x; out.push([{ title, hook, beats, factors }, test]);
    }
    return out;
  }
  const fill = (d, list, source) => { const free = slots(d), n = Math.min(free.length, list.length); list.slice(0, n).forEach(([i, test], k) => addIdea(d, i, free[k], source, test)); return n; };

  function usePack(d, key) {
    for (const f of d.factors) if (/^p-/.test(f.key) && !f.locked) f.state = 'off';
    (BASE.packs[key]?.factors || []).forEach(({ name, how }, n) => {
      const old = d.factors.find(f => f.key === `p-${key}-${n}`);
      if (!old) d.factors.push({ key: `p-${key}-${n}`, name, how, kind: 'own', state: 'on', locked: 0, n: 0, ratio: null, sure: null, seen: 0 }); else if (!old.locked) old.state = 'on';
    });
  }

  // ---- research ----
  function place(url) {
    const m = /^https?:\/\/(?:[\w-]+\.)*(youtube\.com|youtu\.be|facebook\.com|fb\.watch|instagram\.com|tiktok\.com)\//.exec(url);
    if (!m) bad('Paste a full link from YouTube, Facebook, Instagram or TikTok.');
    return { 'youtu.be': 'youtube', 'fb.watch': 'facebook' }[m[1]] || m[1].split('.')[0];
  }
  function addFind(d, url, note, title = '', source = 'you') {
    url = url.trim().slice(0, 500); const platform = place(url), old = d.finds.find(f => f.url === url);
    if (old) { if (source === 'you') old.note = note.slice(0, 600); return 0; }
    if (d.finds.length >= 150) d.finds.shift();
    d.finds.push({ id: d.id++, url, platform, title: title.slice(0, 200), source, note: note.trim().slice(0, 600), hook: null, structure: '', ending: '', factors: [], found: today() });
    return 1;
  }
  function study(d, id, got) {
    const f = d.finds.find(x => x.id === id); if (!f) return;
    const keys = [];
    for (const x of (Array.isArray(got.factors) ? got.factors : []).slice(0, 6)) {
      const name = String(x?.name || '').trim().slice(0, 70); if (!name) continue;
      let old = d.factors.find(y => y.name.toLowerCase() === name.toLowerCase());
      if (!old) d.factors.push(old = { key: 'r-' + name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, ''), name, how: String(x.how || '').slice(0, 300), kind: 'research', state: 'off', locked: 0, n: 0, ratio: null, sure: 'few', seen: 0 });
      keys.push(old.key);
    }
    for (const k of ['hook', 'structure', 'ending']) f[k] = String(got[k] || '').slice(0, 500);
    f.factors = [...new Set(keys)];
    for (const x of d.factors) x.seen = d.finds.filter(y => y.hook != null && y.factors.includes(x.key)).length;
  }

  function check(values) { // same rules as the Python version
    const base = BASE.defaults, out = {}, clock = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t), day = t => typeof t === 'string' && /^\d{4}-\d\d-\d\d$/.test(t) && shift(t, 0) === t;
    const choice = { researcher: [''], planner: [''], research: ['off', 'auto'], learn: ['off', 'ask', 'auto'], plan: ['off', 'ask', 'auto'], brain: ['none', 'claude'], pack: ['', ...Object.keys(BASE.packs)] }, span = { seconds: [5, 600], bold: [0, 100], calls: [0, 500] };
    for (let [k, v] of Object.entries(values)) {
      if (!(k in base)) continue;
      let ok = typeof v === typeof base[k] && Array.isArray(v) === Array.isArray(base[k]);
      if (ok && typeof v === 'string') { v = v.trim().slice(0, 300); ok = choice[k] ? choice[k].includes(v) : k === 'run_at' ? clock(v) : true; }
      else if (ok && span[k]) ok = Number.isInteger(v) && v >= span[k][0] && v <= span[k][1];
      else if (ok && k === 'platforms') { v = PLATFORMS.filter(p => v.includes(p)); ok = v.length > 0; }
      else if (ok && k === 'topics') v = v.map(t => String(t).trim().slice(0, 80)).filter(Boolean).slice(0, 12);
      else if (ok && k === 'times') { ok = v.length > 0 && v.length <= 8 && v.every(clock); v = [...new Set(v)].sort(); }
      else if (ok && k === 'days') { v = [0, 1, 2, 3, 4, 5, 6].filter(x => v.includes(x)); ok = v.length > 0; }
      else if (ok && k === 'goals') ok = v.length > 0 && v.length <= 8 && v.every(g => ['followers', 'views', 'posts'].includes(g.kind) && ['all', ...PLATFORMS].includes(g.platform) && g.target > 0 && g.target < 1e12 && day(g.by));
      if (!ok) bad(`That value does not work for ${BASE.labels[k] || k}.`);
      out[k] = v;
    }
    return out;
  }
  // ---- one file with everything ----
  function backup(d) {
    const flat = o => Object.entries(o).flatMap(([platform, days]) => Object.entries(days).map(([day, x]) => ({ platform, day, ...(typeof x === 'object' ? x : { followers: x }) })));
    const all = { ...d, gains: flat(d.gains), counts: flat(d.counts) };
    return { hookdna: 1, at: today(), settings: d.settings, ...Object.fromEntries(Object.entries(BASE.shape).map(([t, cols]) => [t, all[t].map(r => Object.fromEntries(Object.keys(cols).map(c => [c, r[c] ?? null])))])) };
  }
  function restore(text) { // same rules as the Python version. Everything is checked before anything is replaced.
    const no = () => bad('That is not a HookDNA backup, or it is damaged. Nothing was changed.'), day = t => shift(t.slice(0, 10), 0) === t.slice(0, 10), d = empty();
    const clean = (kind, v) => {
      const text = typeof v === 'string' && v.length <= 2000;
      if (kind === 'int') v = v || 0;
      const ok = Array.isArray(kind) ? kind.includes(v ?? null) : kind === 'list' ? Array.isArray(v) && v.length <= 40 && v.every(x => typeof x === 'string' && x.length <= 500)
        : kind === 'int' ? Number.isSafeInteger(v) && v >= 0 : kind === 'num' ? v == null || Number.isFinite(v) : kind === 'need' ? text && v.trim() : kind === 'link' ? text && place(v)
        : kind === 'time' ? text && /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(v) && day(v) : kind === 'day' ? v == null || text && /^\d{4}-\d\d-\d\d(T([01]\d|2[0-3]):[0-5]\d)?$/.test(v) && day(v) : v == null || text;
      return ok ? v ?? null : no();
    };
    let got, t;
    try {
      got = JSON.parse(text.replace(/^\ufeff/, '')); if (got.hookdna !== 1) no();
      t = Object.fromEntries(Object.entries(BASE.shape).map(([n, cols]) => [n, got[n].map(r => Object.fromEntries(Object.entries(cols).map(([c, kind]) => [c, clean(kind, r[c])])))]));
    } catch { no(); }
    for (const [k, v] of Object.entries(got.settings || {})) try { Object.assign(d.settings, check({ [k]: v })); } catch { /* a brain or a pack this page does not have */ }
    d.settings.setup = true;
    for (const n of ['posts', 'factors', 'ideas', 'log', 'finds']) d[n] = t[n];
    for (const { platform, day, views, followers } of t.gains) (d.gains[platform] ||= {})[day] = { ...(views != null && { views }), ...(followers != null && { followers }) };
    for (const { platform, day, followers } of t.counts) (d.counts[platform] ||= {})[day] = followers;
    d.id = Math.max(0, ...[...d.ideas, ...d.log, ...d.finds].map(x => x.id)) + 1;
    return seed(d);
  }
  return { backup, restore, PLATFORMS, today, stamp, shift, num, empty, seed, add, series, together, scored, compare, learn, link, slots, addIdea, spread, starters, usePack, fill, place, addFind, study, check, traits, when, bad };
})();
if (typeof module !== 'undefined') module.exports = Engine;
