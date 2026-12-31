// Downloading finished videos: which size, and several at once. They go one after the other, with a pause in between (server/index.js).
import { formatBytes, formatTime } from './time.js';
import { $, api, dialog, esc, toast } from './ui.js';

/** Which of its sizes? Gives the one that was chosen, or null. `sizes`: [{ size, fps, bytes }], the largest first. */
export async function askSize({ title, sizes, heading = 'Download This Video?', more = '', ok: word = 'Download', note = '' }, quality) {
  const first = sizes.find((x) => quality === 'best' || x.size <= Number(quality)) || sizes.at(-1);
  const row = (x) => `<label><input type="radio" name="size" value="${x.size}"${x === first ? ' checked' : ''}><b>${x.size}p${x.fps > 30 ? x.fps : ''}</b><span>${[{ 4320: '8K', 2160: '4K' }[x.size], x === sizes[0] && 'Best'].filter(Boolean).join(' · ')}</span><span>${x.bytes ? `about ${formatBytes(x.bytes)}` : ''}</span></label>`;
  let size = first?.size;
  const ok = await dialog({
    title: heading,
    html: `<p>${esc(title)}</p>${sizes.length ? `<div class="sizes" role="radiogroup" aria-label="Quality">${sizes.map(row).join('')}</div>` : ''}${more}`,
    ok: word,
    slim: true,
    note,
    onShow: () => $('.sizes')?.addEventListener('change', (e) => { size = Number(e.target.value); }),
  });
  return ok ? sizes.find((x) => x.size === size) : null;
}

/**
 * Asks for one size for all of them, and puts them in Jobs. videos: [{ url, name, title, seconds }]. Gives { queued, skipped }, or null
 * if somebody changed their mind.
 */
export async function downloadVideos(videos, { quality, free = 0, fixFor = () => null }) {
  try {
    const { sizes } = await api('POST', '/api/downloads/sizes', { videos });
    const seconds = videos.reduce((n, v) => n + (v.seconds || 0), 0);
    const names = videos.map((v) => v.title || v.name);
    const title = `${names.slice(0, 4).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''}${seconds ? ` · ${formatTime(seconds)}` : ''}`;
    let pick = { size: 0, fps: 0, bytes: 0 };
    if (sizes.length) {
      pick = await askSize({
        title, sizes, note: free ? `${formatBytes(free)} free` : '',
        heading: videos.length > 1 ? `Download These ${videos.length} Videos?` : undefined,
        more: videos.length > 1 ? '<p class="hint">One after the other, with 10 seconds in between.</p>' : '',
        ok: videos.length > 1 ? `Download ${videos.length}` : undefined,
      }, quality);
      if (!pick) return null;
    }
    const answer = await api('POST', '/api/downloads', { videos, size: pick.size || undefined, fps: pick.fps, rate: seconds ? pick.bytes / seconds : 0 });
    if (answer.skipped.length) toast(`${answer.skipped.join(', ')}: ${answer.skipped.length > 1 ? 'they are' : 'it is'} there already.`, 'info', 8000);
    return answer;
  } catch (err) { toast(err.message, 'error', err.fix ? 15000 : 8000, { action: fixFor(err.fix) }); return null; }
}
