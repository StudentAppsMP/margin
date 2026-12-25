// What the AI is asked to do for a lecture, whichever service answers: a connected account (providers.js), or the viewer's own Claude on claude.ai.
import { INSTRUCTIONS, SHAPE, buildInput, checkInsight, cleanRequest, readDraft, readJson } from './insights.js';
import { CHAT, buildChat, cleanChat } from './chat.js';
import { ANSWER, PROOF, buildProof, buildQuestion, cleanProof, cleanQuestion, readProof } from './quick.js';
import { guess } from './usage.js';

const fail = (code, message, extra) => Object.assign(new Error(message), { code, ...extra });
/** Shows the notes while they are being written, a few times a second. */
const drafts = (req, onDraft) => { let at = 0; return (text) => { const now = performance.now(); if (!onDraft || now - at < 180) return; at = now; const raw = readDraft(text); if (raw?.explanation) onDraft(checkInsight(raw, req)); }; };
const NOTES = `${INSTRUCTIONS}\n\nReply with only this JSON shape, its fields in this order:\n${SHAPE}`;
const one = (content) => [{ role: 'user', content }];

/** `ai`: { name, say({ task, tier, system, messages }, signal, onText) }. */
export function brainOf(ai) {
  // Always the service's cheapest model: Margin asks all through the lecture, on the person's own account.
  const say = (task, system, messages, signal, onText) => ai.say({ task, tier: 'quick', system, messages }, signal, onText);
  return {
    name: ai.name,
    notes: async (body, signal, onDraft) => {
      const req = cleanRequest(body), text = await say('notes', NOTES, one(buildInput(req)), signal, drafts(req, onDraft));
      let raw; try { raw = readJson(text); } catch { throw fail('unreadable', `${ai.name} didn’t answer. Trying again shortly; captions carry on.`); }
      return checkInsight(raw, req);
    },
    answer: (body, signal, onText) => say('answer', ANSWER, one(buildQuestion(cleanQuestion(body))), signal, onText),
    chat: (body, signal, onText) => say('chat', CHAT, buildChat(cleanChat(body)), signal, onText),
    proof: async (body, signal) => readProof(await say('proof', PROOF, one(buildProof(cleanProof(body))), signal)),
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
