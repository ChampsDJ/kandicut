// Set times: finding pasted ones in a recording, and starting and stopping a capture at them.
import { findSets, localIn, momentIn, parseLineup } from './lineup.js';
import { formatTime } from './time.js';
import { $, dialog, esc } from './ui.js';

const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
const ZONES = Intl.supportedValuesOf?.('timeZone') || [];
const zoneSelect = (zone) => `<select id="st-zone"><option value="">This Computer${HERE ? ` (${esc(HERE.replaceAll('_', ' '))})` : ''}</option>
  ${[...new Set(['UTC', ...ZONES])].map((z) => `<option value="${esc(z)}" ${z === zone ? 'selected' : ''}>${esc(z.replaceAll('_', ' '))}</option>`).join('')}</select>`;

/** "Fri 8:00 PM", in this computer's own way of writing it. */
export const shortWhen = (ms) => new Date(ms).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const longWhen = (ms) => new Date(ms).toLocaleString([], { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * Paste a lineup, see where its sets are in the recording, and take them. `start` is what the server knows of when it
 * began. Resolves with { sets, missed, zone }, or null.
 */
export async function askLineup({ start, duration, zone, showEnd, stageHint = '', replaces = 0 }) {
  const guess = start.startedAt ?? (start.endedAt ? start.endedAt - duration * 1000 : null);
  let [startedAt, groups, stage, found, touched] = [guess, [], 0, [], false];

  const work = () => {
    startedAt = momentIn($('#st-start').value, $('#st-zone').value);
    const known = guess !== null && Math.abs(startedAt - guess) < 1000; // the box has no milliseconds
    if (known) startedAt = guess;
    const set = groups[stage]?.sets;
    found = set && Number.isFinite(startedAt) ? findSets(set, { startedAt, duration, zone: $('#st-zone').value, drops: known ? start.drops : [], showEnd }) : [];
    const inside = found.filter((s) => s.inside).length;
    $('#st-found').innerHTML = found.length
      ? `<table class="files"><tbody>${found.map((s) => `<tr class="${s.inside ? '' : 'faint'}"><td>${esc(s.name) || '<span class="hint">(no name)</span>'}</td><td class="mono nowrap">${s.inside ? `${formatTime(s.start)} → ${formatTime(s.end)}` : 'Not in this recording'}</td></tr>`).join('')}</tbody></table>`
      : `<p class="hint">${!$('#st-text').value.trim() ? 'The sets show up here, with where they are in the recording.' : groups.length ? 'Fill in when the recording started.' : 'No times found yet. A line needs a time and a name, like “8:00 PM - 9:00 PM Neon Fox”.'}</p>`;
    $('#dlg-ok').disabled = !inside;
    $('#dlg-ok').textContent = !inside ? 'Make the Sets' : replaces ? `Replace With ${inside} Set${inside > 1 ? 's' : ''}` : `Make ${inside} Set${inside > 1 ? 's' : ''}`;
  };
  const read = () => {
    groups = parseLineup($('#st-text').value);
    const same = groups.findIndex((g) => g.stage && stageHint.toLowerCase().includes(g.stage.toLowerCase()));
    if (!touched || stage >= groups.length) stage = Math.max(0, same);
    $('#st-stage-field').hidden = groups.length < 2;
    $('#st-stage').innerHTML = groups.map((g, i) => `<option value="${i}" ${i === stage ? 'selected' : ''}>${esc(g.stage || `Part ${i + 1}`)} (${g.sets.length})</option>`).join('');
    work();
  };

  let was = zone;
  const ok = await dialog({
    title: 'Paste Set Times',
    html: `<div class="lineup">
      <label class="field"><span class="field-label">The Lineup</span>
        <textarea id="st-text" rows="9" spellcheck="false" placeholder="8:00 PM - 9:00 PM  Neon Fox&#10;9:00 PM - 10:15 PM  Big Dipper&#10;10:15 PM  Mossy"></textarea>
        <span class="field-hint">From a website, a post or a chat. One artist per line; an end time isn't needed. Several stages can go in at once.</span></label>
      <div class="fields">
        <label class="field span-2"><span class="field-label">The Recording Started</span><input id="st-start" type="datetime-local" step="1" value="${guess ? localIn(guess, zone, true) : ''}">
          <span class="field-hint ${start.startedAt ? '' : 'note'}">${start.startedAt ? 'The app kept this when it recorded.' : guess ? 'A guess from the date of the file. Please check it.' : 'The app doesn\'t know this one.'}</span></label>
        <label class="field span-2"><span class="field-label">The Times Are In</span>${zoneSelect(zone)}<span class="field-hint">The time zone of the show.</span></label>
        <label class="field span-4" id="st-stage-field" hidden><span class="field-label">Stage</span><select id="st-stage"></select></label>
      </div>
      <div id="st-found" class="st-found"></div>
      ${replaces ? `<div class="folder-note">This replaces the ${replaces > 1 ? `${replaces} sets` : 'set'} you have now.</div>` : ''}</div>`,
    ok: 'Make the Sets',
    onShow: () => {
      read();
      $('#st-text').focus();
      $('#dlg-body').oninput = (e) => {
        if (e.target.id === 'st-stage') { stage = Number(e.target.value); touched = true; }
        if (e.target.id === 'st-zone') { // the same moment, on the other clock
          const ms = momentIn($('#st-start').value, was);
          was = e.target.value;
          if (Number.isFinite(ms)) $('#st-start').value = localIn(ms, was, true);
        }
        if (e.target.id === 'st-text') read(); else work();
      };
    },
  });
  $('#dlg-body').oninput = null;
  $('#dlg-ok').disabled = false;
  return ok ? { sets: found.filter((s) => s.inside), missed: found.filter((s) => !s.inside).length, zone: was } : null;
}

/** When to start and stop a capture. Resolves with { startAt, stopAt, zone } (moments, or null for "right away" and "when it ends"), or null. */
export async function askSchedule({ startAt, stopAt, zone, inApp, problem = '' }) {
  let was = zone;
  const at = (id) => { const v = $(`#${id}`).value; return v ? momentIn(v, was) : null; };
  const say = () => {
    const [from, to] = [at('st-from'), at('st-to')];
    const line = (word, ms, none) => `${word} <b>${ms ? longWhen(ms) : none}</b>`;
    $('#st-says').innerHTML = `${line('Starts', from, 'right away')} and ${line('stops', to, 'when the stream ends')}${was && (from || to) ? ', on this computer’s clock' : ''}.`;
  };
  const ok = await dialog({
    title: 'Start and Stop at Set Times',
    html: `${problem ? `<p class="bad-text">${esc(problem)}</p>` : ''}<div class="fields">
      <label class="field span-2"><span class="field-label">Start</span><input id="st-from" type="datetime-local" value="${startAt ? localIn(startAt, zone) : ''}"><span class="field-hint">Empty: right away.</span></label>
      <label class="field span-2"><span class="field-label">Stop</span><input id="st-to" type="datetime-local" value="${stopAt ? localIn(stopAt, zone) : ''}"><span class="field-hint">Empty: when the stream ends.</span></label>
      <label class="field span-4"><span class="field-label">The Times Are In</span>${zoneSelect(zone)}</label></div>
      <p id="st-says"></p>
      <div class="actions"><button type="button" class="small" id="st-clear">Clear Both Times</button><span class="hint">${inApp ? 'Leave the app open until then. It keeps the computer from falling asleep.' : 'Leave the app running until then, and don’t let the computer fall asleep.'}</span></div>`,
    ok: 'Use These Times',
    slim: true,
    onShow: () => {
      say();
      $('#st-clear').onclick = () => { $('#st-from').value = ''; $('#st-to').value = ''; say(); };
      $('#dlg-body').oninput = (e) => {
        if (e.target.id === 'st-zone') was = e.target.value; // here the clock stays: "8 PM over there"
        say();
      };
    },
  });
  $('#dlg-body').oninput = null;
  return ok ? { startAt: at('st-from'), stopAt: at('st-to'), zone: was } : null;
}
