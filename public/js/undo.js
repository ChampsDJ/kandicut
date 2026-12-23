// Undo and redo. Shared by the page and the tests: no DOM or Node APIs here.

const LIMIT = 200;
const TYPING = 2000; // ms: letters typed this soon after each other are one step

/** Remembers states as text. `record` with the same `key` in quick succession replaces the last one, so a typed word is one step. */
export function createHistory() {
  let list = [];
  let at = -1;
  let last = { key: null, when: 0 };
  return {
    reset(state) { list = state === undefined ? [] : [state]; at = list.length - 1; last = { key: null, when: 0 }; },
    record(state, key = null, when = Date.now()) {
      if (at >= 0 && list[at] === state) return;
      const more = key !== null && key === last.key && when - last.when < TYPING && at > 0;
      list = list.slice(0, more ? at : at + 1);
      list.push(state);
      if (list.length > LIMIT) list.shift();
      at = list.length - 1;
      last = { key, when };
    },
    undo() { last.key = null; return at > 0 ? list[--at] : null; },
    redo() { last.key = null; return at < list.length - 1 ? list[++at] : null; },
    get canUndo() { return at > 0; },
    get canRedo() { return at < list.length - 1; },
  };
}
