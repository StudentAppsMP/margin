// Grok on the person's own plan. xAI offers no login of its own for other apps, but its free program Grok Build has one, and
// xAI's docs name its headless mode for "integration into other apps": https://docs.grok.com/build/overview
// Margin runs that program unchanged and asks it questions. It signs in by itself, and Margin never sees or reads its login.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

const failed = (code) => Object.assign(new Error(code), { code });
/** It only ever writes text for Margin: it can't run commands, touch files or go online by itself. */
const TEXT_ONLY = ['--tools', 'todo_write', '--disallowed-tools', 'search_tool,use_tool', '--permission-mode', 'dontAsk', ...['Bash', 'Edit', 'Write', 'Read', 'Grep', 'WebFetch', 'MCPTool'].flatMap((t) => ['--deny', t]), '--no-plan', '--no-subagents', '--no-memory', '--disable-web-search', '--no-auto-update', '--verbatim', '--max-turns', '1'];
const reply = (status, code, message) => new Response(JSON.stringify({ error: { code, message } }), { status, headers: { 'Content-Type': 'application/json' } });
const meaning = (said) => (/not signed in|not authenticated|authentication failed|unauthori[sz]ed/i.test(said) ? [401, 'signed_out'] : /usage limit|rate limit|quota|out of credits|limit reached/i.test(said) ? [429, 'plan_limit'] : /forbidden|403|subscription/i.test(said) ? [403, 'plan_refused'] : [400, 'odd']);

export class Grok {
  /** `dir`: an empty folder it works in. `where`: the places it may be installed. */
  constructor({ dir, where, env = process.env }) {
    const exe = process.platform === 'win32' ? 'grok.exe' : 'grok', home = env.GROK_HOME ?? join(homedir(), '.grok');
    this.dir = dir; this.past = join(home, 'sessions', encodeURIComponent(dir), 'prompt_history.jsonl'); this.where = where ?? [join(home, 'bin', exe), ...['.local/bin', '.bun/bin'].map((d) => join(homedir(), d, exe)), ...(process.platform === 'win32' ? [] : ['/opt/homebrew/bin/grok', '/usr/local/bin/grok']), ...(env.PATH ?? '').split(delimiter).filter(Boolean).map((d) => join(d, exe))];
    const { XAI_API_KEY: _, ...rest } = env; this.env = { ...rest, GROK_DISABLE_AUTOUPDATER: '1' };   // the plan pays, not a key that happens to be set
  }
  start(args) { return spawn(this.path, args, { cwd: this.dir, env: this.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
  /** What a short command says. */
  run(args, limit = 20000) {
    return new Promise((ok) => { let said = ''; const p = this.start(args), late = setTimeout(() => p.kill(), limit), end = (code) => { clearTimeout(late); ok({ code, said }); }; this.child = p; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { said += d; }); p.on('error', () => end(1)); p.on('close', end); });
  }
  /** Other programs are called grok too, so this one has to say who it is. */
  async find() {
    if (this.path && existsSync(this.path)) return true; await mkdir(this.dir, { recursive: true });
    for (const path of new Set(this.where)) if (existsSync(path)) { this.path = path; if (/^grok \d+\.\d+\.\d+ \(/.test((await this.run(['--version'])).said)) return true; }
    this.path = null; return false;
  }
  async signIn() {
    this.stopped = false; if (!(await this.find())) throw failed('install');
    if (await this.ready()) return;
    const r = await this.run(['login', '--oauth'], 300000); if (this.stopped) throw failed('cancelled'); if (r.code !== 0 || !(await this.ready())) throw failed(r.code === null ? 'timeout' : 'down');
  }
  async ready() { const r = await this.run(['models']); return r.code === 0 && !/not authenticated|not signed in/i.test(r.said); }
  cancel() { this.stopped = true; this.child?.kill(); }

  /** Takes a request as xAI's own service would, and answers in the same form. */
  async ask(body, signal) {
    if (!(await this.find())) return reply(401, 'signed_out');
    const { instructions = '', input = [], reasoning } = JSON.parse(body), id = randomUUID(), file = join(this.dir, `${id}.txt`), rules = join(this.dir, `${id}.rules.txt`);
    const text = input.length === 1 ? input[0].content : `${input.map((m) => `${m.role === 'user' ? 'Student' : 'You'}: ${m.content}`).join('\n\n')}\n\nAnswer the student's last message.`;
    await Promise.all([writeFile(file, text, { mode: 0o600 }), writeFile(rules, instructions, { mode: 0o600 })]);
    const p = this.start(['--prompt-file', file, '--system-prompt-file', rules, '--output-format', 'streaming-json', '--session-id', id, ...TEXT_ONLY, ...(reasoning ? ['--effort', reasoning.effort === 'none' ? 'low' : reasoning.effort] : [])]);
    const stop = () => p.kill(); signal?.addEventListener('abort', stop); if (signal?.aborted) stop();
    // Nothing of the lecture stays behind in Grok's own history. Both only concern the folder Margin asks from.
    p.on('close', () => { signal?.removeEventListener('abort', stop); for (const f of [file, rules, this.past]) rm(f, { force: true }).catch(() => {}); this.start(['sessions', 'delete', id]).on('error', () => {}); });
    const out = new TextEncoder(); let rest = '', wrong = '', begun = false, over = false, to;
    const stream = new ReadableStream({ start(c) { to = c; }, cancel: stop }), send = (e) => { if (!over) to.enqueue(out.encode(`data: ${JSON.stringify(e)}\n\n`)); }, close = () => { if (!over) { over = true; to.close(); } };
    return new Promise((done) => {
      const answer = () => { if (!begun) { begun = true; done(new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })); } };
      const refuse = (said) => { const [status, code] = meaning(said); if (!begun) { begun = over = true; return done(reply(status, code, said.slice(0, 300))); } send({ type: 'error', code, message: said }); close(); };
      const read = (line) => {
        let e; try { e = JSON.parse(line); } catch { return; }
        if (e.type === 'text') { answer(); send({ type: 'response.output_text.delta', delta: e.data }); }
        if (e.type === 'error') refuse(e.message ?? '');
        if (e.type === 'end') {
          const u = e.usage, usage = u && { input_tokens: u.input_tokens + (u.cache_read_input_tokens ?? 0), input_tokens_details: { cached_tokens: u.cache_read_input_tokens ?? 0 }, output_tokens: u.output_tokens }; answer();
          send(e.stopReason === 'end_turn' ? { type: 'response.completed', response: { usage } } : { type: 'response.incomplete', response: { usage, incomplete_details: { reason: e.stopReason === 'refusal' ? 'content_filter' : 'max_output_tokens' } } }); close();
        }
      };
      p.stdout.setEncoding('utf8').on('data', (d) => { const lines = (rest + d).split('\n'); rest = lines.pop(); lines.forEach(read); });
      p.stderr.setEncoding('utf8').on('data', (d) => { wrong = (wrong + d).slice(-2000); });
      p.on('error', () => refuse('not signed in')); p.on('close', () => { if (rest) read(rest); if (!over) refuse(wrong || 'Grok stopped'); });
    });
  }
}
