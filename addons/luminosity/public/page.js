// Trance at Heart: what the channel streamed and Twitch still has. One click gets it, named after its day.
import { $, api, esc, setRows, toast } from '/js/ui.js';
import { formatBytes, formatTime } from '/js/time.js';

export function start(kit) {
  kit.addTab({
    view: 'lumi-past',
    icon: (bead) => `<path d="M16 2.800v2.700M7.2 6.300l1.9 1.900M24.8 6.300l-1.9 1.900M3.3 14.800H6M26 14.800h2.7"/>${bead(16, 14.4, 11.4)}<path d="M2.8 23c2.2-2.2 4.4-2.2 6.6 0s4.4 2.2 6.6 0 4.4-2.2 6.6 0 4.4 2.2 6.6 0M7 28.600c1.8-1.5 3.6-1.5 5.4 0s3.6 1.5 5.4 0 3.6-1.5 5.4 0"/>`,
    label: 'Trance at Heart',
    full: true,
    html: `<div class="lumi"><div class="head"><h2>Trance at Heart</h2><span class="gap"></span><button type="button" class="quiet" id="lumi-look">Look Again</button></div>
      <p class="hint" id="lumi-says"></p><ul id="lumi-list" class="preset-list"></ul></div>`,
  });
  const S = kit.getState();
  let list = [];
  let looked = 0;

  const day = (ms) => new Date(ms).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Europe/Amsterdam' });
  let days = [];
  /** The day of the festival a broadcast belongs to, and the sets that are in it. A bit of a set doesn't count. */
  const inside = (b) => {
    if (!b.at || !b.seconds) return null;
    const end = b.at + b.seconds * 1000;
    for (const day of days) {
      const sets = day.stages.flatMap((s) => s.sets).filter((s) => Math.min(end, s.end) - Math.max(b.at, s.start) >= 600000);
      if (sets.length) return { day, sets };
    }
    return null;
  };
  // Named like the Timetable does it, so Paste Set Times knows the day. Two of one day get their time as well, or one would replace the other.
  const nameOf = (b) => {
    const hit = inside(b);
    const base = hit ? `Luminosity ${hit.day.date.slice(0, 4)} ${hit.day.label}` : `Luminosity ${b.at ? new Date(b.at).toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' }) : b.title}`;
    const more = list.some((x) => x !== b && x.at && b.at && (inside(x)?.day.date ?? day(x.at)) === (hit?.day.date ?? day(b.at)));
    const time = more ? ` ${new Date(b.at).toLocaleTimeString('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' }).replace(':', '.')}` : '';
    return `${base.slice(0, 100)}${time}`;
  };

  function render() {
    setRows($('#lumi-list'), list.map((b, i) => `<li><b>${esc(b.at ? day(b.at) : 'Broadcast')}</b><span class="hint" title="${esc(inside(b)?.sets.map((s) => s.name).join(', ') || b.title)}">${esc(inside(b)?.sets.map((s) => s.name).join(', ') || b.title)}</span><span class="hint lumi-long">${b.seconds ? esc(formatTime(b.seconds)) : ''}</span><button type="button" class="small accent" data-lumi="${i}">Download</button></li>`));
  }
  async function look() {
    $('#lumi-look').disabled = true;
    $('#lumi-says').textContent = 'Asking Twitch…';
    try {
      ({ days } = await kit.festival.read());
      ({ broadcasts: list } = await api('GET', '/api/addons/luminosity/broadcasts'));
      looked = Date.now();
      $('#lumi-says').textContent = list.length ? 'Twitch deletes these after a while, so get what you want soon.' : 'Twitch has none now. It deletes broadcasts after a while: record the next ones live, or look here in the days after.';
    } catch (err) { $('#lumi-says').textContent = err.message; }
    $('#lumi-look').disabled = false;
    render();
  }
  $('#lumi-look').addEventListener('click', look);
  $('#lumi-list').addEventListener('click', async (e) => {
    const b = list[e.target.closest('[data-lumi]')?.dataset.lumi];
    if (!b) return;
    e.target.disabled = true;
    try {
      await api('POST', '/api/capture/start', { event: nameOf(b), channelUrl: b.url, tool: 'yt-dlp', quality: S.config.videoQuality });
      toast(`Downloading ${nameOf(b)}. The Jobs bar shows how far it is.${S.space.recordings ? ` ${formatBytes(S.space.recordings)} are free.` : ''}`, 'ok', 8000);
    } catch (err) { toast(err.message, 'error', 9000); }
    e.target.disabled = false;
  });

  return { show() { if (Date.now() - looked > 5 * 60000) look(); } };
}
