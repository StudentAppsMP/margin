// Builds the Android app with Google's own tools alone: npm run page-engine, then npm run android. Needs ANDROID_HOME and Java 17 or newer.
// MARGIN_KEYSTORE and MARGIN_KEYSTORE_PASSWORD: the key it is signed with. Every version needs the same one, or phones refuse the update. Without them it gets a key for trying it out.
// MARGIN_UNSIGNED: leaves it unsigned, for a signature elsewhere. --test: can be looked into from a computer. MARGIN_BUILD: a number that has to grow with every version.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { headers } from './headers.js';

const root = fileURLToPath(new URL('..', import.meta.url)), at = (...p) => join(root, ...p), sdk = process.env.ANDROID_HOME, test = process.argv.includes('--test'), { version } = JSON.parse(readFileSync(at('package.json')));
if (!sdk) throw new Error('Set ANDROID_HOME to the folder of the Android SDK'); if (!existsSync(at('public/engine/parts.json'))) throw new Error('Run `npm run page-engine` first.');
const newest = (dir, ok) => readdirSync(join(sdk, dir)).filter((n) => ok.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);
const tools = join(sdk, 'build-tools', newest('build-tools', /^[\d.]+$/)), jar = join(sdk, 'platforms', newest('platforms', /^android-\d+$/), 'android.jar'), run = (cmd, ...a) => execFileSync(cmd, a.flat(), { stdio: 'inherit' }), tool = (name, ...a) => run(join(tools, name), ...a);
const files = (dir, end) => readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(end)).map((f) => join(dir, f));

const work = at('dist/android'), assets = join(work, 'assets'); rmSync(work, { recursive: true, force: true });
for (const d of ['assets', 'res/drawable-nodpi', 'gen', 'classes', 'dex']) mkdirSync(join(work, d), { recursive: true });
cpSync(at('public'), join(assets, 'public'), { recursive: true }); cpSync(at('android/core'), join(assets, 'core'), { recursive: true }); mkdirSync(join(assets, 'app')); for (const f of ['accounts.js', 'chatgpt.js', 'member.js']) copyFileSync(at('app', f), join(assets, 'app', f));
copyFileSync(at('android/core/phone.js'), join(assets, 'public/phone.js')); const page = readFileSync(join(assets, 'public/index.html'), 'utf8'), first = '<script src="look.js"></script>'; if (!page.includes(first)) throw new Error('index.html has no place for phone.js'); writeFileSync(join(assets, 'public/index.html'), page.replace(first, `<script src="phone.js"></script>\n${first}`));
writeFileSync(join(assets, 'rules.json'), JSON.stringify(headers(null)));

cpSync(at('android/res'), join(work, 'res'), { recursive: true }); copyFileSync(at('public/icon-mask.png'), join(work, 'res/drawable-nodpi/front.png'));
tool('aapt2', 'compile', '--dir', join(work, 'res'), '-o', join(work, 'res.zip'));
tool('aapt2', 'link', '-o', join(work, 'bare.apk'), '-I', jar, '--manifest', at('android/AndroidManifest.xml'), '-A', assets, '--java', join(work, 'gen'), '--min-sdk-version', '29', '--target-sdk-version', '35', '--version-code', process.env.MARGIN_BUILD ?? '1', '--version-name', version, test ? ['--debug-mode'] : [], join(work, 'res.zip'));
run('javac', '-nowarn', '-source', '17', '-target', '17', '-encoding', 'UTF-8', '-classpath', jar, '-d', join(work, 'classes'), files(at('android/src'), '.java'), files(join(work, 'gen'), '.java'));
tool('d8', '--release', '--min-api', '29', '--lib', jar, '--output', join(work, 'dex'), files(join(work, 'classes'), '.class'));
run('zip', '-qj', join(work, 'bare.apk'), join(work, 'dex/classes.dex')); tool('zipalign', '-f', '4', join(work, 'bare.apk'), join(work, 'even.apk'));
if (process.env.MARGIN_UNSIGNED) { copyFileSync(join(work, 'even.apk'), at('dist/Margin-unsigned.apk')); process.exit(0); }
let key = process.env.MARGIN_KEYSTORE; process.env.MARGIN_KEYSTORE_PASSWORD ||= 'only-for-trying'; const out = at('dist', test ? 'Margin-test.apk' : 'Margin.apk');
if (!key) { key = join(work, 'try.p12'); run('keytool', '-genkeypair', '-keystore', key, '-storetype', 'PKCS12', '-storepass', process.env.MARGIN_KEYSTORE_PASSWORD, '-alias', 'margin', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000', '-dname', 'CN=Margin'); }
tool('apksigner', 'sign', '--ks', key, '--ks-pass', 'env:MARGIN_KEYSTORE_PASSWORD', '--out', out, join(work, 'even.apk')); tool('apksigner', 'verify', out); rmSync(`${out}.idsig`, { force: true });
console.log(`${out} is ready`);
