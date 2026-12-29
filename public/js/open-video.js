// Open Video, a window from the Source screen: cut a video that's already on this computer.
import { $, api, esc, once, toast } from './ui.js';
import { fileSafe, fillTemplate, formatBytes, formatTime } from './time.js';

/** Whether this browser or app plays H.265: that depends on the computer. */
const hevc = () => document.createElement('video').canPlayType('video/mp4; codecs="hvc1.1.6.L153.B0"') !== '';

/** `S` is the page's state; `open(file)` shows a recording in Cut Sets. */
export function openVideoWindow({ S, open }) {
  const box = $('#video-dlg');
  const form = $('#video-form');
  let found = null; // what the server says about the chosen file
  let looking = 0;
  let seen = ''; // the path that was looked at last
  let waiting = null; // { job, file } until it's ready to cut

  const target = () => { const base = fileSafe(fillTemplate(S.config.captureName, { event: form.event.value.trim(), artist: '' })); return base && `${base}.mp4`; };

  function render() {
    if (!S.config) return;
    const v = found?.info.video;
    $('#video-found').hidden = !found;
    if (found) {
      $('#video-info').textContent = `${formatTime(found.info.duration)} · ${v.width}×${v.height} ${v.codec} · ${found.info.audio?.codec ?? 'no sound'} · ${formatBytes(found.size)}`;
      $('#video-event').hidden = Boolean(found.recording);
      $('#video-how').textContent = found.recording ? "It's in your Recordings Folder already, so it opens right away."
        : `${{ link: 'Opens right away, and takes no extra room.', copy: 'Copied to your Recordings Folder first, in the same quality.', make: "This kind of video can't be played here as it is, so a copy that can is made first. That takes a while for a long one." }[found.how]} Your own file stays where it is, as it is.`;
      $('#video-name').innerHTML = found.recording ? `<code>${esc(found.recording)}</code>` : target() ? `In the Recordings Folder it's called <code>${esc(target())}</code>` : 'Type an event name.';
    }
    $('#video-open').disabled = !found || Boolean(waiting) || !(found.recording || target());
    $('#video-busy').hidden = !waiting?.job;
    $('#video-open').textContent = waiting ? 'Getting It Ready…' : 'Open in Cut Sets';
  }

  async function look() {
    const mine = ++looking;
    const path = form.path.value.trim();
    found = null;
    $('#video-problem').textContent = '';
    render();
    if (!path) return;
    try {
      const got = await api('POST', '/api/video/look', { path, hevc: hevc() });
      if (mine !== looking) return;
      found = got;
      form.event.value = got.name.replace(/\.[^.]+$/, '');
    } catch (err) {
      if (mine === looking) $('#video-problem').textContent = err.message;
    }
    render();
  }

  const choose = once(async () => {
    try {
      toast('Choose a video in the window that just opened.', 'info', 4000);
      const { path } = await api('POST', '/api/pick-video', { start: form.path.value.trim() });
      if (path) { form.path.value = seen = path; look(); }
    } catch (err) { toast(err.message, 'error'); }
  });
  $('#video-browse').addEventListener('click', () => choose());
  // Pasting a path is enough, and so is Enter.
  const changed = () => { if (form.path.value !== seen) { seen = form.path.value; look(); } };
  form.path.addEventListener('change', changed);
  form.path.addEventListener('paste', () => setTimeout(changed));
  form.path.addEventListener('keydown', (e) => { if (e.key === 'Enter' && form.path.value !== seen) { e.preventDefault(); changed(); } });
  form.event.addEventListener('input', render);

  /** `choose`: also open the computer's own window to pick one. */
  function show({ choose: pick = false } = {}) {
    if (!box.open) box.showModal();
    if (pick) choose(); else form.path.focus();
  }
  function hide() { if (box.open) box.close(); }
  $('#video-close').addEventListener('click', hide);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if ($('#video-open').disabled) return;
    const event = form.event.value.trim();
    waiting = { job: null };
    $('#video-problem').textContent = '';
    render();
    try {
      const { file, job } = await api('POST', '/api/video/open', { path: form.path.value.trim(), event, hevc: hevc() });
      if (job) {
        waiting = { job, file };
        const now = S.jobs.get(job); // a short one may be done before we know its number
        if (now) onJob(now);
      } else { waiting = null; hide(); await open(file); }
    } catch (err) {
      waiting = null;
      $('#video-problem').textContent = err.message;
    }
    render();
  });

  /** Cut Sets opens by itself when it's ready, unless you went on to something else. */
  async function onJob(job) {
    if (waiting?.job !== job.id) return;
    $('#video-step').textContent = job.status === 'queued' ? 'Next…' : job.progress >= 0.995 ? 'Finishing…' : `${Math.round(job.progress * 100)}%`;
    $('.bar i', box).style.width = `${(job.progress * 100).toFixed(1)}%`;
    if (!['done', 'failed', 'canceled'].includes(job.status)) return;
    const { file } = waiting;
    waiting = null;
    render();
    if (job.status === 'failed') $('#video-problem').textContent = (job.error || '').split(' | ')[0];
    if (job.status !== 'done' || !box.open) return;
    hide();
    await open(file);
  }

  /** A video from somewhere else, like one that was dropped on the window. One of your recordings opens right away. */
  async function take(path) {
    form.path.value = seen = path;
    await look();
    if (found?.recording && !waiting) form.requestSubmit();
  }

  return { render, onJob, take, show, hide };
}
