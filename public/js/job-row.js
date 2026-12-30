// What a job in the Jobs drawer says next to its name: what it makes, how much of it is there, how far it is, and what it waits for.
import { $ } from './ui.js';
import { formatBytes, formatTime } from './time.js';

export const ENDING = 0.995; // from here on ffmpeg is only closing the file, which can take a while for a big one
export const BAR = '<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div>';

/** "2.9 of 7.0 GB", or only the one that's known. */
export function sizeWords(bytes, total) {
  const short = (n) => formatBytes(n).replace(/[\d.]+/, (x) => (/\./.test(x) ? (Math.round(x * 10) / 10).toFixed(1) : x)); // 6.96 GB is 7.0
  if (!(total > 0) || bytes > total) return bytes > 0 ? short(bytes) : '';
  if (!(bytes > 0)) return short(total);
  const [all, unit] = short(total).split(' ');
  const [now, own] = short(bytes).split(' ');
  return own === unit ? `${now} of ${all} ${unit}` : `${now} ${own} of ${all} ${unit}`;
}

function timeLeft(j) {
  if (j.status !== 'running' || !j.startedAt || j.progress < 0.01) return '';
  const elapsed = (Date.now() - j.startedAt) / 1000;
  return `~${formatTime(elapsed / j.progress - elapsed)} left`;
}

const going = (j) => ['queued', 'running'].includes(j.status);

/** What a waiting job waits for: "10 s after Mossy", "In 7 s", "After Mossy". */
export function waitWords(j, jobs, now = Date.now()) {
  if (j.startsAt) {
    const s = Math.max(1, Math.ceil((j.startsAt - now) / 1000));
    return `${j.note ? `${j.note}: ` : ''}${j.note ? 'again in' : 'In'} ${s < 120 ? `${s} s` : `${Math.round(s / 60)} min`}`;
  }
  const before = jobs.filter((x) => x.id < j.id && going(x) && (j.lane ? x.lane === j.lane : !x.beside)).sort((a, b) => b.id - a.id)[0];
  if (!before) return 'Waiting';
  const name = before.name || before.file || before.label || 'the one before';
  return j.gap ? `${Math.round(j.gap / 1000)} s after ${name}` : `After ${name}`;
}

/** Only the words and the bar change, so nothing under the mouse is replaced. */
export function fillJob(li, j, jobs) {
  const put = (sel, text) => { const el = $(sel, li); if (el && el.textContent !== text) { el.textContent = text; el.title = text; } };
  const ending = j.status === 'running' && j.progress >= ENDING;
  const took = j.status === 'done' && j.startedAt ? `took ${formatTime((j.endedAt - j.startedAt) / 1000)}` : '';
  put('.hint', [j.quality, j.status === 'done' ? sizeWords(j.bytes, 0) : going(j) ? sizeWords(j.bytes, j.total) : '', took, ending ? '' : timeLeft(j)].filter(Boolean).join(' · '));
  if (!going(j)) return;
  const percent = Math.round((j.progress || 0) * 100);
  put('.job-far', j.status === 'queued' ? waitWords(j, jobs) : ending ? 'Finishing…' : `${percent}%`);
  $('.bar', li).setAttribute('aria-valuenow', percent);
  $('.bar i', li).style.width = `${((j.progress || 0) * 100).toFixed(1)}%`;
}
