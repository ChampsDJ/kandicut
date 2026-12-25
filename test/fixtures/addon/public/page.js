import { $ } from '/js/ui.js';

export function start(kit) {
  kit.addTab({ view: 'roof', label: 'The Roof', html: '<p id="roof">Nobody here</p>' });
  kit.add($('#folders-panel .fields'), 'beforeend', '<div class="field span-4"><input name="roofPath" aria-label="Roof Folder"></div>');
  return { show: () => { $('#roof').textContent = `On the roof with ${kit.getState().config.preset}`; }, folderNote: () => 'Mind the edge.' };
}
