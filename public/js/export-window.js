// The question before an export: what will be made, how, and where.
import { canDo, describeExtras } from './extras.js';
import { describe } from './formats.js';
import { formatBytes, formatTime } from './time.js';
import { icon } from './icons.js';
import { $, dialog, dlg, esc } from './ui.js';

const plural = (n) => `${n} Set${n > 1 ? 's' : ''}`;

/**
 * Ask before exporting. `files` is what will be made: [{ name, start, end, filename, color, replaces }]. Resolves with true, false, or
 * 'format' or 'folder' when one of those should be changed first. `setLevel(on)` turns Same Loudness on or off right away.
 */
export async function askExport({ files, extras, exportAs, dir, note, warnings, size, free, setLevel }) {
  const replaces = files.some((f) => f.replaces);
  const row = (f, i) => `<li style="--c:${f.color};--next:${files[i + 1]?.color || f.color}" title="${esc(f.filename)}"><span class="num bead">${i + 1}</span><span class="what"><b>${esc(f.name.trim() || '(No Name)')}</b><code>${esc(f.filename)}</code></span>${f.replaces ? '<span class="note">Replaces the Old One</span>' : ''}<span class="mono">${formatTime(Math.max(0, f.end - f.start)).replace(/^(00:0?|0)/, '')}</span></li>`;
  const more = describeExtras({ ...extras, level: false }, exportAs);
  const full = size !== null && free !== null && size > free;
  const answer = await dialog({
    title: `Export ${plural(files.length)}?`,
    html: `${warnings ? '<p class="note">There are warnings in the sets list. Check them first.</p>' : ''}
      ${full ? `<p class="note">This needs about ${formatBytes(size)}, and only ${formatBytes(free)} is free there.</p>` : ''}
      ${note ? `<div class="folder-note">${note.replace(' below', '')}</div>` : ''}
      <ol class="to-export">${files.map(row).join('')}</ol>
      <div class="rows">
        <button type="button" class="row" id="ex-format"><span>Format</span><b>${esc(describe(exportAs))}</b>${icon('down', 15)}</button>
        <label class="row"><span>Same Loudness</span><input type="checkbox" class="sw" id="ex-level" ${extras.level && canDo(exportAs).sound ? 'checked' : ''} ${canDo(exportAs).sound ? '' : 'disabled title="Your own format can\'t have this"'}></label>
        ${more ? `<div class="row"><span>Extras</span><b>${esc(more)}</b></div>` : ''}
        <button type="button" class="row" id="ex-folder" title="Change Exports Folder"><span>Saves To</span><code>${esc(dir)}</code>${icon('folder', 16)}</button>
      </div>`,
    ok: `${replaces ? 'Export and Replace' : 'Export'}${note ? ' Here Anyway' : ''}`,
    note: size === null ? '' : `About ${formatBytes(size)}`,
    slim: true,
    onShow: () => {
      $('#ex-format').onclick = () => dlg.close('format');
      $('#ex-folder').onclick = () => dlg.close('folder');
      $('#ex-level').onchange = (e) => setLevel(e.target.checked);
      $('#dlg-ok').focus();
    },
  });
  return answer;
}
