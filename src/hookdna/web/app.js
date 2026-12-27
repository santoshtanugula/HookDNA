'use strict';
let S, view = 'home', goalAt = 0, facShow = 'all', held = null, week = 0, step = 0, draft = null, poll = 0;
let find = { q: '', by: 'published', place: 'all' };
const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const num = n => n == null ? '–' : Math.abs(n) >= 1e4 ? Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n) : Math.round(n).toLocaleString('en');
const rate = n => n < 100 ? +n.toFixed(1) : num(n);
const NAMES = { youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', all: 'All platforms' };
const KIND = { followers: 'followers', views: 'views', posts: 'posts' };
const VIEWS = { home: 'Home', factors: 'Factors', plan: 'Plan', research: 'Research', videos: 'Videos', connect: 'Connect', controls: 'Controls' };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const STATUS = { new: 'Needs a yes', approved: 'Approved', made: 'Made', posted: 'Posted', skipped: 'Skipped' };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, 0)}-${String(d.getDate()).padStart(2, 0)}`;
const plus = (day, n) => { const d = new Date(day + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };
const gap = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
const nice = (day, more = {}) => new Date(day.slice(0, 10) + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...more });
const act = o => `data-do="${esc(JSON.stringify(o))}"`;
const sw = (on, label, o) => `<button class="sw" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}" ${act(o)}></button>`;

// ---------- talking to the server ----------
async function api(path, body, kind) {
  if (window.hookApi) return window.hookApi(path, body); // the one-page version has no server
  let r;
  try { r = await fetch(path, body === undefined ? {} : { method: 'POST', body, headers: { 'Content-Type': kind } }); }
  catch { throw Error('HookDNA is not answering. Is its window still open?'); }
  const j = await r.json();
  if (!r.ok) throw Error(j.error || 'That did not work.');
  return j;
}
async function send(o, done, draw = true) {
  try {
    const r = await api('/api/do', JSON.stringify(o), 'application/json');
    S = r.all;
    if (draw) render();
    if (done || r.got?.said) say(r.got?.said || done); else if (o.do === 'run' && !S.job.on) finished(); else $('#say').className = '';
    watch();
    return true;
  } catch (e) { say(e.message, true); return false; }
}
function say(text, bad) {
  const b = $('#say'); b.textContent = text; b.className = 'up' + (bad ? ' bad' : '');
  clearTimeout(say.t); say.t = setTimeout(() => b.className = '', bad ? 7000 : 3200);
}
const finished = () => say(S.job.error || 'Done. ' + (S.last?.did || []).join(', ') + '.', !!S.job.error);
function watch() { // follow a run while it is going
  clearTimeout(poll);
  if (!S.job.on) return;
  poll = setTimeout(async () => {
    try { S = await api('/api/all'); } catch { return watch(); }
    if (!S.job.on) finished();
    if (!document.activeElement?.matches('main input,main textarea,main select')) render();
    watch();
  }, 1200);
}

// ---------- numbers ----------
// forecast:start (tests read this part)
function forecast(h, left) {
  const weeks = Math.min(4, Math.floor((h.length - 1) / 7)), cur = h.at(-1), pace = [];
  for (let w = 1; w <= weeks; w++) pace.push((h.at(6 - 7 * w) - h.at(-1 - 7 * w)) / 7);
  if (!weeks) return null;
  const mean = pace.reduce((a, b) => a + b) / weeks;
  return { mean, lo: cur + Math.min(...pace) * left, mid: cur + mean * left, hi: cur + Math.max(...pace) * left };
}
// forecast:end
function goalState(g) {
  const s = S.series[g.platform]?.[g.kind], now = s ? s.values.at(-1) : null;
  if (!s) return { now, text: 'No numbers yet. Add your first export in Connect.' };
  const left = Math.max(0, gap(s.end, g.by)), f = s.thin ? null : forecast(s.values, left), short = g.target - now;
  if (short <= 0) return { s, now, left, f, text: 'Goal reached. Time to set a bigger one.' };
  const need = left ? short / left : short, unit = KIND[g.kind];
  if (!f) return { s, now, left, f, text: `You need about ${num(Math.ceil(need))} ${unit} a day. One week of numbers gives you a forecast.` };
  const ok = f.mid >= g.target;
  return { s, now, left, f, ok, text: ok
    ? `On track: at your pace of ${rate(f.mean)} a day you reach about ${num(f.mid)} by ${nice(g.by)}.`
    : `Behind: your pace is ${rate(f.mean)} a day and the goal needs ${rate(need)}. At this pace you reach about ${num(f.mid)}.` };
}
function chart(g, st) {
  if (!st.s || st.s.values.length < 2) return '';
  const v = st.s.values, W = Math.min(760, innerWidth - 32), H = 280, L = 4, R = 74, T = 18, B = 28, ahead = Math.min(st.left, Math.max(v.length, 30));
  const end = st.f ? st.now + st.f.mean * ahead : st.now, show = g.target <= Math.max(...v, end) * 1.7;
  const lo = Math.min(...v), hi = Math.max(...v, end, show ? g.target : 0) || 1, days = v.length - 1 + ahead;
  const x = i => L + i / days * (W - L - R), y = n => T + (hi - n) / (hi - lo || 1) * (H - T - B);
  const pts = v.map((n, i) => `${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(' '), last = v.length - 1;
  const from = plus(st.s.end, -last);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${NAMES[g.platform]} ${KIND[g.kind]}: ${num(v[0])} on ${nice(from)}, ${num(st.now)} on ${nice(st.s.end)}`)}" data-from="${from}">
    <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="#54303a"/>
    ${show ? `<line x1="${L}" x2="${W - R}" y1="${y(g.target)}" y2="${y(g.target)}" stroke="#a8e6d8" stroke-width="1.5"/><text x="${W - R + 8}" y="${y(g.target) + 4}">Goal ${num(g.target)}</text>` : ''}
    <polyline points="${pts}" fill="none" stroke="#ff5a3c" stroke-width="2.5" stroke-linejoin="round"/>
    ${st.f && ahead ? `<line x1="${x(last)}" y1="${y(st.now)}" x2="${x(days)}" y2="${y(end)}" stroke="#ff5a3c" stroke-width="2" stroke-dasharray="3 6" stroke-linecap="round"/>` : ''}
    <circle cx="${x(last)}" cy="${y(st.now)}" r="5" fill="#ff5a3c" stroke="#170a0c" stroke-width="2"/>
    <text class="end" x="${Math.max(40, x(last) - 8)}" y="${Math.max(13, y(st.now) - 12)}" text-anchor="end">${num(st.now)}</text>
    <text x="${L}" y="${H - 6}">${nice(from)}</text><text x="${x(last)}" y="${H - 6}" text-anchor="middle">${nice(st.s.end)}</text>${ahead > 14 ? `<text x="${x(days)}" y="${H - 6}" text-anchor="end">${nice(plus(st.s.end, ahead))}</text>` : ''}
    <line class="cross" y1="${T}" y2="${H - B}" stroke="#f7ebe2" visibility="hidden"/></svg>
    <p class="tip" data-idle="${st.s.by_post ? 'Views are counted on the day each post went out.' : 'Dashed line: where your recent pace leads.'}"></p>`;
}
function hoverChart(e) {
  const svg = e.target.closest?.('.chart'); if (!svg) return;
  const g = S.settings.goals[goalAt], v = S.series[g.platform][g.kind].values, tip = svg.nextElementSibling, line = $('.cross', svg);
  const p = $('polyline', svg).points, x = (e.clientX - svg.getBoundingClientRect().left) * svg.viewBox.baseVal.width / svg.clientWidth;
  if (e.type === 'pointerout') { line.setAttribute('visibility', 'hidden'); tip.textContent = tip.dataset.idle; return; }
  const i = Math.max(0, Math.min(v.length - 1, Math.round((x - p[0].x) / (p[v.length - 1].x - p[0].x) * (v.length - 1))));
  line.setAttribute('x1', p[i].x); line.setAttribute('x2', p[i].x); line.setAttribute('visibility', 'visible');
  tip.textContent = `${nice(plus(svg.dataset.from, i))}: ${num(v[i])} ${KIND[g.kind]}`;
}

// ---------- the helix: every rung is a factor ----------
const still = matchMedia('(prefers-reduced-motion: reduce)');
let turn = 0, tick = 0;
function helix() {
  const f = S.factors;
  return `<svg id="helix" viewBox="0 0 1000 300" preserveAspectRatio="none" role="group" aria-label="Your factors as a strand of DNA">
    <path class="a" fill="none" stroke="#f7ebe2" vector-effect="non-scaling-stroke" stroke-width="2.5"/><path class="b" fill="none" stroke="#a8e6d8" vector-effect="non-scaling-stroke" stroke-width="2.5"/>
    ${f.map(x => `<g role="button" tabindex="0" data-rung="${esc(x.key)}" aria-label="${esc(x.name)}, ${x.state}"><rect class="hit" y="0" height="300" fill="transparent"/><line vector-effect="non-scaling-stroke" stroke-linecap="round" stroke="${x.state === 'on' ? '#ff5a3c' : '#7d5058'}" stroke-width="${x.state === 'on' ? 7 : 3}"/></g>`).join('')}</svg>`;
}
function spin() {
  const el = $('#helix'); if (!el) return;
  if (!still.matches) turn += S.job?.on ? .045 : .008;
  const A = 112, y = (x, s) => 150 + s * A * Math.sin(x / 1000 * Math.PI * 3.4 + turn);
  for (const [c, s] of [['.a', 1], ['.b', -1]]) $(c, el).setAttribute('d', 'M' + Array.from({ length: 81 }, (_, i) => `${i * 12.5} ${y(i * 12.5, s).toFixed(1)}`).join('L'));
  const g = $$('g', el), w = 1000 / g.length;
  g.forEach((r, i) => {
    const x = w * (i + .5), l = $('line', r), h = $('rect', r);
    h.setAttribute('x', x - w / 2); h.setAttribute('width', w);
    l.setAttribute('x1', x); l.setAttribute('x2', x); l.setAttribute('y1', y(x, 1)); l.setAttribute('y2', y(x, -1));
    r.setAttribute('class', r.dataset.rung === held ? 'pick' : '');
  });
}
(function loop() { if (++tick % 2 && S && !document.hidden) spin(); requestAnimationFrame(loop); })();
const proof = f => f.sure === 'few' || f.ratio == null
  ? (f.kind === 'research' ? `Seen in ${f.seen} studied video${f.seen === 1 ? '' : 's'}. Not measured on yours yet.` : `Needs 5 posts with it and 5 without. You have ${f.n} with it.`)
  : `${f.ratio}× your usual views, over ${f.n} posts. ${{ clear: 'Clear pattern.', early: 'Early sign.', unclear: 'Could be luck.' }[f.sure]}`;
function heldBar() {
  const f = S.factors.find(x => x.key === held);
  return f ? `<div><h3>${esc(f.name)}</h3><small>${proof(f)}</small></div><div class="row">${sw(f.state === 'on', f.name, { do: 'factor', key: f.key, state: f.state === 'on' ? 'off' : 'on' })}<button class="flat" data-go="factors">All factors</button></div>`
    : `<p class="mute">Each rung is one factor. ${S.factors.filter(x => x.state === 'on').length} are lit and shape your next videos. Pick one to change it.</p>`;
}

// ---------- pages ----------
const due = i => `${nice(i.due, { weekday: 'short' })}, ${i.due.slice(11)}`;
const ideaCard = i => `<button class="idea ${i.status}" data-idea="${i.id}"><small>${i.due.slice(11)} · ${STATUS[i.status]}${i.test ? ' · Experiment' : ''}</small><h3>${esc(i.title)}</h3><small>${esc(i.hook)}</small></button>`;
const waiting = () => S.log.filter(l => l.status === 'waiting');
const PAGES = {
  home() {
    const s = S.settings, g = s.goals[goalAt] || s.goals[goalAt = 0], st = goalState(g), next = S.ideas.filter(i => i.due > iso(new Date()) && !['skipped', 'posted'].includes(i.status))[0];
    const c = (n, t) => S.ideas.filter(i => n.includes(i.status)).length, busy = S.job.on ? S.job.step : '';
    const line = [
      ['Find', 'Scout', S.finds.length, 'videos to learn from', 'research', /Looking|channel|Start/],
      ['Study', 'Researcher', S.finds.filter(f => f.hook != null).length, 'taken apart', 'research', /Studying/],
      ['Measure', 'Trainer', S.posts.length, 'of your posts', 'learn', /Measuring/],
      ['Plan', 'Planner', c(['new', 'approved']), 'ideas lined up', 'plan', /Planning/],
      ['Make', 'You', c(['made']), 'ready to post'], ['Post', 'You', c(['posted']), 'posted from the plan']];
    const todo = [[S.posts.length, 'Add your own numbers', 'connect'], [S.keys.youtube || S.finds.length, S.web ? 'Paste a video that inspires you' : 'Add a YouTube key or paste a video link', S.web ? 'research' : 'connect'], [s.brain !== 'none', 'Choose a brain, or carry on without one', 'connect']].filter(x => !x[0]);
    return `<section class="hero"><div class="row apart"><h1>${st.now == null ? `Your first <em>${num(g.target)}</em> ${KIND[g.kind]} start here` : `<em>${num(st.now)}</em> of ${num(g.target)} ${KIND[g.kind]}`}</h1>
      ${S.job.on ? `<button class="hot" disabled>${esc(busy)}…</button>` : `<button class="hot" ${act({ do: 'run' })}>Run everything now</button>`}</div>
      ${helix()}<div class="held">${heldBar()}</div></section>
    ${todo.length && !S.demo ? `<section class="stack"><h2>Finish connecting</h2><div class="row">${todo.map(t => `<button data-go="${t[2]}">${t[1]}</button>`).join('')}</div></section>` : ''}
    <section class="stack"><div class="row apart"><h2>Your team</h2><small>${S.web ? 'Your posts are measured when you open this page. Press Run for the rest' : s.paused ? 'Daily run is paused' : `Runs itself every day at ${s.run_at} while HookDNA is open`}${S.last ? `. Last run ${nice(S.last.at)}, ${S.last.at.slice(11)}` : ''}</small></div>
      <ol class="line">${line.map(([n, who, v, t, run, re]) => `<li class="${busy && re?.test(busy) ? 'busy' : ''}"><h3>${n} <span class="who">${who}</span></h3><strong>${num(v)}</strong><small>${t}</small>${run ? `<button ${act({ do: 'run', only: run })} ${S.job.on ? 'disabled' : ''} aria-label="Run ${n}">Run</button>` : `<button data-go="plan">Open</button>`}</li>`).join('')}</ol>
      ${S.last?.trouble?.length ? `<p class="mute">Last run had a problem: ${esc(S.last.trouble.join(' '))}</p>` : ''}</section>
    <div class="two"><section class="stack"><div class="row apart"><h2>Goals</h2><button class="flat" data-go="controls">Change goals</button></div>
      <div class="tabs">${s.goals.map((x, i) => `<button aria-pressed="${i === goalAt}" data-goal="${i}">${num(x.target)} ${KIND[x.kind]}, ${NAMES[x.platform]}</button>`).join('')}</div>
      <p>${st.text}</p>${chart(g, st)}
      ${S.live && !S.demo ? `<small>YouTube shows ${num(S.live.followers)} subscribers and ${num(S.live.views)} views on your channel right now.</small>` : ''}</section>
    <section class="stack"><h2>${waiting().length ? 'Waiting for you' : 'Next up'}</h2>
      ${waiting().slice(0, 4).map(decide).join('') || (next ? '' : `<div class="empty"><p>Nothing planned yet.</p><button class="hot" ${act({ do: 'run', only: 'plan' })}>Plan my week</button></div>`)}
      ${next ? `<small>Next video, ${due(next)}</small>${ideaCard(next)}` : ''}</section></div>`;
  },
  factors() {
    const kinds = { all: 'All', on: 'Switched on', measured: 'Measured', research: 'From research', own: 'Yours' };
    const list = S.factors.filter(f => facShow === 'all' || (facShow === 'on' ? f.state === 'on' : f.kind === facShow)).sort((a, b) => (b.state === 'on') - (a.state === 'on') || (b.ratio || 0) - (a.ratio || 0));
    const past = S.log.filter(l => l.status !== 'waiting').slice(0, 10);
    return `<section class="stack"><div class="row apart"><h1>Factors</h1>${winners().length ? '<button data-card>Share what works</button>' : ''}</div><p class="mute">A factor is one thing a video does, like asking a question. HookDNA compares your posts with and without it, and says when the gap could be luck.</p></section>
    ${waiting().length ? `<section class="stack"><h2>Suggested changes</h2><div class="grid">${waiting().map(decide).join('')}</div></section>` : ''}
    <section><div class="tabs" style="margin-bottom:1rem">${Object.entries(kinds).map(([k, n]) => `<button aria-pressed="${k === facShow}" data-fac="${k}">${n}</button>`).join('')}</div>
      ${list.map(f => { const w = f.ratio == null ? 0 : Math.max(-1, Math.min(1, Math.log2(f.ratio))) * 50; return `<div class="fac ${f.state}">${sw(f.state === 'on', f.name, { do: 'factor', key: f.key, state: f.state === 'on' ? 'off' : 'on' })}
        <div><h3>${esc(f.name)}</h3><small>${esc(f.how)}</small></div>
        <div class="proof stack" style="gap:.35rem">${w ? `<div class="lift"><i style="${w > 0 ? 'left:50%' : `right:50%`};width:${Math.abs(w)}%"></i></div>` : ''}<small>${proof(f)}</small></div>
        <div class="row"><button ${act({ do: 'factor', key: f.key, locked: !f.locked })} aria-pressed="${!!f.locked}">${f.locked ? 'Locked' : 'Lock'}</button>${f.kind === 'measured' ? '' : `<button class="flat" ${act({ do: 'drop_factor', key: f.key })} data-sure="Remove “${esc(f.name)}”?">Remove</button>`}</div></div>`; }).join('') || '<div class="empty">Nothing here yet.</div>'}
      <p class="mute" style="padding-top:.8rem;border-top:1px solid var(--line)">The middle line is your usual result. Locked factors are never changed for you.</p></section>
    <form data-form="add_factor" class="card"><h2>Add your own</h2><p class="mute">Then tick it on the ideas that use it, and link each idea to its video once you posted. That is how it gets measured.</p><div class="pair"><label>Name<input name="name" required maxlength="70" placeholder="Shows my hands"></label><label>How to use it<input name="how" maxlength="300" placeholder="Hands in the first frame, no face"></label></div><div><button class="hot">Add factor</button></div></form>
    ${past.length ? `<section class="stack"><h2>What changed</h2>${past.map(l => `<div class="row apart"><div><h3>${esc(l.text)}</h3><small>${nice(l.at)}. ${esc(l.why)}</small></div>${l.status === 'done' ? `<button ${act({ do: 'answer', id: l.id, yes: false })}>Undo</button>` : `<span class="chip">${l.status === 'undone' ? 'Undone' : 'You said no'}</span>`}</div>`).join('')}</section>` : ''}`;
  },
  plan() {
    const first = plus(iso(new Date()), week * 7), s = S.settings;
    const cols = Array.from({ length: 7 }, (_, i) => plus(first, i)).map(d => {
      const list = S.ideas.filter(i => i.due.startsWith(d)), open = s.days.includes((new Date(d + 'T12:00').getDay() + 6) % 7) ? s.times.filter(t => !list.some(i => i.due.endsWith(t) && i.status !== 'skipped')) : [];
      return `<div class="day ${d === iso(new Date()) ? 'now' : ''}"><h3>${nice(d, { weekday: 'short' })}</h3>${list.map(ideaCard).join('')}${d >= iso(new Date()) ? open.map(t => `<div class="slot">${t}, free</div>`).join('') : ''}</div>`;
    });
    return `<section class="stack"><div class="row apart"><h1>Plan</h1><div class="row"><button data-week="-1" aria-label="Week before">Back</button><button data-week="1" aria-label="Week after">Next</button></div></div>
      <div class="row"><button class="hot" ${act({ do: 'run', only: 'plan' })} ${S.job.on ? 'disabled' : ''}>Fill the free slots</button><button data-box="idea">Add my own idea</button>${S.ideas.some(i => i.status === 'new') ? '<button data-yes-all>Approve all new</button>' : ''}<button data-export>Download the plan</button></div></section>
      <div class="days">${cols.join('')}</div>
      <p class="mute">${s.bold}% of new ideas are experiments: they try factors that are off, so you keep finding new ones. Change it in Controls.</p>`;
  },
  research() {
    return `<section class="stack"><h1>Research</h1><p class="mute">Collect videos that took off in your niche. The brain works out the opening, the structure and the reusable factors. It never copies a video.</p></section>
    <form data-form="find" class="card"><h2>Study a video</h2><label>Link from YouTube, Facebook, Instagram or TikTok<input name="url" type="url" required placeholder="https://"></label>
      <label>What did you notice? <small>Needed for Facebook, Instagram and TikTok: the brain cannot open those itself.</small><textarea name="note" maxlength="600" placeholder="It opens on the finished cake, then runs backwards"></textarea></label>
      <div class="row"><button class="hot">Add video</button><button type="button" ${act({ do: 'run', only: 'research' })} ${S.job.on ? 'disabled' : ''}>Search and study now</button></div>
      ${S.keys.youtube || S.web ? '' : '<small>Automatic search is off. Add a YouTube key in Connect to switch it on.</small>'}${S.web && S.ready ? '<small>Claude searches the web and works from what it reads there and your notes. It cannot watch the videos.</small>' : ''}${S.ready || S.settings.brain === 'claude' ? '' : '<small>No brain is connected, so videos wait here until you choose one in Connect.</small>'}</form>
    <section class="grid">${S.finds.map(f => `<article class="card"><div class="row apart"><span class="chip">${NAMES[f.platform]}</span><small>${f.views ? num(f.views) + ' views' : f.source === 'you' ? 'Added by you' : ''}</small></div>
      <h3><a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">${esc(f.title || f.note || 'Open video')}</a></h3>${f.channel ? `<small>${esc(f.channel)}</small>` : ''}
      ${f.hook != null ? `<p><b>Opening.</b> ${esc(f.hook)}</p>${f.structure ? `<p><b>Structure.</b> ${esc(f.structure)}</p>` : ''}${f.ending ? `<p><b>Ending.</b> ${esc(f.ending)}</p>` : ''}<div class="row" style="gap:.35rem">${f.factors.map(k => { const x = S.factors.find(y => y.key === k); return x ? `<span class="chip ${x.state}">${esc(x.name)}</span>` : ''; }).join('')}</div>` : '<p class="mute">Not studied yet.</p>'}
      <div><button class="flat" ${act({ do: 'drop_find', id: f.id })} data-sure="Remove this video from research?">Remove</button></div></article>`).join('') || '<div class="empty">No videos yet. Paste the link of one you wish you had made.</div>'}</section>`;
  },
  videos() {
    if (!S.posts.length) return `<section class="stack"><h1>Your videos</h1><div class="empty"><p>No numbers yet. Export a file from your platform and add it here. It stays on this device.</p>${drop()}<button data-go="connect">Show me how to export</button></div></section>`;
    const places = [...new Set(S.posts.map(p => p.platform))];
    return `<section class="stack"><div class="row apart"><h1>Your videos</h1>${drop()}</div>
      <div class="pair"><label>Search<input data-find="q" value="${esc(find.q)}" placeholder="Title"></label><label>Platform<select data-find="place">${opts({ all: 'All platforms', ...Object.fromEntries(places.map(p => [p, NAMES[p]])) }, find.place)}</select></label>
      <label>Sort by<select data-find="by">${opts({ published: 'Newest', views: 'Most views', score: 'Best for its platform', watched: 'Watched longest' }, find.by)}</select></label></div><div id="rows">${table()}</div></section>`;
  },
  connect() {
    const s = S.settings, d = S.device, have = p => S.posts.filter(x => x.platform === p).length;
    const brains = {
      none: ['No AI', 'Measures your posts and suggests starter ideas. Works right now.', ''],
      claude: ['Claude', 'Claude reads your numbers and fills in research and ideas when you ask it.', `<p>In a terminal, once:</p><code>${esc(`claude mcp add hookdna -- ${S.claude.map(x => /\s/.test(x) ? `"${x}"` : x).join(' ')}`)}</code><p>For the Claude desktop app: Settings, Developer, Edit Config, then add this and restart it:</p><code>${esc(JSON.stringify({ mcpServers: { hookdna: { command: S.claude[0], args: S.claude.slice(1) } } }, null, 2))}</code><p>Then ask Claude: “Use hookdna. Study the waiting videos, then plan my week.”</p>`],
      local: ['On this device', 'Private and free. Needs memory, and cannot watch videos: it works from titles and your notes. Small models get facts wrong, so check every idea before you film it.', `<p>${d.gb ? `This device has ${d.gb} GB of memory. ${d.model ? `Suggested model: <b>${d.model}</b>.` : 'That is too little for a useful model. Choose another brain.'}` : 'Memory could not be read. Start with the smallest model.'}</p><ol><li>Install <a href="https://ollama.com/download" target="_blank" rel="noopener">Ollama</a>. On Android, in Termux: <b>pkg install ollama</b>, then <b>ollama serve</b>.</li><li>Get the model:</li></ol><code>ollama pull ${esc(d.model || 'qwen3.5:0.8b')}</code>`],
      cloud: ['Google Gemini', 'Has a free tier and can watch public YouTube videos.', keyForm('gemini')],
    };
    if (S.web) { delete brains.local; delete brains.cloud; brains.claude = ['Claude', S.hasClaude ? 'Searches the web, studies videos and writes your ideas. It uses your own Claude limits, and asks before the first use.' : S.saves === 'browser' ? 'Claude needs HookDNA installed on your computer.' : 'Claude is not available in this view. Open the page on claude.ai or in the Claude app.', S.hasClaude ? `<div class="row"><button class="hot" ${act({ do: 'test' })}>Test Claude</button><small>${S.used} of ${s.calls} AI calls used today</small></div>` : '']; }
    return `<section class="stack"><h1>Connect</h1><p class="mute">${S.saves === 'browser' ? 'Your numbers stay in this browser and are not sent anywhere. Clearing your browser data removes them. For a daily run, AI and automatic search, install HookDNA on your computer.' : S.web ? 'Your numbers are saved with this private page in your Claude account.' : 'Your files and keys stay on this device. HookDNA has no account and no server of its own.'}</p></section>
    <section class="stack"><h2>1. Your numbers</h2>${Object.entries(GUIDES).map(([p, g]) => `<details name="p" ${!have(p) && s.platforms[0] === p ? 'open' : ''}><summary><h3>${g.name}</h3><span class="chip ${have(p) ? 'on' : ''}">${have(p) ? have(p) + ' videos' : 'Not added'}</span></summary><div class="in"><ol>${g.steps.map(x => `<li>${x}</li>`).join('')}</ol><small>${g.note}</small>${drop()}
      <form data-form="count" class="row"><input type="hidden" name="platform" value="${p}"><label style="flex:1 1 200px">Followers right now <small>The file does not say. Type it once a week.</small><input name="followers" type="number" min="0" required inputmode="numeric"></label><button>Save</button></form></div></details>`).join('')}</section>
    <section class="stack"><h2>2. The brain</h2><p class="mute">The main brain does all the thinking, unless you give a role its own below.</p><div class="pick" role="radiogroup">${Object.entries(brains).map(([k, b]) => `<label><input type="radio" name="brain" value="${k}" data-set="brain" ${s.brain === k ? 'checked' : ''}><span>${b[0]}</span></label>`).join('')}</div>
      <div class="card"><p>${brains[s.brain][1]}</p>${brains[s.brain][2]}${['local', 'cloud'].includes(s.brain) ? `<label>Model <small>Leave empty for ${s.brain === 'local' ? 'qwen3.5:2b' : 'the current fast Gemini model'}</small><input data-set="model" value="${esc(s.model)}" placeholder="${s.brain === 'local' ? esc(d.model) : 'gemini-flash-latest'}"></label><div class="row"><button class="hot" ${act({ do: 'test' })}>Test the brain</button><small>${S.used} of ${s.calls} AI calls used today</small></div>` : ''}</div></section>
    ${S.web ? '' : team(s, brains)}
    ${S.web ? '' : `<section class="stack"><h2>3. Automatic search</h2><div class="card">${keyForm('youtube')}<div class="pair"><label>Your channel handle <small>Shows your live subscriber count</small><input data-set="channel" value="${esc(s.channel)}" placeholder="@name"></label><label>Country code <small>Two letters, like IN or US. Optional</small><input data-set="region" value="${esc(s.region)}" maxlength="2"></label></div></div></section>`}
    <section class="stack"><h2>Backup</h2><p class="mute">One file with your numbers, hooks, ideas and settings. Keep it safe, or open it in HookDNA on another device. ${S.web ? '' : 'Your keys are not in it. '}</p><div class="row"><button data-backup>Save a backup</button><button data-restore data-sure="This replaces everything that is here now.">Open a backup</button></div></section>
    <section class="stack"><h2>Remove my numbers</h2><p class="mute">Deletes the posts and daily counts stored in HookDNA. Your files and your channels are not touched.</p><div><button ${act({ do: 'forget' })} data-sure="Remove all your numbers? This cannot be undone.">Remove my numbers</button></div></section>`;
  },
  controls() {
    const s = S.settings, auto = (k, t, d, o) => `<div class="auto"><div><h3>${t}</h3><small>${d}</small></div><div class="pick" role="radiogroup" aria-label="${t}">${Object.entries(o).map(([v, n]) => `<label><input type="radio" name="${k}" value="${v}" data-set="${k}" ${s[k] === v ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></div>`;
    return `<section class="row apart"><h1>Controls</h1><small>Every change saves by itself</small></section>
    <section><h2 style="margin-bottom:.8rem">What runs by itself</h2>
      ${S.web ? '' : `<div class="auto"><div><h3>Daily run</h3><small>Everything below, once a day, while HookDNA is open.</small></div>${sw(!s.paused, 'Daily run', { do: 'settings', values: { paused: !s.paused } })}</div>`}
      ${auto('research', 'Research', 'Search for videos taking off, and study them.', { off: 'Off', auto: 'On' })}${auto('learn', 'Changing factors', 'Switch factors on or off when your numbers show a clear pattern.', { off: 'Off', ask: 'Ask me', auto: 'Do it' })}${auto('plan', 'Planning', 'Fill the free slots of the next 7 days.', { off: 'Off', ask: 'Ask me', auto: 'Approve too' })}
      <div class="pair" style="padding-top:1rem;border-top:1px solid var(--line)">${S.web ? '' : `<label>Time of the daily run<input type="time" data-set="run_at" value="${s.run_at}"></label>`}<label>Most AI calls a day <small>Stops surprise costs</small><input type="number" min="0" max="500" data-set="calls" value="${s.calls}"></label></div></section>
    <section class="form"><h2>Goals</h2>${s.goals.map((g, i) => `<div class="pair card" data-goalrow><label>Reach<input type="number" min="1" data-g="target" value="${g.target}"></label><label>Of<select data-g="kind">${opts(KIND, g.kind)}</select></label><label>On<select data-g="platform">${opts(NAMES, g.platform)}</select></label><label>By<input type="date" data-g="by" value="${g.by}"></label>${s.goals.length > 1 ? `<div style="align-self:end"><button data-goaldrop="${i}">Remove</button></div>` : ''}</div>`).join('')}${s.goals.length < 8 ? '<div><button data-goaladd>Add a goal</button></div>' : ''}</section>
    <section class="form"><h2>Posting</h2>${posting(s)}
      <label>Video length: <span><output>${s.seconds}</output> seconds</span><input type="range" aria-label="Video length in seconds" min="10" max="180" step="5" data-set="seconds" value="${Math.min(180, s.seconds)}"></label>
      <label>Experiments: <span><output>${s.bold}</output>% of new ideas</span><input type="range" aria-label="Experiments, percent of new ideas" min="0" max="50" step="5" data-set="bold" value="${s.bold}"></label></section>
    <section class="form"><h2>Channel pack</h2><p class="mute">${S.packs[s.pack] ? `You use <b>${esc(S.packs[s.pack].name)}</b>.` : 'You use no pack.'} A pack brings topics, idea shapes, factors and a filming guide. Ideas already in your plan stay.</p>
      <div class="row"><label style="flex:1 1 220px">Kind of channel<select id="pack">${opts(Object.fromEntries(Object.entries(S.packs).map(([k, p]) => [esc(k), esc(p.name)])), s.pack)}</select></label><button style="align-self:end" data-packset>Use this pack</button></div></section>
    <section class="form"><h2>Your content</h2><div class="pair"><label>Niche<input data-set="niche" value="${esc(s.niche)}"></label><label>Language<input data-set="language" value="${esc(s.language)}"></label><label>Tone<input data-set="tone" value="${esc(s.tone)}"></label><label>Audience<input data-set="audience" value="${esc(s.audience)}" placeholder="Students who cook"></label></div>
      <label>Topics, separated by commas<textarea data-set="topics">${esc(s.topics.join(', '))}</textarea></label></section>
    <section class="stack"><h2>Sample and setup</h2><div class="row">${S.demo ? `<button ${act({ do: 'demo', on: false })}>Leave the sample</button>` : `<button ${act({ do: 'demo', on: true })}>Look around the sample</button>`}<button ${act({ do: 'settings', values: { setup: false } })}>Run the setup again</button></div></section>`;
  },
};
// Who does what. The researcher and the planner may each use another brain than the main one.
function team(s, brains) {
  const own = { '': `Same as the main brain: ${brains[s.brain][0]}`, local: 'On this device', cloud: 'Google Gemini' };
  const row = (n, does, how) => `<div class="auto"><div><h3>${n}</h3><small>${does}</small></div>${how}</div>`;
  const pick = (role, n) => `<label><span class="hide">Brain of the ${n}</span><select data-set="${role}">${opts(own, s[role])}</select></label>`;
  const extra = [...new Set([s.researcher, s.planner])].filter(b => b && b !== s.brain);
  return `<section class="stack"><h2>The team</h2><div class="card team">
    ${row('Scout', 'Looks for this week\u2019s most viewed videos on your topics.', `<span class="chip ${S.keys.youtube ? 'on' : ''}">${S.keys.youtube ? 'YouTube search' : 'Needs the key in step 3'}</span>`)}
    ${row('Researcher', 'Takes each video apart: opening, structure, ending, factors. Gemini can watch YouTube videos.', pick('researcher', 'researcher'))}
    ${row('Trainer', 'Learns from your own numbers which factors work.', '<span class="chip on">Plain maths, no AI</span>')}
    ${row('Planner', 'Writes the ideas for your free posting times.', pick('planner', 'planner'))}</div>
    ${extra.map(b => `<div class="card"><p>${brains[b][1]}</p>${brains[b][2]}<div class="row"><button class="hot" ${act({ do: 'test', role: s.researcher === b ? 'researcher' : 'planner' })}>Test ${own[b] === 'Google Gemini' ? 'Gemini' : 'the local model'}</button></div></div>`).join('')}
    <small>With Claude as the main brain, Claude works when you ask it. A role with its own brain also works in the daily run.</small></section>`;
}
const opts = (o, now) => Object.entries(o).map(([v, n]) => `<option value="${v}" ${v === now ? 'selected' : ''}>${n}</option>`).join('');
const decide = l => `<div class="card"><div><h3>${esc(l.text)}</h3><small>${esc(l.why)}</small></div><div class="row"><button class="hot" ${act({ do: 'answer', id: l.id, yes: true })}>Yes, do it</button><button ${act({ do: 'answer', id: l.id, yes: false })}>No</button></div></div>`;
const drop = () => '<div><button class="hot" type="button" data-file>Add my export file</button></div>';
const keyForm = k => { const g = KEY_GUIDES[k]; return `<h3>${g.name}</h3><ol style="padding-left:1.25rem">${g.steps.map(x => `<li>${x}</li>`).join('')}</ol><small>${g.note}</small><form data-form="key" class="row"><input type="hidden" name="name" value="${k}"><label style="flex:1 1 220px">${S.keys[k] ? 'Key saved. Paste a new one to replace it' : 'Paste your key'}<input name="value" type="password" autocomplete="off" required></label><button>Save key</button>${S.keys[k] ? `<button type="button" ${act({ do: 'key', name: k, value: '' })} data-sure="Remove this key from the device?">Remove key</button>` : ''}</form>`; };
const posting = s => `<fieldset><legend>Days</legend><div class="pick">${DAYS.map((d, i) => `<label><input type="checkbox" data-day="${i}" ${s.days.includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div></fieldset>
  <fieldset><legend>Times, one video each</legend><div class="row" data-times>${s.times.map(t => `<input type="time" value="${t}" aria-label="Posting time" style="width:auto">`).join('')}${s.times.length < 8 ? '<button type="button" data-timeadd>Add a time</button>' : ''}${s.times.length > 1 ? '<button type="button" class="flat" data-timedrop>Remove last</button>' : ''}</div></fieldset>`;
function table() {
  const list = S.posts.filter(p => (find.place === 'all' || p.platform === find.place) && (p.title || '').toLowerCase().includes(find.q.toLowerCase())).sort((a, b) => a[find.by] == null ? 1 : b[find.by] == null ? -1 : a[find.by] < b[find.by] ? 1 : -1);
  return `<div class="scroll"><table class="posts"><thead><tr><th>Video</th><th>Posted</th><th class="n">Views</th><th class="n">Against your usual</th><th class="n">Watched</th><th class="n">Likes</th><th class="n">Shares</th></tr></thead><tbody>${list.slice(0, 200).map(p => `<tr><td>${esc((p.title || 'No title').slice(0, 120))}<br><small>${NAMES[p.platform]}${p.seconds ? `, ${Math.round(p.seconds)} s` : ''}</small></td><td data-l="Posted">${p.published ? nice(p.published, { year: '2-digit' }) : '–'}</td><td class="n" data-l="Views">${num(p.views)}</td><td class="n${p.score >= 1.25 ? ' up' : ''}" data-l="Against usual">${p.score == null ? 'Too new' : p.score.toFixed(1) + '×'}</td><td class="n" data-l="Watched">${p.watched == null ? '–' : Math.round(p.watched) + '%'}</td><td class="n" data-l="Likes">${num(p.likes)}</td><td class="n" data-l="Shares">${num(p.shares)}</td></tr>`).join('')}</tbody></table></div><p class="mute">${list.length} video${list.length === 1 ? '' : 's'}${list.length > 200 ? ', first 200 shown' : ''}. “Your usual” is the middle result on the same platform.</p>`;
}

// ---------- first setup ----------
const packed = k => { const p = S.packs[k]; return p ? { pack: k, niche: p.niche, topics: [...p.topics], seconds: p.seconds, tone: p.tone } : { pack: '', niche: '', topics: [] }; };
function setup() {
  draft ||= structuredClone(S.settings);
  const d = draft, g = d.goals[0], gb = S.device.gb, total = 5;
  const pages = [
    () => `<h1>What do you make videos about?</h1><div class="pick">${Object.entries({ ...S.packs, '': { name: 'Something else' } }).map(([k, p]) => `<label><input type="radio" name="n" data-pack="${esc(k)}" ${d.pack === k && (k || d.niche) ? 'checked' : ''}><span>${esc(p.name)}</span></label>`).join('')}</div><p class="mute">${S.packs[d.pack] ? `${esc(S.packs[d.pack].for)}. Change anything below.` : 'Pick a kind of channel to get topics, ideas and a filming guide made for it. No face needed.'}</p>
      <label>Your niche, in your own words<input data-d="niche" value="${esc(d.niche)}" required placeholder="How everyday things work"></label><label>Topics to start with, separated by commas<textarea data-d="topics" required>${esc(d.topics.join(', '))}</textarea></label><label>Language of your videos<input data-d="language" value="${esc(d.language)}"></label>`,
    () => `<h1>Where do you post?</h1><fieldset><legend>Pick all that you use</legend><div class="pick">${Object.keys(GUIDES).map(p => `<label><input type="checkbox" data-place="${p}" ${d.platforms.includes(p) ? 'checked' : ''}><span>${NAMES[p]}</span></label>`).join('')}</div></fieldset><p class="mute">You get step-by-step guides for each one after this. Nothing is posted for you.</p>`,
    () => `<h1>What are you aiming for?</h1><div class="pair"><label>Reach<input type="number" min="1" data-dg="target" value="${g.target}" required></label><label>Of<select data-dg="kind">${opts(KIND, g.kind)}</select></label><label>On<select data-dg="platform">${opts(Object.fromEntries(['all', ...d.platforms].map(p => [p, NAMES[p]])), g.platform)}</select></label><label>By<input type="date" data-dg="by" value="${g.by}" required min="${plus(iso(new Date()), 1)}"></label></div><p class="mute">HookDNA tells you if your pace gets you there. It cannot promise views.</p>`,
    () => `<h1>When do you post?</h1>${posting(d)}<p class="mute">Two or three good videos a week beat seven rushed ones.</p>`,
    () => `<h1>Who does the thinking?</h1><div class="stack">${[['none', 'No AI for now', 'Works at once. Measures your posts and gives starter ideas.'], ['claude', 'Claude', S.web ? 'Built into this page. Writes ideas and studies videos with your own Claude limits.' : 'Best if you already use Claude. Connects with one line.'], ['cloud', 'Google Gemini', 'Has a free tier. Can watch YouTube videos.'], ['local', 'A model on this device', gb ? `This device has ${gb} GB of memory. ${S.device.model ? `${S.device.model} should fit.` : 'That is not enough.'}` : 'Private and free, but slower.']].filter(b => !S.web || b[0] === 'none' || b[0] === 'claude' && S.hasClaude).map(([k, n, t]) => `<label class="card" style="cursor:pointer;grid-template-columns:auto 1fr;align-items:center"><input type="radio" name="b" data-brain="${k}" style="width:24px;min-height:24px;accent-color:var(--red)" ${d.brain === k ? 'checked' : ''}><span>${n}<br><small>${t}</small></span></label>`).join('')}</div>`,
  ];
  return `<div class="setup"><aside><div class="brand" style="padding:0"><img src="icon.svg" alt="">HookDNA</div>${helix()}<p class="long mute">Every video that takes off is built from a few repeatable things. HookDNA finds which ones work for you, and plans your next videos around them.</p>
    ${step ? '' : `<div class="row"><button type="button" ${act({ do: 'demo', on: true })}>Look around with sample numbers</button><button type="button" class="flat" data-restore>I have a backup</button></div>`}</aside>
    <form data-form="setup"><div class="dots" role="img" aria-label="Step ${step + 1} of ${total}">${pages.map((_, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>${pages[step]()}<div class="row">${step ? '<button type="button" data-back>Back</button>' : ''}<button class="hot">${step === total - 1 ? 'Finish and plan my week' : 'Next'}</button></div></form></div>`;
}

// ---------- drawing ----------
function render() {
  if (!S.settings.setup) { $('#app').innerHTML = setup(); spin(); return; }
  const open = $$('details[open] h3').map(h => h.textContent), y = scrollY, side = $('.days')?.scrollLeft;
  const badge = { factors: waiting().length, plan: S.ideas.filter(i => i.status === 'new').length };
  $('#app').innerHTML = `<nav aria-label="Pages"><div class="brand"><img src="icon.svg" alt="">HookDNA</div>${Object.entries(VIEWS).map(([k, n]) => `<button data-go="${k}" ${k === view ? 'aria-current="page"' : ''}>${n}${badge[k] ? `<b>${badge[k]}</b>` : ''}</button>`).join('')}<p class="foot">${S.web ? S.saves === 'claude' ? 'Saved in your<br>Claude account.' : S.saves ? 'Saved in this<br>browser only.' : 'Nothing is saved here.' : 'Runs on this device.'}<br>Version ${S.version}</p></nav>
    <div>${S.demo ? `<div class="bar"><span>Sample: these numbers are made up</span><button ${act({ do: 'demo', on: false })}>Start my own</button></div>` : ''}<main>${PAGES[view]()}</main></div>`;
  if (render.v === view) { $$('details').forEach(d => { if (open.length) d.open = open.includes($('h3', d).textContent); }); scrollTo(0, y); if (side) $('.days') && ($('.days').scrollLeft = side); } else scrollTo(0, 0);
  render.v = view;
  $$('.tip').forEach(t => t.textContent = t.dataset.idle);
  spin();
}
function box(html) { const b = $('#box'); b.innerHTML = html; b.showModal(); }
// ---------- how to make it ----------
const packOf = i => S.packs[/^p-(.+)-\d+$/.exec(i.factors.find(k => /^p-/.test(k)) || '')?.[1]] || S.packs[S.settings.pack];
function shots(i) { // hook 0 to 2 s, the ending gets the last 2, the steps share the rest
  const all = S.settings.seconds, p = packOf(i), last = p ? 2 : 0, n = i.beats.length, at = k => Math.round(2 + (all - 2 - last) * k / n);
  return [[0, 2, i.hook || 'Show the most surprising picture first.'], ...i.beats.map((b, k) => [at(k), at(k + 1), b]), ...(p ? [[all - 2, all, p.make.ending]] : [])];
}
const CHECK = ['The first picture makes sense with the sound off.', 'You are allowed to use every picture, sound and font to earn money.', 'Realistic pictures, voices or scenes made with AI are labelled when you post.'];
const MAKE = { look: 'Look', footage: 'Pictures', voice: 'Voice', sound: 'Sound' };
const words = () => Math.round(S.settings.seconds * 2.3 / 5) * 5;
const used = i => i.factors.map(k => S.factors.find(f => f.key === k)).filter(Boolean);
const brief = i => { const p = packOf(i); return `${i.title}\nPost: ${due(i)}\nLength: about ${S.settings.seconds} seconds, vertical 9:16, nobody on camera\nLanguage: ${S.settings.language}. Tone: ${S.settings.tone}. At most ${words()} spoken words.\n\n${shots(i).map(([a, b, t]) => `${a}-${b} s: ${t}`).join('\n')}\n\n${p ? Object.entries(MAKE).map(([k, n]) => `${n}: ${p.make[k]}`).join('\n') + '\n\n' : ''}Factors to use:\n${used(i).map(f => `- ${f.name}. ${f.how}`).join('\n')}\n\nBefore posting, check:\n${[...(p?.check || []), ...CHECK].map(c => `- ${c}`).join('\n')}\n\nDo not copy another video. Do not invent facts, quotes or numbers.`; };
const sheet = i => { const p = packOf(i); return `<details open><summary><h3>How to make it</h3></summary><div class="in"><table class="shots"><tbody>${shots(i).map(([a, b, t]) => `<tr><th scope="row">${a}–${b} s</th><td>${esc(t)}</td></tr>`).join('')}</tbody></table><small>At most ${words()} spoken words for ${S.settings.seconds} seconds.</small>
  ${p ? Object.entries(MAKE).map(([k, n]) => `<p><b>${n}.</b> ${esc(p.make[k])}</p>`).join('') : ''}<h3>Before you post</h3><ul>${[...(p?.check || []), ...CHECK].map(c => `<li>${esc(c)}</li>`).join('')}</ul>
  <small>The rules: <a href="https://support.google.com/youtube/answer/1311392" target="_blank" rel="noopener">what may earn on YouTube</a>, and AI labels on <a href="https://support.google.com/youtube/answer/14328491" target="_blank" rel="noopener">YouTube</a>, <a href="https://transparency.meta.com/enforcement/taking-action/transparency-for-ai-generated-media/" target="_blank" rel="noopener">Facebook and Instagram</a> and <a href="https://support.tiktok.com/en/using-tiktok/creating-videos/ai-generated-content" target="_blank" rel="noopener">TikTok</a>.</small></div></details>`; };
// Your own, researched and pack hooks cannot be read from a title, so you say which ones a video uses.
function ticks(on = []) {
  const list = S.factors.filter(f => f.kind !== 'measured' && (f.state === 'on' || on.includes(f.key)));
  return list.length ? `<fieldset data-ticks><legend>Hooks this video uses</legend><div class="pick">${list.map(f => `<label title="${esc(f.how)}"><input type="checkbox" value="${esc(f.key)}" ${on.includes(f.key) ? 'checked' : ''}><span>${esc(f.name)}</span></label>`).join('')}</div></fieldset>` : '';
}
function ideaBox(i) {
  const posts = S.posts.slice(0, 200);
  box(`<form data-form="idea" data-id="${i.id}"><div class="row apart"><h2>Your idea</h2><button type="button" data-close>Close</button></div><label>Title<input name="title" required maxlength="200" value="${esc(i.title)}"></label><label>First 2 seconds<textarea name="hook" maxlength="400">${esc(i.hook)}</textarea></label>
    ${sheet(i)}${ticks(i.factors)}<div class="row" style="gap:.35rem">${used(i).filter(f => f.kind === 'measured').map(f => `<span class="chip ${f.state}">${esc(f.name)}</span>`).join('')}</div>
    <div class="pair"><label>When<input type="datetime-local" name="due" required value="${i.due}"></label><label>Status<select name="status">${opts(STATUS, i.status)}</select></label></div>
    ${posts.length ? `<label>Which posted video is it? <small>Linking it lets HookDNA measure this idea’s factors. With the same title it is found by itself</small><select name="post">${opts({ '': 'Not posted yet', ...Object.fromEntries(posts.map(p => [esc(p.platform + ':' + p.id), esc((p.title || 'No title').slice(0, 60) + ', ' + NAMES[p.platform])])) }, i.post || '')}</select></label>` : ''}
    <div class="row"><button class="hot">Save</button><button type="button" data-copy="${i.id}">Copy the brief</button></div></form>`);
}
function download(name, text) { if (window.hookSave) return window.hookSave(name, '\ufeff' + text); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' })); a.download = name; a.click(); URL.revokeObjectURL(a.href); }
const cell = v => { v = String(v ?? ''); return '"' + (/^[=+\-@\t\r]/.test(v) ? "'" : '') + v.replace(/"/g, '""') + '"'; }; // a leading = would run as a formula
const save = async values => { const good = await send({ do: 'settings', values }, 'Saved', false); if (!good) render(); return good; }; // a refused value goes back to the saved one
const readTimes = el => [...new Set($$('input[type=time]', el).map(i => i.value).filter(Boolean))].sort();
const setPosting = change => { if (S.settings.setup) return send({ do: 'settings', values: change }, 'Saved'); Object.assign(draft, change); render(); };
const list = t => t.split(',').map(x => x.trim()).filter(Boolean);

// ---------- a picture of what works, to share ----------
// Only hooks that pass the luck check, best first. No views, titles or channel name, so nothing private leaves by accident.
// winners:start (tests read this part)
const winners = () => S.factors.filter(f => ['clear', 'early'].includes(f.sure) && f.ratio >= 1.1).sort((a, b) => (a.sure === 'early') - (b.sure === 'early') || b.ratio - a.ratio).slice(0, 3);
function lines(c, text, width) {
  const out = [''];
  for (const w of text.split(' ')) { const next = (out.at(-1) + ' ' + w).trim(); if (out.at(-1) && c.measureText(next).width > width) out.push(w); else out[out.length - 1] = next; }
  return out.length > 2 ? [out[0], out[1] + '…'] : out;
}
// winners:end
async function drawCard(canvas) {
  const list = winners(), W = canvas.width = 1080, H = canvas.height = 1350, c = canvas.getContext('2d'), big = 'Unbounded, sans-serif', small = '"Instrument Sans", sans-serif';
  await Promise.all([`600 80px ${big}`, `600 40px ${small}`].map(f => document.fonts.load(f))).catch(() => {});
  const glow = c.createRadialGradient(W * .8, H * .3, 0, W * .8, H * .3, H * .9);
  [[0, '#6d1a12'], [.5, '#2d0e10'], [1, '#170a0c']].forEach(([at, col]) => glow.addColorStop(at, col));
  c.fillStyle = glow; c.fillRect(0, 0, W, H); c.lineCap = 'round';
  const x = (y, s) => 905 + s * 95 * Math.sin(y / 205), line = (col, w, draw) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); draw(); c.stroke(); };
  for (let y = 30, n = 0; y < H; y += 54, n++) line(n % 3 ? '#7d5058' : '#ff5a3c', n % 3 ? 5 : 11, () => { c.moveTo(x(y, 1), y); c.lineTo(x(y, -1), y); });
  for (const [col, s] of [['#f7ebe2', 1], ['#a8e6d8', -1]]) line(col, 6, () => { for (let y = -10; y <= H + 10; y += 10) c.lineTo(x(y, s), y); });
  const say = (text, at, y, font, col) => { c.font = font; c.fillStyle = col; c.fillText(text, at, y); };
  say('What works', 80, 160, `600 76px ${big}`, '#f7ebe2'); say('on my channel', 80, 250, `600 76px ${big}`, '#f7ebe2');
  list.forEach((f, i) => {
    const y = 415 + i * 285;
    say(`${f.ratio}×`, 80, y, `700 104px ${big}`, '#ff5a3c');
    c.font = `600 44px ${small}`; const name = lines(c, f.name, 660); name.forEach((t, k) => say(t, 80, y + 62 + k * 50, `600 44px ${small}`, '#f7ebe2'));
    say(`${f.n} posts. ${f.sure === 'clear' ? 'Clear pattern' : 'Early sign'}`, 80, y + 60 + name.length * 50, `400 34px ${small}`, '#c9aaa4');
  });
  say(S.demo ? 'Made-up sample numbers' : 'Views compared with my own usual', 80, H - 118, `400 34px ${small}`, '#c9aaa4');
  say('Found with HookDNA, free and open source', 80, H - 68, `600 34px ${small}`, '#a8e6d8');
}
const picture = () => new Promise(done => $('#box canvas').toBlob(done, 'image/png'));
function cardBox() {
  const text = winners().map(f => `${f.name}: ${f.ratio} times, over ${f.n} posts`).join('. '), can = navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] });
  box(`<div class="stack"><div class="row apart"><h2>Your picture</h2><button type="button" data-close>Close</button></div><canvas class="share" role="img" aria-label="${esc(text)}"></canvas>
    <p class="mute">Only your hooks and how they compare are on it. No views, titles or channel name.</p><div class="row">${can ? '<button class="hot" data-shot="share">Share</button>' : ''}<button ${can ? '' : 'class="hot"'} data-shot="save">Save the picture</button></div></div>`);
  drawCard($('#box canvas'));
}
async function shot(how) {
  const png = await picture(), name = 'what-works.png';
  if (how === 'share') return navigator.share({ files: [new File([png], name, { type: 'image/png' })] }).catch(e => e.name === 'AbortError' || say('Sharing did not work. Save the picture instead.', true));
  if (window.hookSave) return window.hookSave(name, png);
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(png), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- what happens on a click ----------
document.addEventListener('click', async e => {
  const t = e.target.closest('button,[data-rung]'); if (!t) return;
  if (t.type === 'submit' && t.form) { e.preventDefault(); if (t.form.reportValidity()) submit(t.form); return; } // some embedded views block real form submits
  const d = t.dataset, src = S && (S.settings.setup ? S.settings : draft);
  if (d.do) { if (d.sure && !d.armed) { d.armed = 1; t.textContent = 'Tap again to confirm'; return say(d.sure); } const o = JSON.parse(d.do); if (o.do === 'demo') { draft = null; step = 0; view = 'home'; goalAt = 0; held = null; } t.disabled = true; if (!await send(o)) t.disabled = false; }
  else if (d.go) { view = d.go; render(); }
  else if ('card' in d) cardBox();
  else if (d.shot) shot(d.shot);
  else if (d.goal) { goalAt = +d.goal; render(); }
  else if (d.fac) { facShow = d.fac; render(); }
  else if (d.rung) { held = d.rung; const h = $('.held'); if (h) h.innerHTML = heldBar(); spin(); }
  else if (d.week) { week = Math.max(-8, Math.min(4, week + +d.week)); render(); }
  else if (d.idea) ideaBox(S.ideas.find(i => i.id == d.idea));
  else if (d.box) box(`<form data-form="add_idea"><div class="row apart"><h2>Add my own idea</h2><button type="button" data-close>Close</button></div><label>Title<input name="title" required maxlength="200"></label><label>First 2 seconds<textarea name="hook" maxlength="400"></textarea></label>${ticks()}<p class="mute">It goes into the next free slot.</p><div><button class="hot">Add idea</button></div></form>`);
  else if ('close' in d) $('#box').close();
  else if (d.copy) { try { await navigator.clipboard.writeText(brief(S.ideas.find(i => i.id == d.copy))); t.textContent = 'Copied'; } catch { const i = S.ideas.find(i => i.id == d.copy); t.closest('form').insertAdjacentHTML('beforeend', `<label>Select and copy<textarea readonly rows="10">${esc(brief(i))}</textarea></label>`); $('#box textarea[readonly]').select(); } }
  else if ('yesAll' in d) { for (const i of S.ideas.filter(i => i.status === 'new')) if (!await send({ do: 'idea', id: i.id, status: 'approved' }, '', false)) break; render(); }
  else if ('export' in d) download('plan.csv', [['Date', 'Time', 'Title', 'First 2 seconds', 'Steps', 'Status'], ...S.ideas.map(i => [i.due.slice(0, 10), i.due.slice(11), i.title, i.hook, i.beats.join(' / '), STATUS[i.status]])].map(r => r.map(cell).join(',')).join('\r\n'));
  else if ('backup' in d) saveBackup();
  else if ('restore' in d) {
    if (d.sure && !d.armed) { d.armed = 1; t.textContent = 'Tap again to confirm'; return say(d.sure); }
    const f = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' }); f.onchange = () => f.files[0] && openBackup(f.files[0]); f.click();
  }
  else if ('file' in d) { const f = Object.assign(document.createElement('input'), { type: 'file', accept: '.zip,.csv' }); f.onchange = () => f.files[0] && upload(f.files[0]); f.click(); }
  else if ('goaladd' in d) send({ do: 'settings', values: { goals: [...S.settings.goals, { kind: 'views', platform: 'all', target: 100000, by: plus(iso(new Date()), 90) }] } });
  else if (d.goaldrop) { goalAt = 0; send({ do: 'settings', values: { goals: S.settings.goals.filter((_, i) => i != d.goaldrop) } }); }
  else if ('timeadd' in d) { const free = ['12:00', '18:00', '20:00', '09:00', '15:00', '21:00', '07:00', '13:30'].find(x => !src.times.includes(x)); setPosting({ times: [...src.times, free].sort() }); }
  else if ('packset' in d) { if (!d.armed) { d.armed = 1; t.textContent = 'Tap again to confirm'; return say('This replaces your niche, topics, tone and length.'); } send({ do: 'settings', values: packed($('#pack').value) }, 'Pack ready. Fill the free slots in Plan.'); }
  else if ('timedrop' in d) setPosting({ times: src.times.slice(0, -1) });
  else if ('back' in d) { step--; render(); }
});
async function saveBackup() {
  try {
    const { got } = await api('/api/do', '{"do":"backup"}', 'application/json'), name = `hookdna-${got.at}.json`, file = new Blob([JSON.stringify(got)], { type: 'application/json' });
    if (window.hookSave) return window.hookSave(name, file);
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    say('Backup saved with your downloads.');
  } catch (e) { say(e.message, true); }
}
async function openBackup(file) {
  try { const r = await api('/api/restore', file, 'application/octet-stream'); S = r.all; draft = null; step = 0; goalAt = 0; held = null; view = 'home'; render(); say(`Your backup is open: ${r.got.videos} videos and ${r.got.ideas} ideas.`); }
  catch (e) { say(e.message, true); }
}
async function upload(file) {
  if (file.size > 1e7) return say('That file is too large. The limit is 10 MB.', true);
  say('Reading the file…');
  try { const r = await api('/api/import', file, 'application/octet-stream'); S = r.all; render(); say(`${NAMES[r.got.platform]}: ${r.got.videos} videos${r.got.days ? ` and ${r.got.days} days` : ''} added.${r.got.linked ? ` ${r.got.linked} of your ideas found ${r.got.linked === 1 ? 'its' : 'their'} video.` : ''}`); }
  catch (e) { say(e.message, true); }
}
document.addEventListener('submit', e => { e.preventDefault(); submit(e.target); });
async function submit(f) {
  const kind = f.dataset.form, v = Object.fromEntries(new FormData(f));
  if (kind === 'setup') {
    if (step < 4) { step++; return render(); }
    if (await send({ do: 'settings', values: { ...draft, setup: true } }, '', false)) { draft = null; step = 0; view = 'home'; await send({ do: 'run', only: 'plan' }); }
    return;
  }
  if ($('[data-ticks]', f)) v.factors = $$('[data-ticks] input:checked', f).map(x => x.value);
  if (kind === 'count') v.followers = +v.followers;
  if (kind === 'idea') { v.id = +f.dataset.id; if (v.post && v.status !== 'skipped') v.status = 'posted'; }
  const said = { add_factor: 'Factor added', find: 'Video added', key: 'Key saved on this device', count: 'Saved', idea: 'Saved', add_idea: 'Idea added' }[kind];
  if (await send({ do: kind, ...v }, said)) $('#box').close();
}
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (t.type === 'range') $('output', t.closest('label')).value = t.value;
  if (d.find) { find[d.find] = t.value; $('#rows').innerHTML = table(); }
  if (d.d) draft[d.d] = d.d === 'topics' ? list(t.value) : t.value;
  if (d.dg) draft.goals[0][d.dg] = d.dg === 'target' ? +t.value : t.value;
});
document.addEventListener('change', async e => {
  const t = e.target, d = t.dataset, src = S.settings.setup ? S.settings : draft;
  if (d.set) { await save({ [d.set]: d.set === 'topics' ? list(t.value) : ['number', 'range'].includes(t.type) ? +t.value : d.set === 'region' ? t.value.toUpperCase() : t.value }); if (['brain', 'researcher', 'planner'].includes(d.set)) render(); }
  else if (d.pack != null) { Object.assign(draft, packed(d.pack)); render(); }
  else if (d.place) { const p = Object.keys(GUIDES).filter(x => $(`[data-place=${x}]`).checked); if (!p.length) t.checked = true; else { draft.platforms = p; if (!p.includes(draft.goals[0].platform)) draft.goals[0].platform = p[0]; } }
  else if (d.brain) draft.brain = d.brain;
  else if (d.day) { const days = $$('[data-day]').filter(x => x.checked).map(x => +x.dataset.day); if (!days.length) t.checked = true; else setPosting({ days }); }
  else if (t.closest('[data-times]')) { const times = readTimes(t.closest('[data-times]')); setPosting({ times: times.length ? times : src.times }); }
  else if (d.g) save({ goals: $$('[data-goalrow]').map(r => Object.fromEntries($$('[data-g]', r).map(i => [i.dataset.g, i.dataset.g === 'target' ? +i.value : i.value]))) });
});
document.addEventListener('keydown', e => { if (e.target.dataset?.rung && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
document.addEventListener('pointermove', hoverChart); document.addEventListener('pointerout', hoverChart); document.addEventListener('pointerdown', hoverChart);
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && S?.settings.setup) upload(f); });
(async () => { try { S = await api('/api/all'); render(); watch(); } catch (e) { $('#app').innerHTML = `<p class="wait">${esc(e.message)}</p>`; } })();
