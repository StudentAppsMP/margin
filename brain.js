// What the AI is asked to do for a lecture, whichever service answers: a connected account (providers.js), or the viewer's own Claude on claude.ai.
import { INSTRUCTIONS, SHAPE, buildInput, checkInsight, cleanRequest, readDraft, readJson, readNotes, spoken } from './insights.js';
import { REPAIR, buildRepair, cleanFigure } from './figure.js';
import { CHAT, buildChat, cleanChat } from './chat.js';
import { ANSWER, PROOF, buildProof, buildQuestion, cleanProof, cleanQuestion, readProof } from './quick.js';
import { MEETING_CHAT, MEETING_PROOF, MINUTES, MINUTES_SHAPE, buildMinutes, checkMinutes, cleanMeeting } from './meeting.js';
import { guess } from './usage.js';

const fail = (code, message, extra) => Object.assign(new Error(message), { code, ...extra });
/** Shows the notes while they are being written, a few times a second. */
const drafts = (req, onDraft, check) => { let at = 0; return (text) => { const now = performance.now(); if (!onDraft || now - at < 180) return; at = now; const raw = readDraft(text); if (!raw?.explanation) return; if (!raw.points) delete raw.figure;   // half a drawing is no drawing
  onDraft(check(raw, req)); }; };
const NOTES = `${INSTRUCTIONS}\n\nReply with only this JSON shape, its fields in this order:\n${SHAPE}`;
const MEETING = `${MINUTES}\n\nReply with only this JSON shape, its fields in this order:\n${MINUTES_SHAPE}`;
const one = (content) => [{ role: 'user', content }];

/** `ai`: { name, say({ task, tier, system, messages }, signal, onText) }. */
export function brainOf(ai) {
  // Always the service's cheapest model: Margin asks all through the lecture, on the person's own account.
  const say = (task, system, messages, signal, onText) => ai.say({ task, tier: 'quick', system, messages }, signal, onText);
  /** A drawing that can't be made as described goes back once, with what is wrong. The notes wait for it, so that they change only once, but not for long. */
  async function mend(raw, req, signal) {
    const why = [], said = spoken(req); if (!raw?.figure || typeof raw.figure !== 'object') return; cleanFigure(raw.figure, said, (t) => why.push(t)); if (!why.length) return;
    const late = new AbortController(), stop = () => late.abort(); signal?.addEventListener('abort', stop); const timer = setTimeout(stop, 15000);
    try {
      const again = [], f = readJson(await ai.say({ task: 'notes', tier: 'quick', most: 1200, system: REPAIR, messages: one(buildRepair(raw.figure, why, said.slice(-1500))) }, late.signal)), seg = raw.figure.seg;
      if (cleanFigure(f, said, (t) => again.push(t)) && !again.length) raw.figure = { ...f, seg };
    } catch { /* the notes are fine without it */ } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
  }
  return {
    name: ai.name,
    notes: async (body, signal, onDraft) => {
      const m = body?.kind === 'meeting', req = (m ? cleanMeeting : cleanRequest)(body), check = m ? checkMinutes : checkInsight;
      const text = await say('notes', m ? MEETING : NOTES, one((m ? buildMinutes : buildInput)(req)), signal, drafts(req, onDraft, check));
      let raw; try { raw = (m ? readJson : readNotes)(text); } catch { throw fail('unreadable', `${ai.name} didn’t answer. Trying again shortly; captions carry on.`); }
      if (!m) await mend(raw, req, signal); return check(raw, req);
    },
    answer: (body, signal, onText) => say('answer', ANSWER, one(buildQuestion(cleanQuestion(body))), signal, onText),
    chat: (body, signal, onText) => say('chat', body?.kind === 'meeting' ? MEETING_CHAT : CHAT, buildChat(cleanChat(body)), signal, onText),
    proof: async (body, signal) => readProof(await say('proof', body?.kind === 'meeting' ? MEETING_PROOF : PROOF, one(buildProof(cleanProof(body))), signal)),
  };
}

const OFF = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'];
const explain = (e) => {
  if (OFF.includes(e.code)) return fail(e.code, 'This page isn’t allowed to use Claude, so explanations are off. Captions carry on.', { permanent: true });
  if (e.code === 'session_expired') return fail(e.code, 'Sign in to Claude again, then press Update now.', { permanent: true });
  if (e.reason === 'usage_limit') return fail(e.code, 'You’ve reached your Claude usage limit, so explanations are paused. Captions carry on.', { permanent: true });
  if (e.code === 'rate_limited') return fail(e.code, 'Claude is busy. Trying again in two minutes; captions carry on.', { wait: 120000 });
  return fail(e.code ?? 'upstream_error', 'Claude didn’t answer. Trying again shortly; captions carry on.');
};
/** On claude.ai every visitor's own Claude answers. It doesn't say how many tokens that took, so they are estimated from the text. */
export const viewersClaude = (sample, used) => ({
  id: 'claude', name: 'Claude',
  async say({ task, system, messages }, signal, onText) {
    const [first, ...rest] = messages, all = [{ ...first, content: `${system}\n\n${first.content}` }, ...rest], prompt = all.length > 1 ? all : all[0].content; let text = '';
    try { text = (await sample(prompt, { modelTier: 'quick', cache: false, signal, ...(onText ? { onText: (x) => onText(x.text) } : {}) })).text; return text; }
    catch (e) { throw explain(e); }
    finally { if (text) used?.({ provider: 'claude', plan: true, about: true, task, in: guess(all.map((m) => m.content).join('')), cached: 0, out: guess(text), usd: 0 }); }
  },
});
