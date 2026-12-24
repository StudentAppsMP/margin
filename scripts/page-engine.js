// Builds public/engine: the speech recogniser that runs inside the page itself (English, about 86 MB).
// Runtime: sherpa-onnx (Apache-2.0), k2-fsa. Model: Kroko ASR community model (CC-BY-SA), Banafo.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILES, MODEL } from './model.js';

const RUNTIME = 'sherpa-onnx@2.0.4', PART = 24 * 1024 * 1024;

const out = fileURLToPath(new URL('../public/engine/', import.meta.url)), tmp = await mkdtemp(join(tmpdir(), 'margin-'));
await mkdir(out, { recursive: true });
console.log('Getting the runtime…');
execFileSync('npm', ['pack', RUNTIME, '--silent', '--pack-destination', tmp], { stdio: 'inherit', shell: process.platform === 'win32' });
execFileSync('tar', ['xzf', 'sherpa-onnx-2.0.4.tgz'], { cwd: tmp });
const from = (n) => join(tmp, 'package', n);
// This build reads its files through Node. In a browser it stops with an error, so use its in-memory files there.
const js = await readFile(from('sherpa-onnx-wasm-nodejs.js'), 'utf8');
const a = 'if(!ENVIRONMENT_IS_NODE){throw new Error("NODERAWFS is currently only supported on Node.js environment.")}', b = 'for(var _key in NODERAWFS){';
const c = 'var nodePath=require("path");', d = 'wasmBinaryFile??=findWasmBinary();var result=instantiateSync(wasmBinaryFile,info);';
/** The few path functions it needs, for the plain absolute paths used here. */
const path = `(()=>{const tidy=(p)=>{const o=[];for(const x of p.split('/')){if(x==='..')o.pop();else if(x&&x!=='.')o.push(x)}return'/'+o.join('/')};const o={isAbsolute:(p)=>p[0]==='/',normalize:tidy,dirname:(p)=>tidy(p+'/..'),basename:(p)=>p.split('/').pop(),join:(...a)=>tidy(a.join('/')),resolve:(...a)=>tidy(a.reduce((x,y)=>y[0]==='/'?y:x+'/'+y,'/')),relative:(x,y)=>y};return{...o,posix:o}})()`;
if (!js.includes(a) || !js.includes(b) || !js.includes(c) || !js.includes(d)) throw new Error('This version of sherpa-onnx is not the one this script knows');
await writeFile(join(out, 'runtime.js'), js.replace(a, '').replace(d, () => `if(Module.wasmModule)return receiveInstance(new WebAssembly.Instance(Module.wasmModule,info));${d}`).replace(c, () => `var nodePath=ENVIRONMENT_IS_NODE?require("path"):${path};`).replace(b, () => `if(ENVIRONMENT_IS_NODE)${b}`));
await writeFile(join(out, 'asr.js'), await readFile(from('sherpa-onnx-asr.js')));

const wasm = await readFile(from('sherpa-onnx-wasm-nodejs.wasm')), parts = [{ name: 'runtime', file: 'runtime.wasm', skip: 0, size: wasm.length }];
await writeFile(join(out, 'runtime.wasm'), wasm);
// The model travels as the custom section of a WebAssembly file, which is where that format keeps extra data.
// Hosts that serve only known kinds of file accept it. It is cut into pieces, because some limit the size of one file.
const leb = (n) => { const b = []; do { b.push((n & 127) | (n > 127 ? 128 : 0)); n >>>= 7; } while (n); return Buffer.from(b); };
const put = async (name, data) => {
  for (let i = 0; i * PART < data.length; i++) {
    const piece = data.subarray(i * PART, (i + 1) * PART), file = `${name}.${i}.wasm`, title = Buffer.concat([leb(5), Buffer.from('model')]);
    const head = Buffer.concat([Buffer.from([0, 97, 115, 109, 1, 0, 0, 0, 0]), leb(title.length + piece.length), title]);
    if (!WebAssembly.validate(Buffer.concat([head, piece]))) throw new Error(`${file} is not valid`);
    await writeFile(join(out, file), Buffer.concat([head, piece])); parts.push({ name, file, skip: head.length, size: piece.length });
  }
};
for (const [name, sha] of Object.entries(FILES)) {
  console.log(`Getting ${name}…`);
  const r = await fetch(MODEL + name); if (!r.ok) throw new Error(`Download failed (${r.status}). Try again in a minute.`);
  const data = Buffer.from(await r.arrayBuffer());
  if (createHash('sha256').update(data).digest('hex') !== sha) throw new Error(`${name} arrived damaged. Run this again.`);
  await put(name.split('.')[0], data);
}
await writeFile(join(out, 'parts.json'), JSON.stringify(parts));
await rm(tmp, { recursive: true, force: true });
console.log('Done. English captions now run inside the page.');
