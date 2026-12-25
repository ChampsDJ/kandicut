// The watch list in the Source tab: channels that are recorded whenever they go live.
import { channelName, linkKey } from './time.js';
import { $, api, esc, setRows, toast } from './ui.js';

const toolFor = (url) => (/^https?:\/\/([\w-]+\.)*(youtube\.com|youtu\.be)\//i.test(url) ? 'yt-dlp' : 'streamlink');

function words({ status, note, checkedAt }) {
  const when = checkedAt ? `Checked ${new Date(checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '';
  return { off: 'Off', waiting: 'Waiting for the stream', scheduled: 'Scheduled', new: 'Checking…', offline: `Not live. ${when}`, recording: '● Recording', done: 'Live, but you stopped it. The next stream is recorded again', problem: note }[status] || '';
}

export function watchPanel({ S }) {
  const save = async (watch) => {
    try { S.config = await api('PUT', '/api/config', { watch }); } catch (err) { toast(err.message, 'error'); }
    render();
  };

  function render() {
    if (!S.config) return;
    const { on, list } = S.config.watch;
    $('#watch-on').checked = on;
    $('#watch-on').disabled = !list.length;
    setRows($('#watch-list'), list.map((c, i) => {
      let s = S.watching.find((w) => w.url === c.url) || { status: on ? 'new' : 'off' };
      // It leaves a channel alone that has a capture already, but that one may still be waiting.
      const own = s.status === 'recording' && S.captures.find((x) => ['waiting', 'scheduled'].includes(x.status) && linkKey(x.url) === linkKey(c.url));
      if (own) s = { ...s, status: own.status };
      return `<li class="${on ? s.status : 'off'}"><span class="dot" aria-hidden="true"></span><span class="who"><b>${esc(c.name || channelName(c.url))}</b><span class="hint">${esc(on ? words(s) : 'Off')}</span></span>
        <button type="button" class="small" data-unwatch="${i}" title="Take ${esc(c.name || c.url)} off the list" aria-label="Remove">✕</button></li>`;
    }));
  }

  $('#watch-on').addEventListener('change', (e) => save({ ...S.config.watch, on: e.target.checked }));
  $('#watch-list').addEventListener('click', (e) => {
    const i = e.target.closest('[data-unwatch]')?.dataset.unwatch;
    if (i !== undefined) save({ ...S.config.watch, list: S.config.watch.list.filter((_, n) => n !== Number(i)) });
  });
  $('#watch-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const box = $('#watch-url');
    let url = box.value.trim();
    if (/^[\w-]+(\.[\w-]+)+\//.test(url)) url = `https://${url}`;
    if (!/^https?:\/\/[^\s/]+\/\S+/i.test(url)) return toast('Paste the link of a channel, like https://www.twitch.tv/name', 'error');
    if (/youtu\.be\/|youtube\.com\/(watch|shorts|live\/)/i.test(url)) return toast('That\'s the link of one video. Paste the link of the channel, like https://www.youtube.com/@name', 'error', 7000);
    const { on, list } = S.config.watch;
    if (list.some((c) => linkKey(c.url) === linkKey(url))) return toast('That channel is on the list already.', 'info');
    if (list.length >= 20) return toast('The list is full: 20 channels at most.', 'error');
    box.value = '';
    // The first one turns it on: that's what it was added for.
    await save({ on: on || !list.length, list: [...list, { name: channelName(url), url, tool: toolFor(url) }] });
  });
  return { render };
}
