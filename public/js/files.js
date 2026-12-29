// The Files screen: recordings, exported sets and clips, each with a picture, and what's in the chosen one on the right.
import { formatBytes, formatTime } from './time.js';
import { COLORS } from './timeline.js';
import { icon } from './icons.js';
import { popMenu } from './menu.js';
import { $, $$, api, dialog, esc, once, setRows, toast } from './ui.js';

/** "Today", "Yesterday", or the date. */
export function dayOf(ms) {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 86400000);
  return ['Today', 'Yesterday'][days] || new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
const endingOf = (name) => name.split('.').pop().toLowerCase();
const baseOf = (name) => name.replace(/\.[^.]+$/, '');
const isClip = (name) => / - Clip \d+\.mp4$/i.test(name);
const canCut = (name) => /\.(mp4|mkv)$/i.test(name);
const hasPicture = (name) => /\.(ts|mp4|mkv|mov|webm)$/i.test(name);
export const stillUrl = (f, folder = 'recordings') => `/api/still?file=${encodeURIComponent(f.name)}${folder === 'sets' ? '&folder=sets' : ''}&at=${f.mtime}`;

/**
 * Show the pictures of videos: every img[data-still]. Only two at a time, the ones in view first. A page has six lines to its
 * server, and pictures that still have to be made kept all of them busy, so everything else had to wait.
 */
let loadingStills = 0;
export function loadStills() {
  while (loadingStills < 2) {
    const all = $$('img[data-still]').filter((img) => img.getClientRects().length);
    const inView = (img) => { const b = img.getBoundingClientRect(); return b.bottom > 0 && b.top < window.innerHeight; };
    const img = all.find(inView) || all[0];
    if (!img) return;
    loadingStills++;
    const done = () => { loadingStills--; loadStills(); };
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
    img.src = img.dataset.still;
    img.removeAttribute('data-still');
  }
}

/** `open(name)` shows a recording in Cut Sets, `closing(name)` runs before a file goes or is replaced, `isWritten(name)`: it's being recorded. */
export function filesView({ S, refresh, open, closing, isWritten }) {
  const list = $('#files-list');
  const side = $('#file-side');
  let tab = 'recordings';
  const chosen = { recordings: '', sets: '', clips: '' };
  const about = new Map(); // key → what /api/about says
  const folderOf = () => (tab === 'recordings' ? 'recordings' : 'sets');
  const keyOf = (f) => `${folderOf()}|${f.name}|${f.size}|${f.mtime}`;
  const dirOf = (folder) => (folder === 'sets' ? S.setsDir : S.dir);

  /** What this tab shows. With one folder for everything, recordings and sets are all in Recordings. */
  function shown() {
    const all = tab === 'recordings' ? S.files.filter((f) => S.setsSeparate || !isClip(f.name)) : S.setFiles.filter((f) => isClip(f.name) === (tab === 'clips'));
    const words = $('#files-search').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((f) => words.every((w) => f.name.toLowerCase().includes(w)));
  }

  const row = (f, written) => `<li class="file" data-file="${esc(f.name)}" tabindex="0">
      <span class="still">${hasPicture(f.name) && !written ? `<img data-still="${stillUrl(f, folderOf())}" alt="">` : ''}${written ? '' : `<input type="checkbox" data-pick aria-label="Select ${esc(f.name)}">`}</span>
      <span class="who"><b title="${esc(f.name)}">${esc(baseOf(f.name))}</b><span>${dayOf(f.mtime)} · .${esc(endingOf(f.name))}</span></span>
      <span class="cuts"></span><span class="long"></span><span class="size"></span>
      <button type="button" class="ic" data-more title="More" aria-label="More" aria-haspopup="menu">${icon('more')}</button></li>`;

  function render() {
    if (!S.config) return;
    $('#tab-sets').hidden = !S.setsSeparate;
    if (tab === 'sets' && !S.setsSeparate) { tab = 'recordings'; $('[name="files-tab"][value="recordings"]').checked = true; }
    $('#files-folder').title = dirOf(folderOf());
    const files = shown();
    setRows(list, files.map((f) => row(f, tab === 'recordings' && isWritten(f.name))));
    files.forEach((f, i) => fillRow(list.children[i], f));
    if (!files.some((f) => f.name === chosen[tab])) chosen[tab] = files[0]?.name || '';
    const none = $('#files-none');
    none.hidden = files.length > 0;
    none.textContent = $('#files-search').value.trim() ? 'Nothing found.' : `No ${{ recordings: 'recordings', sets: 'exported sets', clips: 'clips' }[tab]} yet in ${dirOf(folderOf())}`;
    renderChosen();
    renderPicked();
    if (!$('#view-files').hidden) { learn(); loadStills(); }
  }

  /** What changes, or comes later. The row itself stays, so nothing moves under the mouse. */
  function fillRow(li, f) {
    const a = about.get(keyOf(f));
    const put = (q, text) => { const el = $(q, li); if (el.textContent !== text) el.textContent = text; };
    const written = tab === 'recordings' && isWritten(f.name);
    put('.size', formatBytes(f.size));
    put('.long', a?.duration ? formatTime(a.duration).replace(/^0(?=\d:)/, '') : '');
    const cuts = $('.cuts', li);
    const html = written ? '<b class="rec">● Recording</b>' : tab !== 'recordings' || !a || !canCut(f.name) ? ''
      : a.sets.length ? a.sets.slice(0, 12).map((s, i) => `<i class="bead" style="--c:${COLORS[i % COLORS.length]}"></i>`).join('') : 'Not Cut Yet';
    if (cuts.dataset.now !== html) { cuts.innerHTML = html; cuts.dataset.now = html; cuts.title = a?.sets.length ? `${a.sets.length} set${a.sets.length > 1 ? 's' : ''}` : ''; }
  }

  let learning = false;
  /** Lengths and sets, one file after the other: the first time, each has to be looked at. */
  async function learn({ again = false } = {}) {
    if (again) for (const k of about.keys()) about.set(k, { ...about.get(k), old: true });
    if (learning) return;
    learning = true;
    try {
      for (let f; !$('#view-files').hidden && (f = shown().find((x) => { const a = about.get(keyOf(x)); return !a || a.old; }));) {
        const [key, folder] = [keyOf(f), folderOf()];
        const a = await api('GET', `/api/about?file=${encodeURIComponent(f.name)}&folder=${folder}`).catch(() => ({ sets: [] }));
        about.set(key, a);
        const now = shown().find((x) => keyOf(x) === key);
        const li = now && $$('.file', list).find((el) => el.dataset.file === f.name);
        if (li) fillRow(li, now);
        if (now && chosen[tab] === f.name) renderChosen();
      }
    } finally { learning = false; }
  }

  // ---- the one you chose ----

  const current = () => shown().find((f) => f.name === chosen[tab]);
  /** What can be done with a file: the buttons on the right, and the menu. */
  function acts(f) {
    const folder = folderOf();
    if (tab === 'recordings' && isWritten(f.name)) return [{ act: 'show', text: 'Show in Folder', run: () => show(folder, f.name) }];
    const has = S.files.some((x) => x.name.toLowerCase() === `${baseOf(f.name)}.mp4`.toLowerCase());
    return [
      tab === 'recordings' && canCut(f.name) && { act: 'open', text: 'Cut Sets', main: true, run: () => open(f.name) },
      tab === 'recordings' && endingOf(f.name) === 'ts' && { act: 'convert', text: has ? 'Convert Again' : 'Convert to .mp4', main: !has, run: () => convert(f.name) },
      { act: 'show', text: 'Show in Folder', run: () => show(folder, f.name) },
      { act: 'delete', text: 'Delete', danger: true, run: () => remove(folder, [f.name]) },
    ].filter(Boolean);
  }
  const show = (folder, name) => api('POST', '/api/show-file', { folder, name }).catch((err) => toast(err.message, 'error'));

  function renderChosen() {
    for (const li of $$('.file', list)) li.classList.toggle('on', li.dataset.file === chosen[tab]);
    const f = current();
    side.hidden = !f;
    if (!f) return;
    const a = about.get(keyOf(f));
    const written = tab === 'recordings' && isWritten(f.name);
    const key = `${tab}|${f.name}|${written}|${f.mtime}`;
    if (side.dataset.key !== key) {
      side.dataset.key = key;
      side.innerHTML = `<div class="still">${hasPicture(f.name) && !written ? `<img data-still="${stillUrl(f, folderOf())}" alt="">` : ''}</div>
        <div class="file-about"><h2>${esc(baseOf(f.name))}</h2><p class="hint" id="file-facts"></p><p class="hint" id="file-copy" hidden></p><ol id="file-sets" class="file-sets"></ol>
        <div class="actions" id="file-acts">${acts(f).map((x) => `<button type="button" data-act="${x.act}" class="${x.main ? 'primary' : x.danger ? 'danger' : ''}">${x.text}</button>`).join('')}</div></div>`;
    }
    if (!$('#view-files').hidden) loadStills();
    // A recording that was converted meanwhile.
    for (const x of acts(f)) { const b = $(`[data-act="${x.act}"]`, side); if (b && b.textContent !== x.text) b.textContent = x.text; }
    $('#file-facts').textContent = [a?.duration && formatTime(a.duration).replace(/^0(?=\d:)/, ''), a?.width && `${a.width}×${a.height}`, formatBytes(f.size), `.${endingOf(f.name)}`].filter(Boolean).join(' · ');
    $('#file-copy').hidden = !f.copyOf;
    $('#file-copy').textContent = f.copyOf ? `Working copy of ${f.copyOf}` : '';
    const jobs = [...S.jobs.values()].filter((j) => j.type === 'cut' && j.file === f.name && ['queued', 'running'].includes(j.status));
    setRows($('#file-sets'), (a?.sets || []).map((s, i) => {
      const job = s.file && jobs.find((j) => (j.target || '').split(/[\\/]/).at(-1).toLowerCase() === s.file.toLowerCase());
      const how = job ? `<b class="now">${job.status === 'queued' ? 'Next' : `${Math.round(job.progress * 100)}%`}</b>` : s.done ? '<span class="ok-text" title="Exported">✓</span>' : `<span class="mono">${formatTime(s.length).replace(/^(00:0?|0)/, '')}</span>`;
      return `<li class="${s.on ? '' : 'off'}" style="--c:${COLORS[i % COLORS.length]};--next:${COLORS[(i + 1) % COLORS.length]}"><span class="num bead">${i + 1}</span><span class="name">${esc(s.name.trim() || `Set ${i + 1}`)}</span>${how}</li>`;
    }));
  }
  side.addEventListener('click', (e) => {
    const f = current();
    if (f) acts(f).find((x) => x.act === e.target.closest('[data-act]')?.dataset.act)?.run();
  });
  // No picture in it.
  for (const el of [list, side]) el.addEventListener('error', (e) => { e.target.remove(); }, true);

  const fileAt = (e) => { const name = e.target.closest('.file')?.dataset.file; return shown().find((f) => f.name === name); };
  function choose(f) { chosen[tab] = f.name; renderChosen(); }
  list.addEventListener('click', (e) => {
    const f = fileAt(e);
    if (!f || e.target.matches('[data-pick]')) return;
    choose(f);
    const more = e.target.closest('[data-more]');
    if (more) popMenu(more, acts(f), { under: more, end: true }, { focus: e.detail === 0 });
  });
  list.addEventListener('contextmenu', (e) => {
    const f = fileAt(e);
    if (!f) return;
    e.preventDefault();
    choose(f);
    popMenu($('[data-more]', e.target.closest('.file')), acts(f), { x: e.clientX, y: e.clientY });
  });
  /** A double-click on a recording: cut it. A .ts has to be an .mp4 for that. */
  async function main(f) {
    if (tab !== 'recordings') return;
    if (isWritten(f.name)) return toast('This one is still being recorded.', 'info');
    if (canCut(f.name)) return open(f.name);
    if (endingOf(f.name) !== 'ts') return;
    const mp4 = S.files.find((x) => x.name.toLowerCase() === `${baseOf(f.name)}.mp4`.toLowerCase());
    if (mp4) return open(mp4.name);
    if ([...S.jobs.values()].some((j) => j.type === 'remux' && j.file === f.name && ['queued', 'running'].includes(j.status))) return toast('It\'s being converted. You can cut it when that\'s done.', 'info');
    if (await dialog({ title: 'Convert It First?', html: `<p>Cut Sets needs an .mp4. <code>${esc(f.name)}</code> stays as it is.</p>`, ok: 'Convert to .mp4', slim: true })) convert(f.name);
  }
  list.addEventListener('dblclick', (e) => { const f = fileAt(e); if (f && !e.target.closest('button, input')) main(f); });
  list.addEventListener('keydown', (e) => {
    const f = e.target.matches('.file') && fileAt(e);
    if (!f) return;
    if (e.key === 'Enter') return main(f);
    if (e.key === 'Delete') return void remove(folderOf(), [f.name]);
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'ArrowDown' ? e.target.nextElementSibling : e.target.previousElementSibling;
    if (next) { next.focus(); choose(shown().find((x) => x.name === next.dataset.file)); }
  });

  // ---- converting and deleting ----

  async function convert(file) {
    let overwrite = false;
    if (S.files.some((x) => x.name.toLowerCase() === `${baseOf(file)}.mp4`.toLowerCase())) {
      overwrite = await dialog({ title: 'Convert Again?', html: `<p>The .mp4 for <code>${esc(file)}</code> already exists. Replace it?</p>`, ok: 'Replace', slim: true });
      if (!overwrite) return;
      closing(`${baseOf(file)}.mp4`); // it's being replaced
    }
    api('POST', '/api/remux', { file, overwrite }).catch((err) => toast(err.message, 'error'));
  }

  /** Deletes files after one question that names them all. Whatever can't go stays, and says why. */
  async function remove(folder, names) {
    const files = (folder === 'sets' ? S.setFiles : S.files).filter((f) => names.includes(f.name));
    if (!files.length) return;
    const many = files.length > 1;
    const line = (f) => `<code>${esc(f.name)}</code> (${formatBytes(f.size)})`;
    const bin = S.platform.canTrash;
    const trash = bin ? `will go to the ${esc(S.platform.trash)}. ${many ? 'They take' : 'It takes'} up room until you empty it.</p><p><b>Delete Forever</b> skips the ${esc(S.platform.trash)}, and there's no way back.` : `will be deleted for good. ${many ? "They don't" : "It doesn't"} go to the ${esc(S.platform.trash)}.`;
    const answer = await dialog({
      title: many ? `Delete These ${files.length} Files?` : 'Delete This File?',
      html: many ? `<ul class="to-delete">${files.map((f) => `<li>${line(f)}</li>`).join('')}</ul><p>All ${files.length} (${formatBytes(files.reduce((sum, f) => sum + f.size, 0))}) ${trash}</p>` : `<p>${line(files[0])} ${trash}</p>`,
      ok: bin ? `Move to ${S.platform.trash}` : many ? `Delete ${files.length} Files` : 'Delete',
      other: bin ? 'Delete Forever' : '',
      otherDanger: true,
      danger: !bin,
      slim: true,
    });
    if (!answer) return;
    const forGood = bin && answer === 'other';
    let gone = 0;
    const left = [];
    for (const { name } of files) {
      if (folder === 'recordings') closing(name); // the player lets go of it first, or Windows sees it as in use
      try {
        const { stays } = await api('POST', '/api/files/delete', { folder, name, confirm: true, forGood });
        if (stays) { left.push(name); continue; }
        picked[folder].delete(name);
        gone++;
      } catch (err) { toast(err.message, 'error', 8000); }
    }
    // Too large for the bin, or a disk without one. Never for good without asking.
    if (left.length && await dialog({
      title: `Delete ${left.length > 1 ? `These ${left.length} Files` : 'It'} Forever?`,
      html: `<ul class="to-delete">${files.filter((f) => left.includes(f.name)).map((f) => `<li>${line(f)}</li>`).join('')}</ul><p>${left.length > 1 ? "They couldn't" : "It couldn't"} be moved to the ${esc(S.platform.trash)}. ${left.length > 1 ? 'They may be too large for it, or in use.' : 'It may be too large for it, or in use.'} There's no way back.</p>`,
      ok: 'Delete Forever', danger: true, slim: true,
    })) {
      for (const name of left) {
        try { await api('POST', '/api/files/delete', { folder, name, confirm: true, forGood: true }); picked[folder].delete(name); gone++; } catch (err) { toast(err.message, 'error', 8000); }
      }
    }
    const what = many ? `${gone} of ${files.length} files` : files[0].name;
    if (gone) toast(bin && !forGood && !left.length ? `Moved ${what} to the ${S.platform.trash}` : `Deleted ${what}`, 'ok');
    await refresh();
  }

  // ---- several at once ----

  const picked = { recordings: new Set(), sets: new Set() };
  const pickedIn = {};
  function renderPicked() {
    const folder = folderOf();
    // Another folder can have files with the same names: never carry ticks over.
    if (pickedIn[folder] !== dirOf(folder)) picked[folder].clear();
    pickedIn[folder] = dirOf(folder);
    const there = new Set($$('[data-pick]', list).map((b) => b.closest('.file').dataset.file));
    for (const name of picked[folder]) if (!there.has(name)) picked[folder].delete(name); // gone, not shown, or being recorded
    for (const li of $$('.file', list)) {
      const on = picked[folder].has(li.dataset.file);
      li.classList.toggle('picked', on);
      const box = $('[data-pick]', li);
      if (box) box.checked = on;
    }
    list.classList.toggle('picking', picked[folder].size > 0);
    const all = there.size > 0 && picked[folder].size === there.size;
    $('#files-all').disabled = !there.size;
    $('#files-all').textContent = all ? 'Select None' : 'Select All';
    $('#files-delete').hidden = !picked[folder].size;
    $('#files-delete').textContent = `Delete Selected (${picked[folder].size})`;
  }
  let lastPick = null;
  list.addEventListener('click', (e) => {
    if (!e.target.matches('[data-pick]')) return;
    const names = $$('.file', list).map((li) => li.dataset.file);
    const at = names.indexOf(e.target.closest('.file').dataset.file);
    const from = e.shiftKey && names.includes(lastPick) ? names.indexOf(lastPick) : at; // Shift: everything up to here
    for (const name of names.slice(Math.min(at, from), Math.max(at, from) + 1)) picked[folderOf()][e.target.checked ? 'add' : 'delete'](name);
    lastPick = names[at];
    renderPicked();
  });
  /** Everything that's shown: with a search, only what it found. */
  function pickAll() {
    const names = $$('[data-pick]', list).map((b) => b.closest('.file').dataset.file);
    const set = picked[folderOf()];
    const on = set.size < names.length;
    set.clear();
    if (on) for (const name of names) set.add(name);
    renderPicked();
  }
  $('#files-all').addEventListener('click', pickAll);
  list.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); pickAll(); } });
  $('#files-delete').addEventListener('click', () => remove(folderOf(), [...picked[folderOf()]]));

  // ---- the bar on top ----
  for (const b of $$('[name="files-tab"]')) b.addEventListener('change', () => { tab = b.value; list.scrollTop = 0; render(); });
  $('#files-search').addEventListener('input', render);
  $('#files-refresh').addEventListener('click', once(async () => { await refresh().catch((err) => toast(err.message, 'error')); learn({ again: true }); }));
  $('#files-folder').addEventListener('click', () => api('POST', '/api/open-folder', { folder: folderOf() }).catch((err) => toast(err.message, 'error')));

  return {
    render, learn, renderChosen,
    /** The menu of a recording that's shown somewhere else. */
    menu(button, name, at) {
      tab = 'recordings';
      $('[name="files-tab"][value="recordings"]').checked = true;
      const f = S.files.find((x) => x.name === name);
      if (f) popMenu(button, acts(f), at);
    },
  };
}
