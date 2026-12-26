// The windows for what's added to exported sets, and for the tracklist.
import { asOneFile, canDo, cleanExtras, FADES, tracklist } from './extras.js';
import { describe, formatOf } from './formats.js';
import { $, api, dialog, esc, toast } from './ui.js';

const browseImage = (start) => api('POST', '/api/pick-image', { start }).then((r) => r.path);

/** Ask what to add. Resolves with the choice, or null. */
export async function askExtras({ now, exportAs }) {
  let x = cleanExtras(now);
  const can = canDo(exportAs);
  const format = describe(exportAs);
  const copied = formatOf(exportAs.format).kind === 'copy';
  const fade = (name, label) => `<label class="field"><span class="field-label">${label}</span><select name="${name}" ${can.sound ? '' : 'disabled'}>${FADES.map((s) => `<option value="${s}" ${s === x[name] ? 'selected' : ''}>${s ? `${s} second${s === 1 ? '' : 's'}` : 'None'}</option>`).join('')}</select></label>`;
  const check = (name, title, about, ok = true) => `<label class="extra ${ok ? '' : 'off'}"><input type="checkbox" name="${name}" ${x[name] && ok ? 'checked' : ''} ${ok ? '' : 'disabled'}><span><b>${title}</b><span class="hint">${about}</span></span></label>`;
  const no = `Your format (${esc(format)}) can't have this.`;
  const cover = () => {
    $('#extra-cover-img').hidden = !x.cover;
    if (x.cover) $('#extra-cover-img').src = `/api/cover?name=${x.cover}`;
    $('#extra-cover-remove').hidden = !x.cover;
  };
  const ok = await dialog({
    title: 'Extras',
    html: `<div class="extras">
      ${check('oneFile', 'One File With Chapters', can.chapters ? 'From the first set to the end of the last.' : `From the first set to the end of the last. ${esc(format)} has no room for chapters.`)}
      ${check('level', 'Same Loudness', can.sound ? '' : no, can.sound)}
      <div class="extra-fades"><b>Fades</b><div class="fields">${fade('fadeIn', 'Fade In')}${fade('fadeOut', 'Fade Out')}</div>
        <span class="hint">${!can.sound ? no : copied ? 'Only the sound. Choose another format to fade the picture too.' : ''}</span></div>
      ${check('details', 'Artist and Event', 'Shown by music and video players.')}
      <div class="extra-cover ${can.cover ? '' : 'off'}"><img id="extra-cover-img" alt="" hidden><div><b>Cover Picture</b><span class="hint">${can.cover ? '' : no}</span>
        <span class="actions"><button type="button" class="small" id="extra-cover-browse" ${can.cover ? '' : 'disabled'}>Choose a Picture…</button><button type="button" class="small" id="extra-cover-remove" hidden>Remove</button></span></div></div>
      </div>`,
    ok: 'Use These',
    slim: true,
    onShow: () => {
      cover();
      $('#dlg-body').oninput = (e) => { const { name, type, checked, value } = e.target; if (name in x) x = { ...x, [name]: type === 'checkbox' ? checked : Number(value) }; };
      $('#extra-cover-remove').onclick = () => { x.cover = ''; cover(); };
      $('#extra-cover-browse').onclick = async () => {
        try {
          const file = await browseImage('');
          if (!file) return;
          x.cover = (await api('POST', '/api/cover', { path: file })).cover;
          cover();
        } catch (err) { toast(err.message, 'error'); }
      };
    },
  });
  $('#dlg-body').oninput = null;
  return ok ? cleanExtras(x) : null;
}

/** The tracklist, for the description of a video. */
export async function showTracklist({ sets, oneFile }) {
  const list = (whole) => tracklist(sets, { from: whole ? 0 : asOneFile(sets, '').start });
  let whole = !oneFile;
  const ok = await dialog({
    title: 'Tracklist',
    html: `<p class="section-sub">YouTube turns this into chapters.</p>
      <div class="segments tracklist-for" role="radiogroup" aria-label="The video you upload">
        <label><input type="radio" name="whole" value="yes" ${whole ? 'checked' : ''}><span>For the Whole Recording</span></label>
        <label><input type="radio" name="whole" value="" ${whole ? '' : 'checked'}><span>For One File With All Sets</span></label>
      </div><textarea id="tracklist" spellcheck="false" aria-label="Tracklist"></textarea>`,
    ok: 'Copy',
    cancel: 'Close',
    slim: true,
    onShow: () => {
      const box = $('#tracklist');
      box.value = list(whole);
      $('#dlg-body').onchange = (e) => { if (e.target.name === 'whole') { whole = Boolean(e.target.value); box.value = list(whole); } };
      box.focus();
      box.select();
    },
  });
  $('#dlg-body').onchange = null;
  if (!ok) return;
  const text = $('#tracklist').value;
  try { await navigator.clipboard.writeText(text); toast('Copied to clipboard', 'ok', 2500); } catch { await dialog({ title: "It Couldn't Be Copied. Copy It Here", text, ok: 'Close', cancel: '', slim: true }); }
}
