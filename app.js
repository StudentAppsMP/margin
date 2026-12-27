import { terms } from './agree.js';
import { front } from './welcome.js';
import { cut } from './cut.js';
import { Lecture, Pacer, clock, countWords, courseMarkdown, courseMemory, courseNotes, grow as growNotes, nameOf } from './lecture.js';
import { Typer } from './typer.js';
import { PageSource, DictationSource, BrowserSource } from './sources.js';
import { viewersClaude } from './brain.js';
import { AppDownload } from './download.js';
import { account } from './account.js';
import { member } from './member.js';
import { Shelf } from './shelf.js';
import { Ear, LEAVES, distance, readAnswer } from './quick.js';
import { norm } from './insights.js';
import { around, look, terms as searched } from './search.js';
import { LISTS, MEETING_STARTERS, owner, recap, strike } from './meeting.js';
import { Speakers } from './speakers.js';
import { STARTERS, fitting, notesFor, passages, readChat } from './chat.js';
import { draw as drawFigure } from './figure.js';
import { Full, mayAsk } from './full.js';
import { dress } from './pick.js';
import * as Study from './study.js';
import { wake } from './alive.js';
import { settle as fill } from './settle.js';
import { heard, load as loadMaths, plain, ready as mathsReady, set as formula, setAll } from './maths.js';
import { HELLO, backdrop, hero, logo, preview } from './scenes.js';
import { game } from './run.js';

const $ = (id) => document.getElementById(id), body = document.body;
/** Everything shown is set as text, never as markup: speech and AI answers can contain anything. */
const el = (tag, props = {}, ...kids) => { const { cls, on, ...rest } = props, e = Object.assign(document.createElement(tag), rest); if (cls) e.className = cls; if (on) e.onclick = on; e.append(...kids.filter((k) => k != null && k !== false)); return e; };
const icon = (n) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', `#i-${n}`); s.append(u); return s; };
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(`margin.${k}`)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(`margin.${k}`, JSON.stringify(v)); return true; } catch { return false; } } };
const UNDO = 8000;   // milliseconds in which a deletion can be taken back
/** A short message, above everything else. `act`: a button in it, such as Undo, with more time to press it. */
const toast = (t, act) => { try { $('toast').hidePopover(); $('toast').showPopover(); } catch { /* an older browser: it shows on the page, only not above a dialog */ } $('toast').replaceChildren(t, ...(act ? [el('button', { textContent: act.name, on: () => { $('toast').classList.remove('on'); act.go(); } })] : [])); $('toast').classList.toggle('acts', Boolean(act)); $('toast').classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('on'), act ? UNDO : 2600); };

const shelf = await new Shelf({ full: () => noRoom(), elsewhere: () => renderSaved() }).open();
/** A lecture that tells the page where a correction changed its text. */
const make = (saved) => Object.assign(new Lecture(saved), { changed: moved, words: () => ready, ordinary: (w) => Study.ordinary(w) !== false });

let ready = null;   // the special words of what is being studied, once they are loaded
let mode = store.get('kind') === 'meeting' ? 'meeting' : '';   // what the next recording will be: a meeting, or '' for a lecture
const blank = () => ({ course: here, ...(mode && { kind: mode }) }), meeting = () => lecture.meeting, thing = (l = lecture) => (l.kind === 'meeting' ? 'meeting' : 'lecture');
let lecture, source = null, setup = {}, realBrain = null;
let phase = 'idle';   // idle, starting, live, paused, stopping, done
let ranAt = 0, mic = 'idle', thinking = false, trouble = null, aiTrouble = null, behind = 0, follow = true, parked = null;   // parked: a paused lecture, while another one is on screen
let courses = store.get('courses', []), here = store.get('here', '');   // here: the course being looked at
if (!courses.some((c) => c.id === here)) here = '';
lecture = make(blank());
const lectures = () => shelf.list(), courseName = (id) => courses.find((c) => c.id === id)?.name ?? '';
const busy = () => ['live', 'starting', 'paused', 'stopping'].includes(phase);
const elapsed = () => lecture.seconds + (ranAt ? (performance.now() - ranAt) / 1000 : 0);

let you;   // the connected AI
const onClaude = Boolean(window.claude?.use);   // the page on claude.ai, where the visitor's own Claude answers
const welcome = front({ $, el, store, skip: onClaude || Boolean(window.marginApp), left: () => chooseEngine() });   // the page that says what Margin is, before the terms
let known = false, nagged = false;   // known: it has been looked up whether an AI is connected. nagged: the hint about that was closed

/* ---------- what is available here ---------- */
const LANGS = [['', 'My language'], ['en', 'English'], ['it', 'Italiano'], ['de', 'Deutsch'], ['fr', 'Français'], ['es', 'Español'], ['pt', 'Português'], ['nl', 'Nederlands']];
let choices = null, saver = null, skipped = new Set();   // skipped: ways of listening that were refused during this visit
const ENGINES = {
  page: { label: 'On this device', how: 'Letter by letter, also behind other apps', privacy: 'The sound never leaves this device' },
  browser: { label: 'Browser speech service', how: 'Letter by letter', privacy: 'Your browser’s speech service hears the audio' },
  dictation: { label: 'Claude dictation', how: 'In phrases, stops behind other apps', privacy: 'This page never receives the audio' },
};
/** The page's own recogniser first, because it is the only one that surely works behind other apps. It knows English. */
function chooseEngine() {
  if (!choices) return;
  const want = store.get('captions', 'page'), can = (k) => choices[k] && !skipped.has(k) && (k !== 'page' || $('lang').value === 'en');
  const kind = [want, 'page', 'browser', 'dictation'].find(can);
  setup = kind ? { ...choices[kind], kind, ...ENGINES[kind] } : { kind: 'none' };
  const list = Object.keys(ENGINES).filter((k) => choices[k]), only = $('lang').value !== 'en'; $('enginebox').hidden = !list.length; $('enginepick').disabled = list.length < 2;
  $('enginepick').replaceChildren(...list.map((k) => el('option', { value: k, textContent: ENGINES[k].label + (k === 'page' && only ? ' (English only)' : ''), disabled: k === 'page' && only }))); $('enginepick').value = setup.kind;
  if (kind === 'page' && !welcome.on && !navigator.connection?.saveData) PageSource.warm(loading);
  render();
}
function loading(s) { if (s === 'failed' && phase === 'idle') { skipped.add('page'); return chooseEngine(); } renderWait(); renderEngine(); }
// A first refusal can just mean the page was waiting for a yes. After a second one, listen another way until the page is next opened.
const refused = (kind) => () => {
  if (!choices || !Object.keys(ENGINES).some((k) => k !== kind && choices[k] && !skipped.has(k))) return null;
  const n = store.get('asked', {}), again = n.kind === kind && Date.now() - n.at < 600000; store.set('asked', again ? null : { kind, at: Date.now() });
  if (again) { skipped.add(kind); queueMicrotask(chooseEngine); }
  return 'asked';
};
PageSource.refused = refused('page'); BrowserSource.refused = refused('browser');
const hasEngine = () => (PageSource.available ? fetch('engine/parts.json').then((r) => r.ok, () => false) : false);
/** Claude, stepping out of full screen the first time, when the site asks whether the page may use it. */
function polite(sample) {
  const ask = (call) => (prompt, o) => { let m; const known = store.get('ok.ai'); m = mayAsk(call(prompt, { ...o, onText: (x) => { m?.moved(); o.onText?.(x); } }), known, () => store.set('ok.ai', true)); return m.work; };
  return ask((p, o) => sample(p, o));
}
async function detect() {
  // Electron and the Claude desktop app have no browser speech service, although it looks as if they had one.
  const spoken = BrowserSource.available && !you.app && !/Electron|Claude\//.test(navigator.userAgent) && {};
  if (onClaude) {
    Full.auto = true;
    window.claude.use('downloads').then((d) => { saver = d; });
    window.claude.use('sample').then((s) => you.fix(s && viewersClaude(polite(s), you.used)));
    window.claude.use('desktop').then(offerApp);
    choices = { page: await hasEngine() && {}, browser: spoken }; chooseEngine();
    window.claude.use('dictation').then((d) => { if (d) { choices.dictation = { api: d }; if (phase === 'idle' || phase === 'done') chooseEngine(); } });
    const a = store.get('asked'); if (a && Date.now() - a.at < 60000 && phase !== 'live') trouble = { title: 'Press Start once more', body: 'If you just allowed the microphone, Margin is ready to listen now.' };
  } else {
    if (!you.app) {
      const get = new AppDownload({ save: ({ name, blob, url }) => { if (url) { el('a', { href: url }).click(); return guide(); } const a = el('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); },
        changed() { you.offer(get); $('getapp').querySelector('small').textContent = get.state === 'busy' ? get.label : ''; if (get.state === 'done') toast(get.system === 'win' ? 'Open the file. If Windows warns you, choose More info, then Run anyway' : 'Open the file and drag Margin to Applications'); if (get.state === 'failed') toast('The download stopped. Check your connection and try again'); } });
      you.offer(get); const kept = navigator.standalone || matchMedia('(display-mode:standalone)').matches; $('getapp').hidden = !get.system || (get.system === 'ios' && kept); if (get.system === 'ios') $('getapp').querySelector('span').textContent = 'Add to Home Screen';
      const guide = () => { closeDrawer(); $('phone').dataset.on = get.system; $('phone').showModal(); }; $('getapp').onclick = () => (get.system === 'ios' ? guide() : get.start());
    }
    choices = { page: await hasEngine() && {}, browser: spoken }; chooseEngine();
  }
  choosePace(); renderAll();
}
/** Another AI answers from now on, or none. */
function newBrain(brain) { realBrain = brain; pacer.blocked = null; pacer.holdUntil = 0; proof.until = 0; choosePace(); renderInsight(); renderAnswer(); renderNotes(); renderChat(); }

/* ---------- session ---------- */
let loud = 0, quiet = false;   // when there was last any sound, and whether there has been none for a while
/** A muted microphone gives perfect silence. Better to say so after half a minute than after the lecture. */
function listenFor() { if (!source?.hasLevel || mic !== 'live') { loud = 0; return; } loud ||= Date.now(); if (!quiet && Date.now() - loud > 25000) { quiet = true; renderNotes(); } }
let still = 0;   // set when words stop coming: the speaker has paused
const events = (me) => {
  const mine = (f) => (...a) => { if (source === me.src) f(...a); };
  return {
    partial: mine((t, paused) => { if (voices?.l === lecture) voices.partial(t); lecture.setPartial(t, elapsed()); write(); hear(paused); clearTimeout(still); still = setTimeout(() => hear('long'), setup.kind === 'page' ? 1000 : 500); }),
    final: mine((f) => { const s = lecture.addFinal(voices?.l === lecture ? voices.timed(f) : f, elapsed()); write(); if (s) { hear(setup.kind !== 'page'); $('ask').disabled = false; saveSoon(); if (phase === 'live') { proofread(); pacer.tick(lecture); } } }),
    state: mine((s) => {
      mic = s;
      if (s === 'live' && phase === 'starting') { store.set('asked', null); store.set('draft', null); phase = 'live'; ranAt = performance.now(); keepAwake(true); }
      if (s === 'live') follows();
      if (s === 'idle' && phase === 'live') settle('paused');
      render();
    }),
    level: mine((v) => { if (v > .004) { loud = Date.now(); if (quiet) { quiet = false; renderNotes(); } } const bars = document.querySelectorAll('.wave b'); bars.forEach((b, i) => b.style.setProperty('--l', Math.min(1, v * 1.8 * [.5, .8, 1, .75, .45][i]).toFixed(2))); }),
    gap: mine((n) => { lecture.addGap(n, elapsed()); write(); }),
    behind: mine((n) => { behind = n; renderNotes(); }),
    fail: mine((p) => { trouble = p; render(); }),
    end: mine(() => stop()),
  };
};
function settle(to) { if (ranAt) lecture.seconds = elapsed(); ranAt = 0; phase = to; mic = 'idle'; behind = 0; lecture.closeSegment(); keepAwake(false); save(); }

/* ---------- who is speaking, in a meeting ---------- */
let voices = null;   // tells the voices of one meeting apart. `l` is that meeting
/** The microphone is on. In a meeting the voices are followed too, and in a lecture they never are. */
function follows() {
  if (voices && (voices.l !== lecture || voices.kind !== setup.kind || (voices.heard && voices.heard !== PageSource.worker))) unfollow();
  if (!meeting() || !Speakers.can(setup.kind)) return renderPeople();
  if (!voices) {
    const l = lecture, me = (voices = new Speakers({ kind: setup.kind, known: Math.max(0, ...Object.keys(l.voices).map(Number), ...l.people().map((p) => p.id), ...l.segments.flatMap((s) => (s.who ?? []).map(([, id]) => id))),
      line: (cells, from) => { if (!l.tell(cells, from).length) return; if (l === lecture) { spoke(); saveSoon(); } else if (l !== parked && lectures().some((x) => x.id === l.id)) shelf.put(JSON.parse(JSON.stringify(l))); },
      change: () => { if (l === lecture) renderPeople(); } })); me.l = l;
  }
  voices.listen(); renderPeople();
}
function unfollow() { if (!voices) return; const v = voices; voices = null; v.l.still(); v.close(); renderPeople(); }
/** Who said what is known better now. */
function spoke() { for (let i = 0; i < Math.min(cur + 1, lecture.segments.length); i++) if (i < cur || rows.get(lecture.segments[i].id)?.key) paint(i); renderPeople(); }
/** The number of a speaker's colour. */
const hue = (id) => (lecture.person(id) - 1) % 8;
const faces = () => lecture.people().map((p) => { const b = el('button', { cls: 'who', on: () => whois(p.id) }, p.name, p.guess ? el('i', { textContent: '?' }) : null); b.dataset.hue = hue(p.id); b.title = p.guess ? `Margin heard this name. Press to confirm or change it` : 'Press to change the name'; return keyed(b, `who${p.id}`); });
function renderPeople() {
  const box = $('people'), all = meeting() ? faces() : [], on = voices?.l === lecture && busy();
  const say = !meeting() ? '' : !all.length && on ? (voices.state === 'loading' ? 'Getting ready to tell the voices apart…' : voices.state === 'failed' ? 'The voices can’t be told apart on this device, so there are no speakers.' : 'The speakers appear here once there has been enough of each voice.') : !all.length && phase === 'live' && !Speakers.can(setup.kind) ? choices?.page && setup.kind !== 'page' && $('lang').value === 'en' ? 'Speakers can’t be told apart with these captions. Choose “On this device” under Captions in Settings for that.' : 'Speakers can’t be told apart with these captions.' : '';
  box.hidden = !all.length && !say; fill(box, ...(all.length ? all : say ? [el('p', { textContent: say })] : []));
}
let asked = null;   // the speaker who is being named
function whois(id) {
  const p = lecture.people().find((x) => x.id === lecture.person(id)); if (!p) return; asked = { l: lecture, id: p.id }; const plainName = p.name === `Speaker ${p.id}`;
  $('caller-h').textContent = plainName ? `Who is ${p.name}?` : p.guess ? `Is this ${p.name}?` : p.name; $('called').value = plainName ? '' : p.name;
  const said = lecture.segments.flatMap((s) => (s.who ? lecture.parts(s) : []).filter((x) => x.id && lecture.person(x.id) === p.id).map((x) => x.text)).sort((a, b) => b.length - a.length)[0] ?? ''; $('caller-said').textContent = said ? `“${said.length > 140 ? `${said.slice(0, 140).replace(/\s+\S*$/, '')}…` : said}”` : '';
  const others = lecture.people().filter((x) => x.id !== p.id); $('sames').hidden = !others.length;
  $('sames').lastElementChild.replaceChildren(...others.map((x) => { const b = el('button', { type: 'button', cls: 'who', textContent: x.name, on: () => { $('caller').close(); callIt(x.name); } }); b.dataset.hue = hue(x.id); return b; }));
  $('caller').showModal(); if (matchMedia('(hover:hover)').matches) $('called').select();
}
/** Gives the speaker their name, everywhere in the transcript and the minutes. */
function callIt(name) {
  const { l, id } = asked ?? {}; asked = null; if (!l || l !== lecture) return;
  const KEEP = ['voices', 'summary', 'description', 'now', 'topics', ...LISTS.map(([k]) => k)], state = () => JSON.stringify(KEEP.map((k) => l[k] ?? null)), was = state(), old = l.called(id), two = l.people().some((x) => x.id !== id && x.name === name.trim());
  l.name(id, name); const now = state(); if (now === was) return; const show = () => { spoke(); renderInsight(); save(); }; show();
  toast(two ? `${old} and ${l.called(id)} are one person now` : `${old} is now ${l.called(id)}`, { name: 'Undo', go: () => { if (l !== lecture || state() !== now) return toast('Too late to undo: the minutes have changed'); JSON.parse(was).forEach((v, i) => { l[KEEP[i]] = v; }); show(); } });
}
$('caller').firstChild.addEventListener('submit', (e) => { e.preventDefault(); $('caller').close(); callIt($('called').value); });
$('callcancel').addEventListener('click', () => $('caller').close());

const pacer = new Pacer({
  prior: (l) => courseMemory(lectures(), l), clock: () => elapsed(),
  ask: (req, signal, onDraft) => pacer.brain.notes(req, signal, onDraft),
  onState: (s, x) => { draft = s === 'draft' ? x : null; thinking = s === 'thinking' || s === 'draft'; if (s === 'draft') return renderInsight(); if (s === 'ready') { aiTrouble = null; undo = null; save(); for (let i = 0; i < cur; i++) paint(i); } if (s === 'failed') aiTrouble = x; renderInsight(); if (s !== 'thinking') renderAnswer(); },
});
let undo = null;     // takes back the last deletion, until new notes have been written
let draft = null;   // the notes while they are still being written
function choosePace() {
  pacer.brain = realBrain; Object.assign(pacer, { firstWords: 45, words: 200, gap: 70000 });
  if (!pacer.brain) pacer.blocked = { message: onClaude ? 'Claude isn’t available here, so there are no explanations. Captions still work.' : 'The transcript works without an account. AI notes, answers and corrections need an AI account of yours, or an API key from any AI service.' };
  else if (pacer.blocked && !pacer.blocked.code) pacer.blocked = null;
  aiTrouble = pacer.blocked;
}

function start() {
  if (parked && phase !== 'paused') return toast(`Go back to your paused ${thing(parked)}, or end it first`);
  if (phase === 'done') return again();   // the start page first: a new lecture has another topic, and nobody expects the microphone to open yet
  buzz();
  if (!['idle', 'paused'].includes(phase)) return;
  trouble = null; choosePace(); renderChat();
  if (phase === 'idle') { lecture.course = here; if (!meeting()) Object.assign(lecture, study()); store.set('draft', { title: lecture.title, at: Date.now() }); }
  if (!source) {
    const me = {}, on = events(me), lang = $('lang').value;
    if (setup.kind === 'page') source = new PageSource(on, lang);
    else if (setup.kind === 'dictation') source = new DictationSource(on, lang, setup.api);
    else if (setup.kind === 'browser') source = new BrowserSource(on, lang);
    else { trouble = { title: 'Speech recognition isn’t available here', body: 'Open this page in Chrome or Edge, in a normal browser tab.' }; return render(); }
    me.src = source; source.natural = meeting();
  }
  if (phase === 'idle') body.classList.add('folded');
  phase = 'starting'; follow = true; pacer.all = false; loud = 0; quiet = false;
  // Called straight from the click, with nothing awaited first: browsers insist on it.
  const s = source;
  Promise.resolve(mayAsk(s.start(), store.get('ok.mic'), () => store.set('ok.mic', true)).work).catch((e) => { if (source !== s) return; if (phase === 'live') settle('paused'); phase = lecture.segments.length ? 'paused' : 'idle'; mic = 'idle'; dropSource(); trouble = e.title ? e : { title: 'Couldn’t start listening', body: 'Try again. If it keeps happening, reload the page.' }; render(); });
  render();
}
/** From a finished lecture to the start page, with its course still chosen. */
async function again() { setMode(lecture.kind); await goto(lecture.course || ''); if (matchMedia('(hover:hover)').matches) $('title').focus(); else $('start').focus({ preventScroll: true }); }
/** A short tick on phones that can vibrate. */
const buzz = () => { try { navigator.vibrate?.(8); } catch { /* blocked: fine */ } };
function dropSource() { source?.dispose?.(); source = null; }
async function halt(to) {
  if (!['live', 'starting', 'paused'].includes(phase)) return false;
  const s = source, was = phase; phase = 'stopping'; if (ranAt) { lecture.seconds = elapsed(); ranAt = 0; } render();
  if (was !== 'paused') await s?.stop();
  if (was !== 'paused' && voices?.l === lecture) await voices.rest(to === 'done' ? 8000 : 2500);
  if (phase !== 'stopping') return false;
  if (to === 'done') { dropSource(); const v = voices; if (v) (v.done ?? Promise.resolve()).then(() => { if (voices === v) unfollow(); }); }
  settle(to); write(); return true;
}
async function pause() { buzz(); if (await halt('paused')) { proofread(true); if (lecture.unsent() >= 12) pacer.run(lecture, { all: true }); render(); } }
async function stop() {
  buzz();
  if (!(await halt('done'))) return;
  if (!lecture.segments.length) return fresh();
  body.classList.remove('folded');
  proofread(true); if (pacer.brain && lecture.unsent() >= 6) pacer.run(lecture, { force: true, all: true });
  render(); if (meeting()) renderInsight(); renderSaved();
}
function fresh(over = {}) {
  dropSource(); pacer.reset(); draft = null; ear.reset(); turn?.ctl.abort(); turn = null; viewing = null; chatting?.abort(); chatting = null; closeChat(); if (growing()) grow(false); lecture = make({ ...blank(), ...over }); phase = 'idle'; mic = 'idle'; ranAt = 0; trouble = aiTrouble = null; thinking = false; closeBest(); body.classList.remove('folded'); store.set('open', parked?.id ?? null);
  $('title').value = lecture.title; renderAll();
}
function setMode(kind) { mode = kind === 'meeting' ? 'meeting' : ''; store.set('kind', mode); }
/** Lecture or meeting, chosen before it starts. What was typed as the topic stays. */
function choose(kind) { if (phase !== 'idle' || kind === mode) return; setMode(kind); lecture = make({ ...blank(), title: lecture.title }); renderAll(); }
for (const b of $('kinds').children) b.addEventListener('click', () => choose(b.dataset.kind));
async function leave() { if (['live', 'starting', 'paused'].includes(phase)) { await halt('done'); } }

let lock; async function keepAwake(on) { try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } } catch { /* not supported: nothing depends on it */ } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && phase === 'live') keepAwake(true); });

/* ---------- saving: text only, on this device, and in the person's Margin account if they have one ---------- */
let saveT, full = false, cloud = null;   // cloud: the person's Margin account
/** Never make room by deleting an older lecture. */
function noRoom() { if (full) return; full = true; trouble = { title: 'This browser’s storage is full', body: `This ${thing()} isn’t being saved. Download a course, then delete lectures you no longer need here.` }; renderNotes(); }
const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(save, 800); };
function save() {
  clearTimeout(saveT); if (!lecture.segments.length) return;
  const copy = JSON.parse(JSON.stringify({ ...lecture.toJSON(), seconds: elapsed() }));
  // Never make room by deleting an older lecture.
  shelf.put(copy); cloud?.soon();
  store.set('open', parked?.id ?? (phase === 'done' ? null : lecture.id));
}
function open(id) {
  if (parked?.id === id) return unpark();
  const l = lectures().find((x) => x.id === id); if (!l || occupied()) return;
  park(); here = l.course ?? ''; fresh(); lecture = make(structuredClone(l)); phase = 'done'; $('title').value = lecture.title; follow = false; closeDrawer(); choosePace(); renderAll(); enter(); $('cards').scrollTop = $('scroll').scrollTop = 0; 
}
/** A button that asks to be pressed twice before it deletes anything. */
function twice(b, ask, go) { if (b.classList.contains('sure')) { b.classList.remove('sure'); return go(); } b.classList.add('sure'); toast(ask); setTimeout(() => b.classList.remove('sure'), 3000); }
/** Looking at something else means pausing first, so a recording never stops by accident. */
const occupied = () => { if (busy() && phase !== 'paused') { toast(`Pause this ${thing()} first`); return true; } return false; };
function park() { if (phase !== 'paused') return; save(); parked = lecture; dropSource(); }
function unpark() {
  if (!parked || occupied()) return;
  const l = parked; parked = null; here = l.course || ''; fresh(); lecture = l; phase = 'paused'; $('title').value = l.title; store.set('open', l.id); body.classList.add('folded'); closeDrawer(); choosePace(); renderAll(); enter(); $('start').focus({ preventScroll: true });
}
function endParked() { parked = null; store.set('open', null); toast('Ended and saved'); renderAll(); }
/** Fades the new page in. */
function enter() { for (const n of [$('top'), $('intro'), $('left')]) { n.classList.remove('enter'); void n.offsetWidth; n.classList.add('enter'); } }
let listing = false;   // the page with every lecture is open, instead of the start page. A lecture opened from there leads back to it
/** Out of a finished lecture, to where it was opened. */
const back = () => (parked ? unpark() : listing || !lecture.course ? goto('', true) : goto(lecture.course));
async function goto(course, list = false) { if (occupied()) return; park(); listing = list; here = course; store.set('here', here); fresh(); closeDrawer(); enter(); }
const day = (t) => new Date(t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
function renderSaved() {
  const all = lectures(), n = (id) => all.filter((l) => (l.course || '') === id).length, active = phase === 'idle' ? here : lecture.course || null;
  const row = ({ id, name }) => { const b = el('button', { on: () => goto(id) }, icon('course'), el('span', { textContent: name }), el('small', { textContent: n(id) || '' })); b.setAttribute('aria-current', active === id); return b; };
  $('courses').replaceChildren(...courses.map(row), ...(courses.length ? [] : [el('p', { textContent: 'Make one with the plus for each subject you take.' })])); $('new').setAttribute('aria-current', active === '' && !listing); $('all').setAttribute('aria-current', active === '' && listing); $('all').querySelector('small').textContent = all.length || '';
  $('course').replaceChildren(el('option', { value: '', textContent: 'No course' }), ...courses.map((c) => el('option', { value: c.id, textContent: c.name })), el('option', { value: '+', textContent: 'Add a course…' }));
  $('course').value = phase === 'idle' ? here : lecture.course || '';
  renderHello(); renderList();
}
/** Something came in from another device, or the person signed out (`left`). What is on screen stays, unless it is what changed. */
function fromAccount(left) {
  courses = store.get('courses', []); if (here && !courses.some((c) => c.id === here)) { here = ''; store.set('here', ''); }
  if (phase === 'done') { const l = lectures().find((x) => x.id === lecture.id); if (!l || left) fresh(); else if (!thinking && !turn && JSON.stringify(l) !== JSON.stringify({ ...lecture.toJSON(), seconds: elapsed() })) { lecture = make(structuredClone(l)); $('title').value = lecture.title; renderAll(); } }
  renderSaved(); renderAbout(); renderNotes();
}
function renderHello() {
  const [hi, line] = HELLO[Looks.current] ?? ['', 'What are you learning today?'], h = new Date().getHours();
  $('greet').hidden = Boolean(here) || listing; $('greet').textContent = hi || (h < 5 ? 'Still up?' : h < 12 ? 'Good morning.' : h < 18 ? 'Good afternoon.' : 'Good evening.');
  $('hello').querySelector('h1').textContent = courseName(here) || (listing ? (lectures().some((l) => l.kind === 'meeting') ? 'Your lectures and meetings' : 'Your lectures') : mode ? 'What’s the meeting about?' : line); body.toggleAttribute('data-home', !here && !listing); body.toggleAttribute('data-listing', listing); $('manage').hidden = !here;
}
let sort = '';   // the list shows only 'lecture' or 'meeting', or '' for both
/** The lectures of a course, or all of them on the home page. A search looks through everything that was said and noted. */
function renderList() {
  const both = new Set(lectures().filter((l) => !here || l.course === here).map((l) => thing(l))).size > 1; if (!both) sort = '';
  $('sorts').hidden = !both; $('sorts').replaceChildren(...[['', 'All'], ['lecture', 'Lectures'], ['meeting', 'Meetings']].map(([k, name]) => { const b = el('button', { textContent: name, on: () => { sort = k; renderList(); [...$('sorts').children].find((x) => x.textContent === name)?.focus(); } }); b.setAttribute('aria-pressed', sort === k); return b; }));
  const words = searched($('search').value), all = lectures().filter((l) => (here ? l.course === here : true)), mine = sort ? all.filter((l) => thing(l) === sort) : all;
  const hits = new Map(); if (words.length) for (const l of mine) { const h = look(l, words, courseName(l.course)); if (h) hits.set(l, h.hit); }
  const found = words.length ? mine.filter((l) => hits.has(l)) : mine;
  const home = !here && !listing && !words.length;   // the start page has the game instead of the lectures; a search still finds them from there
  $('getcourse').hidden = !mine.length || home; $('game').hidden = !home; $('empty').hidden = home || mine.length > 0 || words.length > 0; $('shelf').hidden = home || !$('empty').hidden;
  $('empty').querySelector('h2').textContent = here ? 'Nothing recorded here yet' : 'No lectures yet';
  $('empty').querySelector('p').textContent = here ? 'What you record in this course is remembered, so later questions don’t repeat what’s been answered.' : 'Press Start listening when the professor begins. Every lecture is kept here with its notes, answers and transcript.';
  $('shelf').querySelector('h2').textContent = !words.length ? (here ? 'Lectures' : '') : found.length ? `${found.length} ${found.length === 1 ? 'result' : 'results'}` : 'Nothing found';
  let last = '';
  $('list').replaceChildren(...found.flatMap((l) => {
    const del = el('button', { cls: 'icon', ariaLabel: `Delete ${nameOf(l)}`, on: () => twice(del, `Press again to delete this ${thing(l)}`, () => { shelf.drop(l.id); cloud?.gone('lecture', l.id); if (parked?.id === l.id) { parked = null; store.set('open', null); renderNotes(); } renderSaved(); }) }, icon('trash'));
    const at = hits.get(l), hit = at && passage(l, at), about = [!here && courseName(l.course), hit || l.description].filter(Boolean).join(': '), when = words.length ? '' : span(l.started), head = when && when !== last ? el('h2', { textContent: when }) : null; last = when;
    return [head, el('div', {}, el('button', { cls: 'open', on: () => { open(l.id); if (at?.seg && lecture.id === l.id) jump(at.seg); } }, el('span', {}, el('b', {}, l.kind === 'meeting' ? el('i', { cls: 'tag', textContent: 'Meeting' }) : null, nameOf(l)), about ? el('small', { textContent: about }) : null), el('time', { textContent: day(l.started) }), el('time', { textContent: parked?.id === l.id ? 'Paused' : clock(l.seconds) })), del)].filter(Boolean);
  }));
}
/** Under which heading a lecture stands: the last days by name, everything older by its month. */
function span(t) {
  const d = new Date(t), now = new Date(), days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? 'Last seven days' : d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() ? 'Earlier this month' : d.toLocaleDateString(undefined, { month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}
/** The words around the first place where the search was said, or was noted. */
function passage(l, hit) {
  const s = l.segments.find((x) => x.id === hit.seg), words = plain(around(hit)), when = s ? ` at ${clock(s.t)}` : '';
  return hit.what === 'said' ? `“${words}”${when}` : `${{ note: 'In the notes', answer: 'In an answer', chat: 'In the chat' }[hit.what]}${when}: ${words}`;
}
$('search').addEventListener('input', renderList); $('search').addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'Enter') { const b = $('list').querySelector('.open'); if (b) { e.preventDefault(); b.focus(); if (e.key === 'Enter') b.click(); } } if (e.key === 'Escape' && $('search').value) { e.preventDefault(); $('search').value = ''; renderList(); } });
let naming = null;
function nameCourse(id, then) { naming = { id, then }; $('namer-h').textContent = id ? 'Rename course' : 'Add a course'; $('cname').value = courseName(id); closeDrawer(); $('namer').showModal(); $('cname').select(); }
$('namer').firstChild.addEventListener('submit', (e) => {
  e.preventDefault(); const name = $('cname').value.trim(); if (!name) return $('cname').focus();
  let { id, then } = naming;
  if (id) courses.find((c) => c.id === id).name = name; else { id = `c${Date.now()}`; courses.push({ id, name }); }
  if (!store.set('courses', courses)) toast('This browser can’t save courses'); cloud?.soon(); $('namer').close(); then?.(id); renderSaved();
});

/* ---------- drawing ---------- */
const STATE = { idle: 'Mic off', starting: 'Opening the mic…', live: 'Listening', paused: 'Paused, mic off', stopping: 'Finishing…', done: 'Ended, mic off' };
function render() {
  const view = phase === 'idle' || (phase === 'starting' && !lecture.segments.length) ? 'idle' : 'session';
  body.dataset.view = view; body.dataset.phase = phase; body.dataset.kind = lecture.kind ?? '';
  for (const b of $('kinds').children) b.setAttribute('aria-pressed', b.dataset.kind === mode); $('consent').hidden = !mode || listing; $('bar').ariaLabel = mode ? 'Meeting' : 'Lecture';
  const home = $(view === 'idle' ? 'bar' : 'dock'); if ($('ctl').parentNode !== home) { const had = $('ctl').contains(document.activeElement); home.append($('ctl')); if (had) queueMicrotask(() => $('pause').focus({ preventScroll: true })); }
  body.dataset.mic = phase === 'live' ? (mic === 'reconnecting' ? 'reconnecting' : 'live') : 'idle'; body.dataset.level = source?.hasLevel ? 'yes' : 'no';
  $('state').textContent = phase === 'live' && mic === 'reconnecting' ? 'Reconnecting…' : STATE[phase];
  $('start').disabled = !['idle', 'paused', 'done'].includes(phase) || !setup.kind;
  $('start').lastChild.textContent = phase === 'paused' ? 'Resume' : phase === 'done' ? `New ${thing()}` : 'Start listening'; $('transcript').querySelector('h2').textContent = phase === 'done' ? 'Transcript' : 'Live transcript';
  $('pause').disabled = phase !== 'live'; $('stop').disabled = !['live', 'paused', 'starting'].includes(phase);
  $('lang').disabled = Boolean(source); $('enginepick').disabled = (busy() && phase !== 'paused') || $('enginepick').options.length < 2; $('ask').disabled = !lecture.segments.length; $('wipe').hidden = !lecture.segments.some((s) => !s.cut);
  $('privacy').textContent = `${source?.privacy ?? setup.privacy ?? 'Audio is not stored'}. Lectures are saved as text ${cloud?.on ? 'on this device and in your Margin account, in Frankfurt' : you?.app ? `on this ${globalThis.marginApp.phone ? 'phone' : 'computer'} only` : 'in this browser only'}.`; renderEngine();
  $('enginehow').textContent = setup.how ?? '';
  const slow = setup.kind === 'dictation' && phase !== 'done'; $('slow').hidden = !slow; $('slow').firstChild.textContent = 'Claude dictation writes in phrases and stops when another app is in front.'; $('faster').hidden = !choices?.page || $('lang').value !== 'en' || phase === 'live';
  $('start').classList.toggle('wait', phase === 'starting'); renderAbout(); renderWait(); renderNotes(); renderTime(); renderAnswer();
}
/** The line under the box, and the bar at the foot of the sidebar: how it listens, and whether that is ready. */
function renderEngine() {
  const s = PageSource.status, own = setup.kind === 'page', part = own && typeof s === 'number' ? s : 1, language = $('lang').selectedOptions[0]?.textContent;
  $('engine').hidden = !setup.kind || setup.kind === 'none'; $('engine').querySelector('p b').textContent = 'Captions'; $('engine').querySelector('p span').textContent = part < 0.99 ? `getting ready, ${Math.round(part * 100)}%` : own && s !== 'ready' ? 'starting up' : 'ready'; $('engine').querySelector('i b').style.width = `${part * 100}%`; $('engine').lastElementChild.hidden = part >= 0.99;
  $('hint').firstChild.textContent = !setup.kind ? '' : setup.kind === 'none' ? 'This browser has no way to listen.' : `${$('lang').value ? `Listens in ${language}` : 'Listens in your language'}${own ? ', on this device' : ''}.`; $('change').hidden = !setup.kind;
}
function renderAbout() {
  renderField();
  $('title').placeholder = phase === 'idle' ? (mode ? 'Topic, team or project' : 'What is today’s lecture about?') : lecture.auto || `Untitled ${thing()}`; $('title').ariaLabel = `${mode && phase === 'idle' || meeting() ? 'Meeting' : 'Lecture'} topic`; $('title').classList.toggle('named', phase !== 'idle' && Boolean(lecture.auto));
  $('when').textContent = `${day(lecture.started)}, ${new Date(lecture.started).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`; $('when').dateTime = new Date(lecture.started).toISOString(); $('desc').textContent = lecture.description;
  const name = phase === 'idle' ? '' : nameOf(lecture); $('named').textContent = name; document.title = [phase === 'live' ? 'Listening' : phase === 'paused' ? 'Paused' : '', name].filter(Boolean).join(': ') + (name ? ' | Margin' : phase === 'idle' ? 'Margin lecture companion' : ''); $('back').hidden = phase !== 'done';
}
function renderTime() { $('time').textContent = clock(elapsed()); }
function beat() {
  if (phase === 'paused' || phase === 'done') return void pacer.finish(lecture);
  if (phase !== 'live') return;
  renderTime(); pacer.tick(lecture); listenFor();
  const over = lecture.questions.filter((q) => q.leaves != null && q.leaves <= elapsed()).some((q) => q.id === asking);
  if (lecture.expire(elapsed())) { save(); if (over) nextBest(); } else renderCountdown();
}
// The worker keeps the beat while another app or tab is in front. The timer covers browsers that refuse the worker.
try { const w = new Worker(new URL('./tick.js', import.meta.url)); w.onmessage = beat; w.onerror = (e) => e.preventDefault(); } catch { /* the timer below is enough */ }
setInterval(beat, 500);

/* ---------- the transcript, letter by letter ---------- */
const typer = new Typer(), rows = new Map();
let cur = 0, pos = 0;        // the passage being written, and how many of its letters are on the page
let frame = 0, drawn = 0, writing = null;
/** Passage number i as it stands: settled words, then the live guess. `open` means more is coming. */
function line(i) {
  const s = lecture.segments[i], p = lecture.partial, n = lecture.segments.length, joined = p && lecture.joins(p.at);
  if (s) return i === n - 1 && joined ? { id: s.id, t: s.t, text: `${s.text} ${p.text}`, open: true, who: s.who } : { id: s.id, t: s.t, text: s.text, s };
  return i === n && p && !joined ? { id: `s${lecture.seq + 1}`, t: p.at, text: p.text, open: true } : null;
}
const waiting = () => { let n = -pos; for (let i = cur, l; (l = line(i)); i++) n += l.text.length; return Math.max(0, n); };
/** There is something new to write. */
function write() {
  if (document.hidden) return finishWriting();
  typer.push(waiting(), performance.now() / 1000);
  if (!frame) { drawn = performance.now(); frame = requestAnimationFrame(letter); }
}
function letter(t) { const n = typer.take((t - drawn) / 1000); drawn = t; frame = advance(n) ? requestAnimationFrame(letter) : 0; }
/** Writes n more letters. Returns whether any are left. */
function advance(n) {
  for (let l; (l = line(cur)); cur++, pos = 0) {
    pos = Math.min(pos, l.text.length); const room = l.text.length - pos, next = line(cur + 1);
    if (n < room || (l.open && !next)) { pos += Math.min(n, room); draw(l); return n < room; }
    n -= room; pos = l.text.length; paint(cur); if (!next) return false;
  }
  renderWait(); return false;
}
/** Puts everything on the page at once: after opening a lecture, or while nobody is looking. */
function finishWriting() { cancelAnimationFrame(frame); frame = 0; advance(Infinity); }
document.addEventListener('visibilitychange', () => { if (document.hidden) finishWriting(); else stick(); });
function rowOf(id, t, text = '') {
  let row = rows.get(id);
  if (!row) { const txt = el('div', { cls: 'txt' }), at = el('button', { cls: 'at', textContent: clock(t), ariaLabel: `Copy the words at ${clock(t)}`, on: () => { const s = lecture.segments.find((x) => x.id === id); copy(s ? lecture.said(s) : row.text, 'Copied that passage'); } }), bin = el('button', { cls: 'icon bin', ariaLabel: `Delete the passage at ${clock(t)}`, title: 'Delete this passage', on: () => remove([{ id }]) }, icon('trash')); row = { li: el('li', {}, at, txt, bin), txt, id, key: '', text }; rows.set(id, row); $('segs').append(row.li); $('wipe').hidden = false; $('wait').textContent = ''; }
  return row;
}
/** Who spoke last before passage number i. */
const before = (i) => { while (--i >= 0) { const s = lecture.segments[i]; if (s.count) return s.who ? s.who.findLast(([, id]) => id)?.[1] ?? 0 : 0; } return 0; };
/** The name above somebody's words. Nothing where the same person goes on, and nothing where it isn't known. */
function label(id, last) { if (!id || (last && lecture.person(id) === lecture.person(last))) return null; const b = el('button', { cls: 'who', textContent: lecture.called(id), ariaLabel: `${lecture.called(id)} is speaking. Change the name`, on: () => whois(id) }); b.dataset.hue = hue(id); return b; }
const FADE = 420;   // milliseconds a letter takes to appear
/** The passage being written: each new letter fades in. */
function draw(l) {
  const row = rowOf(l.id, l.t); row.key = '';
  // The part whose speakers are known stands as it is, and only what follows is written letter by letter.
  const at = cur, all = l.who ? l.text.split(' ') : [], run = l.who?.findLast(([i, id]) => id && i) ?? l.who?.[0], from = run ? all.slice(0, run[0]).join(' ').length + (run[0] ? 1 : 0) : 0, headed = l.who && from <= pos ? JSON.stringify([l.who, l.text.slice(0, from), lecture.voices, before(at)]) : '';
  if (headed !== (row.headed ?? '')) {
    row.headed = headed; row.live = document.createTextNode(l.text.slice(headed ? from : 0, pos)); row.soft = []; row.txt.replaceChildren(row.live); writing = row;
    if (headed) { let last = before(at); for (const [k, [i, id]] of l.who.entries()) { const b = label(id, last); if (b) row.live.before(b); if (id) last = id; if (i < run[0]) row.live.before(document.createTextNode(`${all.slice(i, l.who[k + 1][0]).join(' ')} `)); else break; } }
  }
  const now = performance.now(), want = l.text.slice(headed ? from : 0, pos);
  if (writing !== row || !row.live?.isConnected) { if (!row.live?.isConnected) { row.live = document.createTextNode(row.txt.textContent); row.txt.replaceChildren(row.live); } row.soft = []; writing = row; }
  // Letters that have faded in become plain text again, so a long passage stays light.
  while (row.soft.length && now - row.soft[0].at > FADE) { const s = row.soft.shift(); row.live.appendData(s.n.textContent); s.n.remove(); }
  let have = row.live.data + row.soft.map((s) => s.n.textContent).join('');
  if (!want.startsWith(have)) { let i = 0; while (i < want.length && want[i] === have[i]) i++; row.soft.forEach((s) => s.n.remove()); row.soft = []; row.live.data = have = want.slice(0, i); }
  const more = want.slice(have.length);
  if (more.length > 12) { row.soft.forEach((s) => s.n.remove()); row.soft = []; row.live.appendData(want.slice(row.live.data.length)); } else if (more) { const n = el('span', { cls: 'ink', textContent: more }); row.txt.append(n); row.soft.push({ n, at: now }); }
  row.text = l.text; stick();
}
/** A passage that is written out, with unclear words marked. */
function paint(i) {
  const l = line(i), s = l?.s; if (!l || s?.cut) return; if (!s) return draw(l);
  const settled = mathsReady() && (i < lecture.segments.length - 1 || phase !== 'live'), row = rowOf(s.id, s.t), key = `${s.text}|${s.unclear ?? ''}|${s.low.length}|${s.gap ?? ''}|${s.fixes?.length ?? 0}|${settled}${s.who ? JSON.stringify([s.who, lecture.voices, before(i)]) : ''}`; if (row.key === key) return;
  row.key = key; row.headed = ''; row.live = null; row.text = s.text; const { txt } = row; txt.replaceChildren(); row.map = []; row.li.className = s.gap ? 'gap' : '';
  if (s.gap) txt.textContent = `About ${s.gap} seconds of audio were missed here.`;
  else {
    const low = new Set(s.low), all = s.text.split(/\s+/), sums = settled ? heard(all) : []; let run = '';
    let first = 0; const flush = (k) => { const t = document.createTextNode(run); txt.append(t); row.map.push([t, first, k]); run = ''; }, put = (n, k, size = 1) => { if (k) run += ' '; flush(k); txt.append(n); row.map.push([n, k, k + size]); first = k + size; };
    const turns = new Map(s.who); let last = before(i);
    for (let k = 0; k < all.length; k++) {
      const id = turns.get(k), b = label(id, last); if (b) { if (k) { run += ' '; flush(k); first = k; } txt.append(b); } if (id) last = id;
      const f = s.fixes?.find((x) => x.i === k), sum = sums.find((x) => x.i === k);
      if (sum) { const m = formula(sum.tex); m.title = `Heard as “${all.slice(k, k + sum.n).join(' ')}”`; put(m, k, sum.n); run = sum.end; k += sum.n - 1; }
      else if (f) { put(mended(s, f, all.slice(k, k + f.n).join(' ')), k, f.n); k += f.n - 1; }
      else if (low.has(k)) put(el('i', { cls: 'dim', textContent: all[k], title: 'Unclear audio: this word may be wrong' }), k);
      else run += (k && !b ? ' ' : '') + all[k];
    }
    flush(all.length);
    row.li.title = s.unclear ? `Unclear audio. ${s.unclear}` : s.low.length >= 3 && s.low.length / s.count > 0.25 ? 'Unclear audio. Several words here may be wrong' : '';
  }
  stick();
}
const lit = new Set();
/** A word that was heard wrongly and put right. Pressing it brings back what was heard. */
function mended(s, f, text) {
  const id = `${s.id} ${f.i} ${f.was}`, b = el('ins', { textContent: text, title: `Heard as “${f.was}”. Press to change it back.`, tabIndex: 0, cls: lit.has(id) ? '' : 'new', on: () => { if (lecture.unfix(s.id, f.i)) { saveSoon(); toast(`Changed back to “${f.was}”`); } } });
  b.setAttribute('role', 'button'); b.addEventListener('keydown', (e) => { if (e.key === 'Enter') b.click(); }); lit.add(id); return b;
}
/** A correction changed a passage: keep the pen where it was, or draw the finished passage again. */
function moved({ seg, at, by }) { const i = lecture.segments.findIndex((s) => s.id === seg); if (i === cur) { if (at < pos) pos = Math.max(at, pos + by); } else if (i < cur) paint(i); }
function redraw() { rows.clear(); writing = null; $('segs').replaceChildren(); typer.reset(); cur = pos = 0; finishWriting(); renderWait(); }
function renderWait() {
  const s = PageSource.status, coming = setup.kind === 'page' && typeof s === 'number' && busy() && phase !== 'paused';
  $('wait').textContent = coming ? `Getting the captions ready, ${Math.round(s * 100)}%. Nothing is lost: what’s being said is written out in a moment.` : lecture.segments.length || lecture.partial || phase !== 'live' ? (phase === 'done' && lecture.segments.length && lecture.segments.every((s) => s.cut) ? 'You deleted this transcript.' : '') : 'Listening. The words appear here as they are spoken.';
}

function renderNotes() {
  const out = [];
  if (parked) out.push(el('div', { cls: 'note' }, el('p', {}, el('b', { textContent: nameOf(parked) }), ` is paused at ${clock(parked.seconds)}.`), el('button', { cls: 'mini', textContent: 'End it', on: endParked }), el('button', { cls: 'mini back', textContent: 'Go back to it', on: unpark })));
  if (!realBrain && !onClaude && known && !nagged && phase === 'idle') out.push(el('div', { cls: 'note' }, el('p', {}, el('b', { textContent: 'The transcript works without an account. ' }), 'AI notes, answers and corrections need an AI account of yours, or an API key from any AI service.'), el('button', { cls: 'mini back', textContent: 'Connect', on: () => you.show() }), el('button', { cls: 'icon', ariaLabel: 'Not now', on: () => { nagged = true; renderNotes(); } }, icon('x'))));
  if (trouble) out.push(el('div', { cls: 'note bad' }, el('p', {}, el('b', { textContent: `${trouble.title}. ` }), trouble.body ?? ''), el('button', { cls: 'icon', ariaLabel: 'Dismiss', on: () => { trouble = null; renderNotes(); } }, icon('x'))));
  if (quiet && phase === 'live') out.push(el('div', { cls: 'note bad' }, el('p', {}, el('b', { textContent: 'No sound is coming in. ' }), 'The microphone may be muted, or the wrong one is chosen. Check it in your system settings; Margin carries on as soon as it hears something.')));
  if (behind) out.push(el('div', { cls: 'note' }, el('p', { textContent: `Captions are about ${behind} seconds behind. They will catch up; nothing is lost.` })));
  const key = out.map((n) => n.textContent).join('|'); if (key === renderNotes.key) return; renderNotes.key = key;
  $('notes').replaceChildren(...out);
}

const nearEnd = () => { const s = $('scroll'); return s.scrollHeight - s.scrollTop - s.clientHeight < 60; };
const stick = () => { if (follow && !picked) $('scroll').scrollTop = $('scroll').scrollHeight; $('follow').hidden = follow || phase !== 'live'; };
$('scroll').addEventListener('scroll', () => { const was = follow; follow = nearEnd(); if (was !== follow) $('follow').hidden = follow || phase !== 'live'; }, { passive: true });
$('follow').addEventListener('click', () => { follow = true; if (peeked) grow(false); stick(); });

/* ---------- deleting parts of the transcript ---------- */
let picked = null;   // the words that are selected: [{ id, from, to }], and `late` when some of them are still being recognised
/** Which words of a passage are inside the selection. A word that is touched counts as a whole. */
function within(row, range) {
  const inside = (node) => { if (!range.intersectsNode(node)) return null; const n = node.data.length, a = node === range.startContainer ? range.startOffset : 0, b = node === range.endContainer ? range.endOffset : n; return a < b ? [a, b] : null; };
  const span = (text, [a, b]) => { const hit = []; let k = 0; for (const m of text.matchAll(/\S+/g)) { if (m.index < b && m.index + m[0].length > a) hit.push(k); k++; } return hit; };
  const s = lecture.segments.find((x) => x.id === row.id); let from = Infinity, to = -1;
  if (row.key && row.map) for (const [node, first, end] of row.map) {
    if (node.nodeType !== 3) { if (range.intersectsNode(node)) { from = Math.min(from, first); to = Math.max(to, end); } continue; }
    const at = inside(node); if (!at || end <= first) continue;
    // Punctuation after a formula belongs to the word before it, so words are counted from the end of the run.
    const hit = span(node.data, at), shift = end - (node.data.match(/\S+/g) ?? []).length; for (const k of hit) { from = Math.min(from, Math.max(0, k + shift)); to = Math.max(to, k + shift + 1); }
  } else {
    // Still being written: the letters are in several pieces, so count along them.
    let n = 0, a = Infinity, b = -1; const walk = document.createTreeWalker(row.txt, NodeFilter.SHOW_TEXT); let said = '';
    for (let t; (t = walk.nextNode()); n += t.data.length, said += t.data) { if (t.parentNode.closest('.who')) { t = { data: '' }; continue; } const at = inside(t); if (at) { a = Math.min(a, n + at[0]); b = Math.max(b, n + at[1]); } }
    const hit = b < 0 ? [] : span(said, [a, b]); if (hit.length) { from = hit[0]; to = hit.at(-1) + 1; }
  }
  if (to < 0) return null; const count = s?.count ?? 0;
  return { id: row.id, from, to: Math.min(to, count), late: to > count };
}
function pick() {
  const sel = getSelection(), range = sel.rangeCount && !sel.isCollapsed && sel.getRangeAt(0), box = $('segs');
  const all = range && range.intersectsNode(box) && box.contains(range.commonAncestorContainer) ? [...rows.values()].filter((r) => range.intersectsNode(r.txt)).map((r) => within(r, range)).filter(Boolean) : [];
  picked = all.length ? { parts: all.filter((p) => p.from < p.to), late: all.some((p) => p.late) } : null;
  const b = $('cut'); b.hidden = !picked; if (!picked) return; $('mend').hidden = !(picked.parts.length === 1 && !picked.late && picked.parts[0].to - picked.parts[0].from <= 12 && !lecture.segments.find((s) => s.id === picked.parts[0].id)?.gap);
  const r = range.getBoundingClientRect(), f = $('scroll').getBoundingClientRect(), touch = matchMedia('(pointer:coarse)').matches, h = b.offsetHeight, w = b.offsetWidth;
  // Above the words, or below them on a phone, where the system's own menu sits above.
  const over = Math.max(r.top, f.top) - h - 8, under = Math.min(r.bottom, f.bottom) + (touch ? 22 : 8);
  b.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, touch || over < 8 ? under : over))}px`; b.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
}
document.addEventListener('selectionchange', pick); $('scroll').addEventListener('scroll', () => picked && pick(), { passive: true }); addEventListener('resize', () => picked && pick());
$('cut').addEventListener('pointerdown', (e) => e.preventDefault());   // keeps the selection
$('cutout').addEventListener('click', cutPicked); $('mend').addEventListener('click', mendPicked);
function cutPicked() {
  if (!picked) return; const { parts, late } = picked;
  if (!parts.length) return toast('Those words are still being written. Try again in a moment.');
  getSelection().removeAllRanges(); pick(); remove(parts, { late });
}
let mending = null;   // the words that are being corrected by hand
function mendPicked() {
  const p = picked?.parts[0], s = p && lecture.segments.find((x) => x.id === p.id); if (!s) return;
  const was = s.text.split(/\s+/).slice(p.from, p.to).join(' '); mending = { l: lecture, ...p, was }; getSelection().removeAllRanges(); pick();
  $('fixer-was').textContent = `Heard as “${was}”`; $('fixed').value = was; $('fixer').showModal(); $('fixed').select();
}
$('fixcancel').addEventListener('click', () => $('fixer').close());
$('fixer').firstChild.addEventListener('submit', async (e) => {
  e.preventDefault(); const m = mending, text = $('fixed').value.trim(); if (!text) return $('fixed').focus(); $('fixer').close(); mending = null;
  await Study.load().catch(() => {});   // tells ordinary words, which may be right elsewhere, from the others
  if (!m || m.l !== lecture) return;
  // The lecture went on while this was being typed, so the words may have moved.
  const s = lecture.segments.find((x) => x.id === m.id), all = s?.text.split(/\s+/) ?? [], k = m.to - m.from, spots = all.map((_, i) => i).filter((i) => all.slice(i, i + k).join(' ') === m.was); if (!spots.length) return toast('Those words have changed in the meantime');
  const from = spots.reduce((a, b) => (Math.abs(b - m.from) < Math.abs(a - m.from) ? b : a)), n = lecture.correct(m.id, from, from + k, text); if (!n) return;
  write(); for (let i = 0; i < cur; i++) paint(i); save(); toast(n > 1 ? `Corrected in ${n} places` : 'Corrected. Margin remembers it');
});
/** Deletes from the transcript, and from the notes what rests on it. The words are gone from storage at once; Undo holds them in memory for a few seconds. */
function remove(parts, { keepNotes = false, late = false } = {}) {
  const l = lecture, top = $('scroll').scrollTop, was = pacer.busy, back = cut(l, parts, { keepNotes }); if (!back) return toast('Those words are still being written. Try again in a moment.');
  pacer.cancel(); pacer.holdUntil = Math.max(pacer.holdUntil, Date.now() + UNDO);
  if (chatting) { chatting.abort(); chatting = null; failed = 'The transcript changed.'; }
  if (turn && !turn.r.text && !l.replies.includes(turn.r) && turn.shown) { turn.ctl.abort(); turn = null; }
  if (viewing && !l.replies.some((r) => r.id === viewing)) viewing = null;
  ear.hear(l.tail(60), elapsed());   // an older question that is now the newest isn't asked again
  const show = () => { redraw(); $('scroll').scrollTop = top; render(); renderInsight(); renderAnswer(); renderChat(); renderSaved(); save(); };
  show(); buzz();
  if (was && phase === 'done') setTimeout(() => { if (l === lecture) pacer.run(l, { force: true }); }, UNDO);
  undo = () => { back(); undo = null; show(); };
  const mine = undo; toast(late ? 'Deleted, except the words still being written' : keepNotes ? 'Transcript deleted. The notes are kept.' : 'Deleted, also from the notes', { name: 'Undo', go: () => (undo === mine && l === lecture ? mine() : toast('Too late to undo: new notes have been written')) });
}
$('wipe').addEventListener('click', () => twice($('wipe'), 'Press again to delete the whole transcript. The notes are kept.', () => remove(lecture.segments.map((s) => ({ id: s.id })), { keepNotes: true })));

/* The transcript is small, because the notes say more. It opens up when a time is pressed, or by hand. */
let peeked = false; const growing = () => body.hasAttribute('data-tall');
function grow(on) { peeked = false; body.toggleAttribute('data-tall', on); const b = $('grow'), what = on ? 'Show less of the transcript' : 'Show more of the transcript'; b.setAttribute('aria-expanded', on); b.ariaLabel = what; b.title = `${what} (T)`; b.querySelector('use').setAttribute('href', on ? '#i-less' : '#i-full'); stick(); }
$('grow').addEventListener('click', () => grow(!growing()));
function jump(id) {
  const row = rows.get(id); if (!row) return;
  follow = false; closeBest(); if (!growing()) { grow(true); peeked = true; } if (!wide.matches) closeChat();
  document.querySelectorAll('.hit').forEach((n) => n.classList.remove('hit'));
  row.li.classList.add('hit'); row.li.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  $('follow').hidden = phase !== 'live';
}
const time = (id) => clock(lecture.segments.find((s) => s.id === id)?.t ?? 0);
const ts = (id) => el('button', { cls: 'ts', textContent: time(id), title: 'Show this moment in the transcript', ariaLabel: `Show ${time(id)} in the transcript`, on: () => jump(id) });
const shown = new Set();
const keyed = (e, k) => { e.dataset.key = k; return e; };
const concepts = (l) => el('dl', {}, ...l.map((t) => { const isNew = !shown.has(`t${t.term}${lecture.id}`); shown.add(`t${t.term}${lecture.id}`); return keyed(el('div', { cls: isNew ? 'new' : '' }, el('dt', {}, ...setAll(t.term), ' ', ts(t.seg)), el('dd', {}, ...setAll(t.definition)), t.example ? el('dd', { cls: 'eg' }, el('b', { textContent: 'Example ' }), ...setAll(t.example)) : null), `t${t.term}`); }));
const points = (l) => el('ul', {}, ...l.map((p) => el('li', {}, ...setAll(p.text), ' ', ts(p.seg))));
/** Formulas to know, each with what it says. */
const formulas = (l) => el('div', { cls: 'formulas' }, ...l.map((f) => keyed(el('div', {}, formula(`\\displaystyle ${f.tex}`), el('p', {}, ...setAll(f.means), ' ', ts(f.seg))), `f${f.tex}`)));
/** A drawing, once for wide and once for narrow places. The style sheet shows the one that fits, so nothing is drawn again when the window changes. */
const sketches = new Map();
function drawing(f) {
  const id = JSON.stringify(f), svg = (w) => { const n = document.importNode(new DOMParser().parseFromString(drawFigure(f, w), 'image/svg+xml').documentElement, true); n.setAttribute('class', w > 480 ? 'broad' : 'thin'); n.setAttribute('aria-hidden', 'true'); return n; };
  let e = sketches.get(id);
  if (!e) {
    const cells = (tag, r) => el('tr', {}, ...r.map((c) => el(tag, {}, ...setAll(c))));
    const body = f.kind === 'steps' ? [el('ol', { cls: f.loop ? 'loop' : '' }, ...f.steps.map((s) => el('li', {}, el('span', {}, ...setAll(s)))))] : f.kind === 'table' ? [el('div', { cls: 'wide' }, el('table', {}, el('thead', {}, cells('th', f.head)), el('tbody', {}, ...f.rows.map((r) => cells('td', r)))))] : [svg(560), svg(340)];
    e = el('figure', { cls: `figure ${f.kind}` }, el('figcaption', {}, el('b', {}, ...setAll(f.title)), f.kind === 'graph' && !f.numbers ? el('span', { textContent: 'Sketch, not to scale' }) : null), ...body, f.note ? el('p', {}, ...setAll(f.note)) : null);
    if (!mathsReady()) return e; if (sketches.size > 60) sketches.clear(); sketches.set(id, e);
  }
  return e.cloneNode(true);
}
const figures = (l) => l.map((f) => { const e = keyed(drawing(f), `g${f.title}`); if (f.seg) (e.querySelector('p') ?? e.appendChild(el('p'))).append(' ', ts(f.seg)); return e; });
let byHand = false;   // the person asked for new notes, so it is said that they are being written
function renderInsight() {
  // The first notes appear as they are written. Later ones are put in whole, so that nothing moves while it is being read.
  byHand = thinking && (byHand || (pacer.all && phase === 'done')); const now = lecture.now, d = now ? null : draft, turn = Boolean(d?.moved && now?.topic), notes = [], words = lecture.segments.length > 0;
  // While new notes are being written, show them as far as they are.
  const n = d ? growNotes(turn ? null : now, d) : now, earlier = [...lecture.topics, ...(turn ? [now] : [])], past = earlier.length;
  const mine = [...lecture.terms.filter((t) => (t.topic ?? past) === past), ...(d?.terms ?? [])].reverse();
  const status = byHand ? 'Updating the notes…' : aiTrouble && lecture.now && busy() ? (pacer.brain ? aiTrouble.message : 'No AI connected, so these notes stand still') : lecture.now ? 'AI notes, can be wrong' : '';
  if (meeting()) return renderMinutes(n, earlier, status);
  notes.push(el('header', {}, el('span', { id: 'ai', textContent: status, title: status }), el('button', { cls: 'mini', id: 'update', textContent: 'Update now', disabled: byHand || !words || !pacer.brain, hidden: phase === 'done' && !lecture.unsent(), on: () => { if (!lecture.unsent()) return toast('The notes are up to date'); byHand = true; if (thinking) renderInsight(); pacer.run(lecture, { force: true, all: phase !== 'live' }); } }), el('button', { cls: 'mini', id: 'copy', disabled: !words, on: () => download(nameOf(lecture), lecture.toMarkdown()) }, icon('down'), 'Download')));
  if (n?.topic) notes.push(el('h2', {}, ...setAll(n.topic.text)));
  if (n?.explanation) notes.push(el('p', { cls: 'lead' }, ...setAll(n.explanation.text), ' ', ts(n.explanation.seg)));
  if (n?.formulas?.length) notes.push(formulas(n.formulas));
  if (n?.figures?.length) notes.push(...figures(n.figures));
  if (mine.length) notes.push(el('h3', { textContent: 'Core concepts' }), concepts(mine));
  if (n?.points.length) notes.push(el('h3', { textContent: 'Key points' }), points(n.points));
  if (past) notes.push(el('h3', { textContent: 'Earlier in this lecture' }), ...earlier.map((t, i) => {
    const terms = lecture.terms.filter((x) => x.topic === i);
    return keep(`topic${i}`, el('details', {}, el('summary', {}, ...setAll(t.topic.text)), t.explanation ? el('p', {}, ...setAll(t.explanation.text), ' ', ts(t.explanation.seg)) : null, t.formulas?.length ? formulas(t.formulas) : null, ...figures(t.figures ?? []), terms.length ? concepts(terms) : null, t.points.length ? points(t.points) : null));
  }).reverse());
  const bare = !n && !realBrain && !onClaude;
  if (bare) notes.push(el('h2', { textContent: 'Transcript only' }), el('p', { cls: 'empty', textContent: aiTrouble?.message ?? 'The transcript works without an account. AI notes, answers and corrections need an AI account of yours, or an API key from any AI service.' }), el('button', { cls: 'go', id: 'joinus', textContent: 'Connect an account', on: () => you.show() }));
  else if (!n) notes.push(el('h2', { textContent: phase === 'done' ? 'No notes' : 'Listening for the first idea' }), el('p', { cls: 'empty', textContent: aiTrouble ? aiTrouble.message : phase === 'done' ? 'There wasn’t enough speech to explain.' : 'After a few sentences, the core concepts are explained here in plain words.' }));
  fill($('now'), ...notes); renderBoard(); renderAbout(); renderPeople();

  if (asking !== null) renderBest();
}
/* ---------- a meeting: its minutes along the times, and beside them what came of it ---------- */
const ticked = (x) => { x.done = !x.done; save(); renderBoard(); };
function renderMinutes(n, earlier, status) {
  const words = lecture.segments.length > 0, has = Boolean(n) || LISTS.some(([k]) => lecture[k].length), out = [];
  out.push(el('header', {}, el('span', { id: 'ai', textContent: status.replace('AI notes', 'AI minutes').replace('the notes', 'the minutes'), title: status }),
    el('button', { cls: 'mini', id: 'update', textContent: 'Update now', disabled: byHand || !words || !pacer.brain, hidden: phase === 'done' && !lecture.unsent(), on: () => { if (!lecture.unsent()) return toast('The minutes are up to date'); byHand = true; if (thinking) renderInsight(); pacer.run(lecture, { force: true, all: phase !== 'live' }); } }),
    has ? el('button', { cls: 'mini', id: 'recap', title: 'Copy the summary, to-dos, decisions and open points', on: () => copy(recap(lecture, nameOf(lecture), day(lecture.started)), 'Copied. Paste it into a message or an email') }, icon('copy'), 'Copy') : null,
    el('button', { cls: 'mini', id: 'copy', disabled: !words, on: () => download(nameOf(lecture), lecture.toMarkdown()) }, icon('down'), 'Download')));
  const point = (t, k, now) => keyed(el('article', { cls: now ? 'point now' : 'point' }, t.topic ? ts(t.topic.seg) : el('span'), el('div', {}, el('h2', {}, ...setAll(t.topic?.text ?? 'Minutes')), t.explanation ? el('p', {}, ...setAll(t.explanation.text)) : null, t.points?.length ? el('ul', {}, ...t.points.map((p) => el('li', {}, ...setAll(p.text), ' ', ts(p.seg)))) : null)), k);
  if (phase === 'done' && lecture.summary) out.push(el('p', { cls: 'gist' }, lecture.summary));
  // While it goes on the newest point comes first. Afterwards the minutes read from the beginning.
  const all = [...earlier.map((t, i) => point(t, `point${i}`)), ...(n ? [point(n, `point${earlier.length}`, phase !== 'done')] : [])]; out.push(...(phase === 'done' ? all : all.reverse()));
  if (!n && !realBrain && !onClaude) out.push(el('h2', { textContent: 'Transcript only' }), el('p', { cls: 'empty', textContent: 'The transcript works without an account. Minutes, to-dos and decisions need an AI account of yours, or an API key from any AI service.' }), el('button', { cls: 'go', id: 'joinus', textContent: 'Connect an account', on: () => you.show() }));
  else if (!n) out.push(el('h2', { textContent: phase === 'done' ? 'No minutes' : 'Listening to the meeting' }), el('p', { cls: 'empty', textContent: aiTrouble ? aiTrouble.message : phase === 'done' ? 'There wasn’t enough speech to write minutes.' : 'After a few sentences, the minutes are written here, point by point.' }));
  fill($('now'), ...out); renderBoard(); renderAbout(); renderPeople();
}
const EMPTY = { actions: 'Tasks appear here, with who does them and by when.', decisions: 'What is agreed appears here.', open: 'Points left without a result appear here.' };
function renderBoard() {
  $('board').hidden = !meeting(); if (!meeting()) return $('board').replaceChildren();
  fill($('board'), ...LISTS.map(([k, title]) => {
    const items = lecture[k], rest = k === 'actions' ? items.filter((x) => !x.done) : items;
    return keyed(el('section', { cls: `lot ${k}` }, el('h3', {}, title, rest.length ? el('small', { textContent: rest.length }) : null), items.length ? el('ul', {}, ...items.map((x) => {
      const tick = k === 'actions' ? el('button', { cls: 'tick', ariaLabel: `Done: ${x.text}`, on: () => ticked(x) }, icon('check')) : null; if (tick) { tick.setAttribute('role', 'checkbox'); tick.setAttribute('aria-checked', Boolean(x.done)); }
      return keyed(el('li', { cls: x.done ? 'done' : '' }, tick, el('div', {}, el('p', {}, ...setAll(x.text)), el('small', {}, owner(x) ? el('b', { textContent: owner(x) }) : null, ts(x.seg))),
        el('button', { cls: 'icon', ariaLabel: `Take out: ${x.text}`, title: 'Take this out', on: () => takeOut(k, x) }, icon('x'))), x.id);
    })) : el('p', { cls: 'none', textContent: phase === 'done' ? 'Nothing noted.' : EMPTY[k] })), k);
  }));
}
function takeOut(k, x) {
  const l = lecture, at = l[k].indexOf(x); strike(l, k, x.id); save(); renderBoard();
  toast('Taken out', { name: 'Undo', go: () => { l.retired = l.retired.filter((t) => t !== x.text); l[k].splice(at, 0, x); if (l === lecture) { save(); renderBoard(); } else shelf.put(JSON.parse(JSON.stringify(l))); } });
}
const openState = {}; const keep = (k, d) => { keyed(d, k); d.open = !!openState[k]; d.addEventListener('toggle', () => { openState[k] = d.open; }); return d; };
function renderAll() { redraw(); render(); renderInsight(); renderSaved(); renderChat(); }

/* ---------- the answer to the latest question asked aloud ---------- */
const ear = new Ear(); let turn = null, viewing = null;   // turn: the question being followed. viewing: an earlier one, or null to follow the latest
const MOST = 2, CAP = 40;   // tries for one question, and the words said after it when it is surely over
/** Follows the newest words. The answer is begun while the question is still being asked, and shown once it has been. */
function hear(paused = false) {
  if (meeting() || !['live', 'stopping'].includes(phase)) return;   // in a meeting nobody waits for the answer to a question
  const h = ear.hear(lecture.tail(60), elapsed(), paused);
  if (h) {
    const q = h.q[0].toUpperCase() + h.q.slice(1); if (h.fresh) begin(q); if (!turn) return;
    turn.q = q; if (!turn.r.question) turn.r.heard = q; if (h.ended) reveal(turn);
    // The last word of an unfinished question may be half a word, so it is left out. A letter or two of difference needs no new answer.
    const words = q.split(' '), want = h.ended ? q : words.slice(0, -1).join(' '), more = want.split(' ').length - turn.sent.split(' ').length;
    if (!turn.runs || (turn.runs < MOST && h.ended && (more > 1 || distance(norm(want), norm(turn.sent)) > 3))) ask(turn, want);
  }
  leaveBehind();
}
function begin(q) { turn?.ctl.abort(); if (turn?.r.pending) { delete turn.r.pending; if (!turn.r.text) lecture.replies = lecture.replies.filter((x) => x !== turn.r); } turn = { l: lecture, r: lecture.newReply(q, elapsed()), q, sent: '', runs: 0, best: 0, open: 0, shown: false, ctl: new AbortController() }; }
/** Puts the question on the card, with whatever is there of its answer. */
function reveal(t) { t.mark = lecture.spoken(); if (t.shown) return; t.shown = true; t.r.at = elapsed(); if (t.skip) { t.shown = false; return; } if (t.open) t.r.pending = true; t.l.replies.push(t.r); viewing = null; renderAnswer(); }
function drop(t) { t.l.replies = t.l.replies.filter((x) => x !== t.r); if (turn === t) turn = null; renderAnswer(); }
async function ask(t, q, byHand = false) {
  const { l, r, ctl } = t, brain = pacer.brain, run = ++t.runs, final = t.shown; t.sent = q; t.skip = false;
  if (!brain || pacer.blocked) { r.failed = !brain && !onClaude ? 'Answers need an AI account or an API key.' : pacer.blocked?.message ?? 'There is no AI to answer.'; return renderAnswer(); }
  t.open++; if (t.shown) { r.pending = true; renderAnswer(); }
  const body = { question: byHand ? `Answer the last question or problem raised in these words: ${l.tail(50)}` : q, open: !final, subject: l.title || l.auto, course: place(l), topic: l.now?.topic?.text, summary: l.summary, recent: l.tail(100), terms: l.terms.slice(-3).map(({ term, definition }) => ({ term, definition })) };
  // A later try knows more of the question, so its words replace those of an earlier one, never the other way round.
  const put = (text) => { const a = readAnswer(text); if (ctl.signal.aborted || run < t.best || a.skip || !a.text) return a; t.best = run; Object.assign(r, { text: a.text, why: a.why, question: a.question || r.question }); if (t.shown) renderAnswer(); return a; };
  for (let n = 0; ; n++) {
    try {
      const a = put(await brain.answer(body, ctl.signal, put)); if (ctl.signal.aborted) return;
      if (a.skip && run === t.runs) { t.skip = true; if (t.shown) { t.open--; if (byHand) toast('Nothing to answer in the last few sentences'); return drop(t); } }
    } catch (e) {
      if (ctl.signal.aborted) return;
      if (!n && !e.permanent && !e.wait && !r.text && t.shown) { await new Promise((ok) => setTimeout(ok, 1000)); if (ctl.signal.aborted) return; continue; }
      if (!r.text && t.shown) r.failed = e.permanent || e.wait || e.code === 'odd' ? e.message : `${you.name} didn’t answer this one.`;
      else if (!r.text) t.sent = '';   // asked again once the question is complete
    }
    break;
  }
  if (--t.open) return;
  // Nothing came of the early try: ask once more, now that the question is complete.
  if (t.shown && !r.text && !r.failed && !final && t.runs < MOST) return ask(t, t.q, byHand);
  delete r.pending; if (t.shown) { saveSoon(); renderAnswer(); }
}
/** Takes the answer off the card when the professor has moved on. It stays in the notes and behind the arrows. */
function leaveBehind() {
  const t = turn; if (!t?.shown || t.r.gone || !['live', 'stopping'].includes(phase)) return;
  const n = lecture.spoken() - t.mark; if (n < 4) return;
  if (n >= CAP || LEAVES.test(lecture.tail(n))) { t.r.gone = true; saveSoon(); renderAnswer(); }
}
const STANDING = { quick: 'Quick answer, can be wrong', checked: 'Checked against the lecture', better: 'Improved after a closer look', professor: 'The professor’s own answer' };
function renderAnswer() {
  if (meeting()) { $('answer').hidden = true; return $('answer').replaceChildren(); }
  const on = busy() && !['starting', 'stopping'].includes(phase), all = lecture.replies, at = viewing ? all.findIndex((r) => r.id === viewing) : on && all.at(-1)?.gone ? all.length : all.length - 1, r = all[at];
  const flip = (n, name, label) => el('button', { cls: 'icon', ariaLabel: label, title: label, disabled: !all[at + n], on: () => { viewing = at + n === all.length - 1 && !all[at + n].gone ? null : all[at + n].id; renderAnswer(); } }, icon(name));
  const state = !r?.text || r.pending ? '' : STANDING[r.by] ?? '';
  $('answer').classList.toggle('ready', Boolean(r?.text)); $('answer').hidden = phase === 'done' && !r;
  fill($('answer'), ...[
    el('header', {}, el('b', {}, icon('bolt'), 'Answer'), el('span', { textContent: state, title: state }),
      all.length > 1 || at === all.length && all.length ? flip(-1, 'prev', 'Question before') : null, all.length > 1 ? flip(1, 'next', 'Next question') : null,
      r?.text ? el('button', { cls: 'icon', ariaLabel: 'Copy the answer', title: 'Copy the answer', on: () => copy(plain(`${r.text} ${r.why}`.trim()), 'Answer copied') }, icon('copy')) : null,
      on && pacer.brain ? el('button', { cls: 'mini', id: 'now2', title: 'Answer what was just said (A)', disabled: !lecture.segments.length || Boolean(r?.pending), textContent: 'Answer now', on: answerNow }) : null),
    r ? el('p', { cls: 'asked' }, ...setAll(lecture.amend(r.question || r.heard, 1e9)), ' ', r.seg ? ts(r.seg) : null) : null,
    r?.text ? el('p', { cls: 'said' }, ...setAll(r.text)) : r?.failed ? el('p', { cls: 'none', textContent: r.failed }) : r ? el('p', { cls: 'none', textContent: 'Answering…' }) : !pacer.brain && !onClaude ? el('p', { cls: 'none' }, 'Answers need an AI account or an API key. ', el('button', { cls: 'mini back', textContent: 'Connect it', on: () => you.show() })) : el('p', { cls: 'none', textContent: aiTrouble && !pacer.brain ? aiTrouble.message : all.length ? 'The professor has moved on. The next question is answered here.' : 'When the professor asks the room a question, the best answer appears here at once.' }),
    r?.why && !r.pending ? el('p', { cls: 'because' }, ...setAll(r.why)) : null,
  ].filter(Boolean));
}
/** For a question that was put without sounding like one. */
function answerNow() { if (meeting() || !lecture.segments.length || lecture.replies.at(-1)?.pending) return; begin('What was just said'); reveal(turn); ask(turn, turn.q, true); }

/* ---------- misheard words are put right, from what the lecture is about ---------- */
// The word list of the subject does this at once and for nothing. After that every stretch of the transcript is read for sense once,
// with a little of what came before and after it. Longer stretches cost less, because the instructions go along each time.
const STRETCH = 110, proof = { busy: false, wait: 3000, until: 0 };
/** `all`: the lecture has stopped or paused, so the last words are read as well. */
async function proofread(all = false) {
  const brain = pacer.brain, l = lecture; if (!brain?.proof || pacer.blocked || proof.busy || phase === 'idle' || Date.now() < proof.until) return;
  const said = l.segments.filter((s) => !s.gap && !s.cut && s.count), end = all || phase !== 'live' ? said.length : said.length - 1, open = []; let n = 0;
  for (const s of said.slice(0, end)) if (s.count > (s.proof ?? 0)) { if (open.length && n + s.count > 200) break; open.push(s); n += s.count; }
  if (!n || (n < STRETCH && !(all || phase !== 'live'))) return;
  proof.busy = true; const counts = open.map((s) => s.count), first = said.indexOf(open[0]), text = open.map((s) => s.text).join('\n'), before = said.slice(0, first).map((s) => s.text).join(' ').slice(-900);
  const after = [...said.slice(said.indexOf(open.at(-1)) + 1).map((s) => s.text), l.partial?.text ?? ''].join(' ').trim().slice(0, 400);
  try {
    const { fixes, odd } = await brain.proof({ kind: l.kind, subject: l.title || l.auto, course: place(l), likely: ready?.hints(text) ?? [], topic: l.now?.topic?.text, about: l.summary, before, text, after, unsure: open.flatMap((s) => { const w = s.text.split(/\s+/); return s.low.map((k) => w[k]); }).filter(Boolean), known: [...new Set([...(courseMemory(lectures(), l).words ?? []), ...l.terms.map((t) => t.term), ...Object.values(l.learned)])] });
    let done = 0; for (const f of fixes) for (const s of open) if (l.fix(s.id, f.wrong, f.right)) { done++; break; }
    for (const t of odd) for (const s of open) if (l.doubt(s.id, t)) { done++; break; }
    // Words that joined a passage while it was being read are read with the next one.
    open.forEach((s, i) => { s.proof = s.count > counts[i] + 12 ? counts[i] : s.count; }); proof.wait = 3000; proof.until = 0;
    if (done && l === lecture) { write(); for (let i = 0; i < cur; i++) paint(i); renderAnswer(); } if (l === lecture) saveSoon();
  } catch (e) { proof.wait = Math.min(120000, e.wait ?? proof.wait * 2); proof.until = Date.now() + (e.permanent ? 300000 : proof.wait); }
  proof.busy = false; if (l === lecture) proofread(all);
}

/* ---------- the chat about the lecture ---------- */
let chatting = null;   // the answer that is being written, or null
const talker = () => realBrain;
const openChat = () => { body.setAttribute('data-chat', ''); $('chatopen').setAttribute('aria-expanded', true); closeBest(); $('line').focus(); };
// The chat ends above the buttons. The room beside it, not the size of the window, decides how the lecture and the buttons are laid out.
new ResizeObserver(() => {
  const { offsetHeight: h, offsetWidth: w } = $('dock'); if (!h) return; body.style.setProperty('--dock', `${h}px`);
  body.toggleAttribute('data-one', w < 900); body.toggleAttribute('data-slim', w < 820); body.toggleAttribute('data-tight', w < 640);
}).observe($('dock'));
function closeChat() { body.removeAttribute('data-chat'); $('chatopen').setAttribute('aria-expanded', false); }
function bubble(m) {
  if (m.you) return el('p', { cls: 'you', textContent: m.text });
  const out = el('div', { cls: 'it' }); let ul = null;
  for (const { bullet, parts, figure } of readChat(m.text)) {
    if (figure) { ul = null; out.append(drawing(figure)); continue; }
    const kids = parts.map((p) => { if (p.m) return formula(p.m, p.block); if (p.b) return el('b', {}, ...setAll(p.b)); if (p.at == null) return p.t; const s = lecture.segments.findLast((x) => Math.floor(x.t) <= p.at); return s ? ts(s.id) : ''; });
    if (bullet) { if (!ul) out.append((ul = el('ul'))); ul.append(el('li', {}, ...kids)); } else { ul = null; out.append(el('p', {}, ...kids)); }
  }
  return out;
}
function renderChat() {
  $('line').placeholder = $('line').ariaLabel = `Ask about the ${thing()}`; $('chat').ariaLabel = `Chat about this ${thing()}`;
  const log = $('log'), l = lecture, end = log.scrollHeight - log.scrollTop - log.clientHeight < 80, last = l.chat.at(-1);
  $('chatclear').hidden = !l.chat.length; $('send').classList.toggle('halt', Boolean(chatting)); $('send').ariaLabel = chatting ? 'Stop' : 'Send'; $('send').querySelector('use').setAttribute('href', chatting ? '#i-halt' : '#i-send'); $('send').disabled = !chatting && !$('line').value.trim();
  if (!l.chat.length) return fill(log, el('p', { cls: 'none', textContent: talker() ? (meeting() ? 'Ask what was said or agreed, or have a message written.' : 'Ask anything about this lecture, or about the subject.') + ' Margin has been listening too.' : onClaude ? 'Claude isn’t available here, so there is nobody to ask.' : `Connect your AI to ask about the ${thing()}.` }), el('div', { cls: 'chips' }, ...(talker() || onClaude ? [] : [el('button', { textContent: 'Connect your AI', on: () => you.show() })]), ...(talker() ? (meeting() ? MEETING_STARTERS : STARTERS) : []).map((t) => el('button', { textContent: t, on: () => tell(t) }))));
  fill(log, ...l.chat.map(bubble), ...(chatting && last.you ? [el('p', { cls: 'none', textContent: 'Answering…' })] : []), ...(l === lecture && failed ? [el('p', { cls: 'none' }, failed, ' ', el('button', { cls: 'mini back', textContent: 'Try again', on: () => reply() }))] : []));
  if (end || last?.you) log.scrollTop = log.scrollHeight;
}
let failed = '';
function tell(text) { text = text.trim(); if (!text || chatting || !talker()) return; lecture.chat.push({ you: true, text }); $('line').value = ''; fit(); reply(); }
async function reply() {
  const l = lecture, ctl = (chatting = new AbortController()); let m = null; failed = ''; renderChat(); $('log').scrollTop = $('log').scrollHeight;
  const put = (text) => { if (ctl.signal.aborted || l !== lecture || !text.trim()) return; if (!m) l.chat.push((m = { you: false, text: '' })); m.text = text; renderChat(); };
  try {
    const say = passages(l.segments.filter((s) => s.count).map((s) => `[${clock(s.t)}] ${l.said(s)}`), l.chat.filter((m) => m.you).slice(-2).map((m) => m.text).join(' ')) + (l.partial ? `\n[${clock(l.partial.at)}] ${l.partial.text}` : '');
    const question = l.chat.filter((m) => m.you).slice(-2).map((m) => m.text).join(' '), notes = notesFor(l, question, l.meeting ? LISTS.flatMap(([k, title]) => l[k].map((x) => `${title}: ${x.text}${owner(x) ? ` (${owner(x)})` : ''}${x.done ? ', done' : ''}`)) : []);
    // The last lecture in short, and from all of them what fits the question.
    const last = (courseMemory(lectures(), l).summaries.at(-1) ?? '').slice(0, 700), earlier = [last, fitting(courseNotes(lectures(), l), question, 1800)].filter(Boolean).join('\n');
    put(await talker().chat({ kind: l.kind, said: l.chat.map(({ you, text }) => ({ you, text })), live: busy(), course: place(l), subject: l.title || l.auto, earlier, notes, transcript: say }, ctl.signal, put));
    if (!m && !ctl.signal.aborted) throw new Error('empty');
  } catch (e) { if (!ctl.signal.aborted) failed = e.permanent || e.wait || e.code === 'odd' ? e.message : `${you.name} didn’t answer.`; }
  if (chatting === ctl) chatting = null; if (l === lecture) renderChat(); if (l === lecture) save();
}
const fit = () => { const t = $('line'); t.style.height = 'auto'; t.style.height = `${Math.min(140, t.scrollHeight)}px`; $('send').disabled = !chatting && !t.value.trim(); };
$('line').addEventListener('input', fit);
$('line').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); tell($('line').value); } });
$('say').addEventListener('submit', (e) => { e.preventDefault(); if (chatting) { chatting.abort(); chatting = null; renderChat(); saveSoon(); } else tell($('line').value); });
$('chatopen').addEventListener('click', () => (body.hasAttribute('data-chat') ? closeChat() : openChat())); $('chatclose').addEventListener('click', closeChat);
$('chatclear').addEventListener('click', () => { chatting?.abort(); chatting = null; failed = ''; lecture.chat = []; renderChat(); save(); toast('Chat cleared'); });

/* ---------- the best question to ask now ---------- */
let looking = false;   // the card was opened a moment ago and the AI is still reading the latest words
let asking = null;   // the question on the card: an id, '' when there is none yet, null when the card is closed
const live = busy;
function openBest() {
  if (meeting()) return;
  asking = lecture.questions[0]?.id ?? ''; $('ask').setAttribute('aria-expanded', true); $('best').hidden = false;
  // Read what was said since the last notes, in case it calls for a better question.
  if (pacer.brain && lecture.unsent() >= (asking ? 40 : 15)) pacer.run(lecture, { force: true });
  looking = thinking; renderBest();
}
function closeBest() { asking = null; looking = false; $('best').hidden = true; $('best').replaceChildren(); $('ask').setAttribute('aria-expanded', false); }
function nextBest() { asking = lecture.questions[0]?.id ?? ''; renderBest(); }
function renderBest() {
  if (asking === null) return;
  let q = lecture.questions.find((x) => x.id === asking); const gone = asking && !q, answered = gone && lecture.answered.some((x) => x.id === asking);
  if (!q) { q = lecture.questions[0]; asking = q?.id ?? ''; }
  const act = (f) => () => { f(); save(); nextBest(); }, btn = (textContent, on, cls = '') => el('button', { cls, on }, el('span', { textContent }));
  looking &&= thinking;   // later rounds of notes go on in the background and leave the card in peace
  const status = answered ? 'The professor just answered the last one.' : '';
  fill($('best'), ...[
    el('header', {}, el('b', { textContent: !q ? 'Best question' : phase === 'done' ? 'Still worth asking' : 'Ask this now' }), el('span', { textContent: status }), el('button', { cls: 'icon', ariaLabel: 'Close', title: 'Close', on: () => { closeBest(); $('ask').focus(); } }, icon('x'))),
    q ? el('p', { cls: 'q' }, ...setAll(q.text)) : looking ? el('p', { cls: 'none', textContent: 'Checking what was just said…' }) : el('p', { cls: 'none', textContent: aiTrouble ? aiTrouble.message : !lecture.now ? 'A little more has to be said first. Ask again in a moment.' : 'Nothing is worth asking right now. What’s been said so far is clear or already answered.' }),
    q && el('p', { cls: 'why' }, ...setAll(q.why), ' ', ts(q.seg)),
    q?.leaves != null && live() ? el('p', { cls: 'left' }, 'The topic has moved on, so this question goes soon.') : null,
    q && el('div', { cls: 'ctl' }, btn('I asked it', act(() => { lecture.retire(q.id, true); toast('Marked as asked'); }), 'go'), btn('Another', act(() => { lecture.pass(q.id); if (!lecture.questions.length && pacer.brain && lecture.unsent()) pacer.run(lecture, { force: true }); })),
      q.leaves != null && live() ? btn('Keep it', () => { lecture.pin(q.id); save(); renderBest(); }) : btn('Copy', () => copy(plain(q.text), 'Question copied'))),
  ].filter(Boolean)); renderCountdown();
}
function renderCountdown() {
  const q = asking && lecture.questions.find((x) => x.id === asking), at = $('best').querySelector('.left'); if (!q || q.leaves == null || !live()) return;
  if (!at) renderBest();
}
$('ask').addEventListener('click', () => (asking === null ? openBest() : closeBest()));

async function copy(text, msg) { try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast('Copying is blocked in this browser'); } }

/** Must run straight from the click, so the browser lets the file through. */
async function download(name, text) {
  const filename = `${name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'Lecture'}.md`;
  if (onClaude) {
    if (!saver) return copy(text, 'Downloads aren’t available here, so it was copied instead');
    await Full.stepOut();
    try { await saver.save({ filename, data: text }); toast('Downloaded'); }
    catch (e) { if (e.code === 'declined') return; if (e.code === 'rate_limited') return toast('Another download is waiting for you. Try again in a moment.'); copy(text, 'The download didn’t work, so it was copied instead'); }
    return;
  }
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), download: filename }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('Downloaded');
}

/* ---------- its own window, without anything around it ---------- */
// Chrome and Edge can put a website in a window of its own. On Android that is little more than a bookmark, and there is a real app.
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); if (/Android/.test(navigator.userAgent)) return; $('install').hidden = false; $('install').onclick = () => { $('install').hidden = true; e.prompt(); }; });
async function offerApp(d) {
  if (!d) return;
  if (d.app) { Full.auto = false; try { d.app.dock.setIcon(await appIcon()); } catch { /* it keeps the plain icon */ } return; }
  const state = await d.install?.state().catch(() => ''), on = state === 'installed' && d.install.open; if (state !== 'available' && !on) return;
  $('install').hidden = false; $('install').lastChild.textContent = on ? 'Open the app' : 'Install as an app';
  $('install').addEventListener('click', () => { if (on) d.install.open(); else d.install.request().catch(() => toast('It wasn’t installed')); });
}
async function appIcon() {
  const img = new Image(), svg = logo('').replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" ');
  img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`; await img.decode(); const c = el('canvas', { width: 512, height: 512 }); c.getContext('2d').drawImage(img, 0, 0, 512, 512); return c.toDataURL('image/png');
}

/* ---------- full screen ---------- */
function renderFull() { const b = $('full'), what = Full.on ? 'Leave full screen' : 'Full screen'; b.hidden = !Full.can; body.toggleAttribute('data-full', Full.can); b.ariaLabel = b.title = what; b.querySelector('use').setAttribute('href', Full.on ? '#i-less' : '#i-full'); }
$('full').addEventListener('click', () => Full.toggle()); document.addEventListener('fullscreenchange', renderFull); renderFull();

/* ---------- looks ---------- */
const tiles = [];
const runner = game({ box: $('game'), ready: () => body.dataset.view === 'idle' && !$('game').hidden && !body.classList.contains('drawer'), best: { get: () => store.get('best', 0), set: (n) => store.set('best', n) } });
const alive = wake({ scene: $('scene'), hero: $('hero'), view: () => body.dataset.view === 'idle' });
new MutationObserver(() => alive.go()).observe(body, { attributes: true, attributeFilter: ['data-view'] });
/** These pictures come from scenes.js and hold nothing that anybody typed. */
function drawLook() {
  const id = Looks.current; $('scene').innerHTML = backdrop(id); $('logo').innerHTML = logo(id); $('hero').innerHTML = hero(id); body.toggleAttribute('data-snow', id === 'christmas');
  for (const b of tiles) b.setAttribute('aria-pressed', b.dataset.look === id); $('auto').checked = Looks.auto; renderHello(); alive.dress(id); runner.dress(id);
}
/** The new look opens like a circle from where it was chosen. */
async function changeLook(id, from) {
  const was = Looks.current, put = () => { Looks.set(id); drawLook(); }, b = from.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion:reduce)').matches || (id ?? Looks.season()) === was) return put();
  const t = document.startViewTransition(put); t.finished.catch(() => {});
  try { await t.ready; document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px at ${x}px ${y}px)`] }, { duration: 560, easing: 'cubic-bezier(.3,.7,.2,1)', pseudoElement: '::view-transition-new(root)' }); await t.finished; } catch { /* the look is on, only without the show */ }
  for (const k of [.2, .5, .8]) setTimeout(() => alive.burst(innerWidth * k, innerHeight * .22), k * 420);
}
/** The picker is drawn the first time it is opened. */
function fillLooks() {
  if (tiles.length) return;
  [Looks.SEASONS, Looks.CLASSICS].forEach((set, i) => document.querySelectorAll('.lookgrid')[i].append(...set.map(([id, name]) => { const pic = el('span', { cls: 'pic' }); pic.innerHTML = preview(id); pic.append(el('b')); const b = el('button', { type: 'button', on: () => changeLook(id, b) }, pic, name);
    b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); b.style.setProperty('--tx', ((e.clientX - r.left) / r.width - .5).toFixed(3)); b.style.setProperty('--ty', ((e.clientY - r.top) / r.height - .5).toFixed(3)); }); b.addEventListener('pointerleave', () => { b.style.removeProperty('--tx'); b.style.removeProperty('--ty'); });
    b.dataset.look = id; tiles.push(b); return b; })));
  drawLook();
}
$('auto').addEventListener('change', () => changeLook($('auto').checked ? null : Looks.current, $('auto').nextElementSibling));
$('looks').addEventListener('click', () => { closeDrawer(); fillLooks(); $('looker').showModal(); tiles.find((b) => b.ariaPressed === 'true')?.focus(); });

/* ---------- what is being studied: the program is the student's, the subject belongs to the lecture and is remembered for its course ---------- */
/** While a lecture is being set up this is what it will have; afterwards, what it has. */
function study() {
  if (meeting()) return { program: '', subject: '' };   // the word lists are those of university subjects
  if (phase !== 'idle') return { program: lecture.program ?? '', subject: lecture.subject ?? '' };
  const program = store.get('program', ''), c = courses.find((x) => x.id === here); return { program, subject: (c ? c.subject : store.get('subject')) ?? '' };
}
/** Where a lecture belongs, in words, for the AI. */
function place(l) { const s = Study.subject(l.subject)?.name, p = Study.program(l.program)?.name; return [courseName(l.course), s ?? p].filter(Boolean).join(', '); }
let tuned = '';
/** Gets the words of the chosen subject ready. Building them takes a moment, so it waits until the page has nothing else to do. */
function tune() {
  const { program, subject } = study(), english = $('lang').value === 'en', key = `${program} ${subject} ${english}`; if (key === tuned) return; tuned = key; ready = null; if (!program) return;
  Study.load().then(() => new Promise((ok) => (window.requestIdleCallback ?? setTimeout)(ok, { timeout: 400 }))).then(() => { if (tuned === key) { ready = Study.wordsFor(program, subject, english); renderField(); } }).catch(() => { if (tuned === key) tuned = ''; });
}
function renderField() {
  tune(); const { program, subject } = study(), p = Study.program(program), s = Study.subject(subject), b = $('field');
  b.classList.toggle('unset', !program);
  b.children[1].textContent = !program ? 'Choose your program and subject' : !p ? program : s && p.subjects.includes(subject) ? `${s.name}, ${p.short}` : `All subjects, ${p.short}`;
}
function pickStudy(change) {
  const next = { ...study(), ...change }; if (change.program !== undefined && !Study.program(next.program)?.subjects.includes(next.subject)) next.subject = '';
  if (change.program !== undefined) store.set('program', next.program);
  const c = courses.find((x) => x.id === (phase === 'idle' ? here : lecture.course)); if (c) { c.subject = next.subject; store.set('courses', courses); } else store.set('subject', next.subject); cloud?.soon();
  if (phase !== 'idle') { Object.assign(lecture, next); save(); } renderField(); fillStudies();
}
function fillStudies() {
  const { program, subject } = study(), p = Study.program(program), btn = (text, small, on, pressed) => { const b = el('button', { type: 'button', on }, el('b', { textContent: text }), small ? el('small', { textContent: small }) : null); b.setAttribute('aria-pressed', pressed); return b; };
  const had = document.activeElement?.textContent, count = (l) => Study.termsOf(l).length.toLocaleString();
  $('programs').replaceChildren(...Study.programs().map((x) => btn(x.short, x.name, () => pickStudy({ program: x.short === program ? '' : x.short }), x.short === program)));
  $('subjectbox').hidden = $('wordlist').hidden = !p; if (p) {
    $('subjects').replaceChildren(btn('All subjects', '', () => pickStudy({ subject: '' }), !p.subjects.includes(subject)), ...p.subjects.map((id) => btn(Study.subject(id).name, '', () => pickStudy({ subject: id }), id === subject)));
    const list = Study.chosen(program, subject), box = $('wordlist'); box.firstElementChild.textContent = `${count(list)} words and names to listen for`;
    const show = () => box.lastElementChild.replaceChildren(...(box.open ? list.flatMap((s) => [list.length > 1 ? el('h3', { textContent: s.name }) : null, ...s.groups.flatMap((g) => [el('b', { textContent: g.name }), el('p', { textContent: g.terms.join(', ') })])]).filter(Boolean) : [])); box.ontoggle = show; show();
  }
  if ($('studies').open) [...$('studies').querySelectorAll('#programs button,#subjects button')].find((b) => b.textContent === had)?.focus({ preventScroll: true });
}
for (const b of [$('field'), $('field2')]) b.addEventListener('click', () => { closeDrawer();
  closeDrawer(); const was = JSON.stringify(study()); $('studies-msg').textContent = Study.programs().length ? '' : 'Loading the word lists'; $('studies').showModal();
  Study.load().then(() => { $('studies-msg').textContent = ''; fillStudies(); }, () => { $('studies-msg').textContent = 'The word lists couldn’t be loaded. Check the connection and open this again.'; });
  // A subject chosen in the middle of a lecture also corrects what has been written so far.
  $('studies').addEventListener('close', () => { if (phase === 'idle' || was === JSON.stringify(study())) return; const l = lecture; (function wait(n) { if (l !== lecture || n > 20) return; if (!ready) return setTimeout(wait, 150, n + 1); const k = l.segments.reduce((sum, s) => sum + l.spot(s), 0); if (k) { redraw(); save(); toast(`${k} ${k === 1 ? 'word' : 'words'} put right`); } })(0); }, { once: true });
});

const SIZES = [['small', 'Small'], ['', 'Medium'], ['large', 'Large']], setSize = (v) => { if (!SIZES.some(([k]) => k === v)) v = v === 'huge' ? 'large' : ''; document.documentElement.dataset.size = v; store.set('size', v); for (const r of $('sizes').querySelectorAll('input')) r.checked = r.value === v; stick(); };
$('sizes').append(...SIZES.map(([value, name]) => el('label', {}, el('input', { type: 'radio', name: 'size', value, on: () => setSize(value) }), el('span', { textContent: name })))); setSize(store.get('size', ''));
/** One size up, or round again from the smallest. */
const nextSize = (by = 1) => { const n = (SIZES.findIndex(([k]) => k === store.get('size', '')) + by + SIZES.length) % SIZES.length; setSize(SIZES[n][0]); toast(`Text size: ${SIZES[n][1].toLowerCase()}`); };
$('aa').addEventListener('click', () => nextSize());

/* ---------- controls ---------- */
$('getcourse').addEventListener('click', () => { const name = courseName(here) || 'All my lectures'; download(name, courseMarkdown(name, lectures().filter((l) => !here || l.course === here))); });
const closeDrawer = () => body.classList.remove('drawer'), wide = matchMedia('(min-width:1181px)');
$('start').addEventListener('click', start); $('pause').addEventListener('click', pause); $('stop').addEventListener('click', stop);
for (const b of [$('settings'), $('change')]) b.addEventListener('click', () => { closeDrawer(); $('setter').showModal(); });
$('new').addEventListener('click', async () => { await goto(''); if (phase === 'idle' && matchMedia('(hover:hover)').matches) $('title').focus(); });
$('all').addEventListener('click', () => goto('', true)); $('back').addEventListener('click', back);
for (const b of [$('youai'), $('you')]) b.addEventListener('click', closeDrawer);
$('addcourse').addEventListener('click', () => nameCourse('', (id) => { if (!busy()) goto(id); })); $('cancel').addEventListener('click', () => $('namer').close());
$('rename').addEventListener('click', () => nameCourse(here));
$('remove').addEventListener('click', () => twice($('remove'), 'Press again to delete this course. Its lectures are kept.', () => { const id = here; courses = courses.filter((c) => c.id !== id); store.set('courses', courses); cloud?.gone('course', id); for (const l of lectures().filter((x) => x.course === id)) shelf.put({ ...l, course: '' }); if (parked?.course === id) parked.course = ''; goto(''); }));
$('course').addEventListener('change', () => { const put = (id) => { if (phase === 'idle') { here = id; store.set('here', id); } else { lecture.course = id; save(); } renderSaved(); }; const v = $('course').value; if (v === '+') { renderSaved(); nameCourse('', put); } else put(v); });
function useEngine(kind) { store.set('captions', kind); store.set('asked', null); skipped.delete(kind); if (phase !== 'live') dropSource(); chooseEngine(); }
$('enginepick').addEventListener('change', () => useEngine($('enginepick').value)); $('faster').addEventListener('click', () => useEngine('page'));
$('title').addEventListener('input', () => { lecture.title = $('title').value; saveSoon(); }); $('title').addEventListener('change', () => { renderSaved(); renderAbout(); }); $('title').addEventListener('keydown', (e) => { if (e.key === 'Enter' && phase === 'idle') start(); });
$('menu').addEventListener('click', () => { if (wide.matches) body.classList.remove('folded'); else body.classList.add('drawer'); }); $('fold').addEventListener('click', () => body.classList.add('folded')); $('scrim').addEventListener('click', closeDrawer);
/** Esc steps back once: whatever is on top closes first. */
function stepBack() {
  const f = document.activeElement;
  if (body.classList.contains('drawer')) { closeDrawer(); return $('menu').focus(); }
  if (body.hasAttribute('data-chat')) { closeChat(); return $('chatopen').focus(); }
  if (asking !== null) { closeBest(); return $('ask').focus(); }
  if (f?.matches('input,select,textarea')) return f.blur();
  if (viewing) { viewing = null; return renderAnswer(); }
  if (phase === 'done') return back();
  if (listing) return goto('');
  if (parked) unpark();
}
const KEYS = [
  ['S', 'Start listening, or resume', () => $('start').disabled || start()], ['P', 'Pause', () => phase === 'live' && pause()],
  ['Q', 'Show the best question to ask now, in a lecture', () => !meeting() && body.dataset.view === 'session' && !$('ask').disabled && $('ask').click()], ['A', 'Answer what was just said, in a lecture', () => $('now2')?.click()], ['C', 'Ask Margin something', () => body.dataset.view === 'session' && openChat()], ['T', 'Show more or less of the transcript', () => body.dataset.view === 'session' && grow(!growing())], ['N', 'Go home, for something new', () => $('new').click()],
  ['M', 'Switch between lecture and meeting, on the start page', () => choose(mode ? '' : 'meeting')], ['D', 'Download the notes', () => { const b = $(phase === 'idle' ? 'getcourse' : 'copy'); if (!b.hidden && !b.disabled) b.click(); }], ['F', 'Full screen', () => Full.toggle()], ['Z', 'Text size: small, medium or large', () => nextSize()], ['L', 'Change the look', () => $('looks').click()], [',', 'Settings', () => $('settings').click()],
  ['B', 'Show or hide the sidebar', () => { if (!wide.matches) body.classList.toggle('drawer'); else body.classList.toggle('folded'); }], ['?', 'Show these shortcuts', () => $('keys').click()],
];
$('keylist').append(...[...KEYS, ['Del', 'Delete the selected words of the transcript'], ['Ctrl K', 'Search your lectures'], ['↑ ↓', 'Move through lectures and courses'], ['Space', 'Play the game on the start page'], ['Esc', 'Close, or go back']].map(([k, what]) => el('div', {}, el('dt', {}, el('kbd', { textContent: k })), el('dd', { textContent: what }))));
$('keys').addEventListener('click', () => { closeDrawer(); $('keyer').showModal(); });
document.addEventListener('keydown', (e) => {
  if (welcome.on) return;   // nothing behind the front page may answer to a key
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]') && body.dataset.view === 'idle') { e.preventDefault(); return $('search').select(); }
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape') { e.preventDefault(); return stepBack(); }
  if (e.target.closest?.('input,select,textarea')) return;
  if (picked && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); return cutPicked(); }
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], group = step && e.target.closest?.('#list,#courses');
  if (group) { const all = [...group.querySelectorAll('#list .open,#courses button')], i = all.indexOf(e.target); if (i >= 0) { e.preventDefault(); all[(i + step + all.length) % all.length].focus(); } return; }
  const hit = !e.repeat && KEYS.find(([k]) => k.toLowerCase() === e.key.toLowerCase()); if (hit) { e.preventDefault(); hit[2](); }
});
$('looker').addEventListener('keydown', (e) => { if (!tiles.includes(e.target)) return; const cols = getComputedStyle(e.target.parentNode).gridTemplateColumns.split(' ').length, step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key]; if (!step) return; const n = tiles[tiles.indexOf(e.target) + step]; if (n) { e.preventDefault(); n.focus(); n.click(); } });
for (const d of document.querySelectorAll('dialog:not(#agree)')) d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
const drawMaths = () => loadMaths().then(() => { if (mathsReady()) { redraw(); renderInsight(); renderAnswer(); renderChat(); } }); (window.requestIdleCallback ?? setTimeout)(drawMaths);
for (const id of ['course', 'enginepick', 'lang']) dress($(id));
$('lang').append(...LANGS.map(([value, textContent]) => el('option', { value, textContent }))); $('lang').value = store.get('language', 'en'); $('lang').addEventListener('change', () => { store.set('language', $('lang').value); chooseEngine(); tune(); });
addEventListener('pagehide', save); addEventListener('beforeunload', (e) => { if (phase === 'live') e.preventDefault(); });

// A reload in the middle of a lecture brings it back, paused.
const typed = store.get('draft'); if (typed && Date.now() - typed.at < 300000) lecture.title = $('title').value = typed.title;
const id = store.get('open'), unfinished = id && lectures().find((l) => l.id === id);
if (unfinished) { lecture = make(structuredClone(unfinished)); phase = 'paused'; $('title').value = lecture.title; body.classList.add('folded'); }
you = account({ $, el, icon, store, toast, lecture: () => lecture, changed: newBrain });
const rules = terms({ $, store, after: welcome.closed }); $('aboutmargin').hidden = !welcome.can; $('aboutmargin').addEventListener('click', () => { $('setter').close(); welcome.show(); }); $('readterms').addEventListener('click', () => { $('setter').close(); rules.read(); });
drawLook(); renderAll(); detect();
// On claude.ai a page can't reach Margin's server, so there are no Margin accounts there.
if (!onClaude) {
  const live = () => ['live', 'starting', 'stopping'].includes(phase);
  you.load().catch(() => {}).then(() => { known = true; renderNotes(); cloud = member({ $, el, store, toast, shelf, ai: you, courses: { get: () => courses, set: (list) => { courses = list; store.set('courses', list); } }, listening: live, open: (id) => id === parked?.id || (busy() && id === lecture.id), news: fromAccount, moved: (from, to) => { if (here === from) here = to; for (const l of [lecture, parked]) if (l?.course === from) l.course = to; } }); you.cloud = cloud; render(); });
}
