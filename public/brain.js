// What the AI is asked to do for a lecture, whichever service answers: a connected account (providers.js), or the viewer's own Claude on claude.ai.
import { INSTRUCTIONS, SHAPE, buildInput, checkInsight, cleanRequest, readDraft, readJson } from './insights.js';
import { CHAT, buildChat, cleanChat } from './chat.js';
import { ANSWER, MOVED, PROOF, REPAIR, buildMoved, buildProof, buildQuestion, buildRepair, cleanMoved, cleanProof, cleanQuestion, cleanRepair, readMoved, readProof, readRepair } from './quick.js';
import { guess } from './usage.js';

const fail = (code, message, extra) => Object.assign(new Error(message), { code, ...extra });
/** Shows the notes while they are being written, a few times a second. */
const drafts = (req, onDraft) => { let at = 0; return (text) => { const now = performance.now(); if (!onDraft || now - at < 180) return; at = now; const raw = readDraft(text); if (raw?.explanation) onDraft(checkInsight(raw, req)); }; };
const NOTES = `${INSTRUCTIONS}\n\nReply with only this JSON shape, its fields in this order:\n${SHAPE}`;
const one = (content) => [{ role: 'user', content }];

/** `ai`: { name, say({ task, tier, system, messages }, signal, onText) }. */
export function brainOf(ai) {
  const say = (task, tier, system, messages, signal, onText) => ai.say({ task, tier, system, messages }, signal, onText);
  return {
    name: ai.name, pace: ai.pace,
    /** Few requests are left, so the ones that can be spared are left out. */
    get sparing() { return Boolean(ai.sparing); },
    notes: async (body, signal, onDraft) => {
      const req = cleanRequest(body), text = await say('notes', 'best', NOTES, one(buildInput(req)), signal, drafts(req, onDraft));
      let raw; try { raw = readJson(text); } catch { throw fail('unreadable', `${ai.name} didn’t answer. Trying again shortly; captions carry on.`); }
      return checkInsight(raw, req);
    },
    answer: (body, signal, onText) => say('answer', 'quick', ANSWER, one(buildQuestion(cleanQuestion(body))), signal, onText),
    moved: async (body, signal) => readMoved(await say('moved', 'quick', MOVED, one(buildMoved(cleanMoved(body))), signal)),
    chat: (body, signal, onText) => say('chat', 'good', CHAT, buildChat(cleanChat(body)), signal, onText),
    repair: async (body, signal) => readRepair(await say('repair', 'quick', REPAIR, one(buildRepair(cleanRepair(body))), signal)),
    // Judging whether a sentence makes sense takes more than the fastest model.
    proof: async (body, signal) => readProof(await say('proof', 'good', PROOF, one(buildProof(cleanProof(body))), signal)),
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
const TIERS = { quick: { modelTier: 'quick' }, good: { modelTier: 'default' }, best: { modelTier: 'complex', effort: 'medium' } };
/** On claude.ai every visitor's own Claude answers. It doesn't say how many tokens that took, so they are estimated from the text. */
export const viewersClaude = (sample, used) => ({
  id: 'claude', name: 'Claude',
  async say({ task, tier, system, messages }, signal, onText) {
    const [first, ...rest] = messages, all = [{ ...first, content: `${system}\n\n${first.content}` }, ...rest], prompt = all.length > 1 ? all : all[0].content; let text = '';
    try { text = (await sample(prompt, { ...TIERS[tier], cache: false, signal, ...(onText ? { onText: (x) => onText(x.text) } : {}) })).text; return text; }
    catch (e) { throw explain(e); }
    finally { if (text) used?.({ provider: 'claude', plan: true, about: true, task, in: guess(all.map((m) => m.content).join('')), cached: 0, out: guess(text), usd: 0 }); }
  },
});
