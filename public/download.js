// Margin's app for this computer: found on the project's Releases page, so a new version needs no change to the website.
const REPO = 'eednnwjennkdjwr/margin', PAGE = `https://github.com/${REPO}/releases/latest`;
/** Which system this is: 'win', 'mac', or null for phones and everything else. */
export const systemOf = (n) => (/iPhone|iPad|Android|Mobile/.test(n.userAgent) || (/Mac/.test(n.userAgent) && n.maxTouchPoints > 1) ? null : /Windows/.test(n.userAgent) ? 'win' : /Mac/.test(n.userAgent) ? 'mac' : null);
/** The file for a system among a release's files. Macs since 2020 have Apple's own chip, so that is the guess when the browser doesn't say. */
export function fileFor(files, system, chip = 'arm') {
  const of = (end) => files.filter((f) => f.name.endsWith(end) && f.browser_download_url?.startsWith(`https://github.com/${REPO}/`)), mac = of('.dmg');
  return (system === 'win' ? of('.exe')[0] : system === 'mac' ? mac.find((f) => (chip === 'x86' ? /x64/ : /arm64/).test(f.name)) : null)?.browser_download_url ?? null;
}
/** What to offer: { system, url, page }. `url` is null while there is no file for this system. */
export async function findApp(nav = navigator, get = fetch) {
  const system = systemOf(nav), none = { system, url: null, page: PAGE }; if (!system) return none;
  try {
    const [r, chip] = await Promise.all([get(`https://api.github.com/repos/${REPO}/releases/latest`), nav.userAgentData?.getHighEntropyValues?.(['architecture']).then((v) => v.architecture).catch(() => 'arm')]);
    if (r.status === 404) return none; if (!r.ok) return { ...none, url: PAGE };   // GitHub is busy: its page still has the files
    return { ...none, url: fileFor((await r.json()).assets ?? [], system, chip || 'arm') };
  } catch { return none; }
}
