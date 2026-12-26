// The app's color themes. The page, the app window's frame and the tests all
// use this list; the server turns it into /css/themes.css. Calm colors that are
// easy to read (test/themes.test.js checks the contrast): the beads bring the color.

const DARK = { green: '#7fd6a4', amber: '#f0c36a', red: '#f59a9f', accent: '#c73a72', 'on-accent': '#ffffff', rec: '#f58ab0' };
const LIGHT = { green: '#1b7243', amber: '#805300', red: '#b52a36', accent: '#b92f67', 'on-accent': '#ffffff', rec: '#b0275c' };

const theme = (id, name, light, [bg, panel, panel2, panel3, line, well, ink, soft, faint, link, unlit, idle], more = {}) => ({
  id, name, light,
  colors: { bg, panel, 'panel-2': panel2, 'panel-3': panel3, line, well, ink, 'ink-soft': soft, 'ink-faint': faint, link, unlit, idle, ...(light ? LIGHT : DARK), ...more },
});

// The first is what a new install starts with.
export const THEMES = [
  theme('dark', 'Dark', false, ['#17181c', '#202227', '#2a2d34', '#363a43', '#434853', '#111215', '#f5f6f8', '#cdd1d9', '#a0a6b2', '#86c5ea', '#26282e', '#7b8290']),
  theme('light', 'Light', true, ['#eef0f3', '#ffffff', '#f3f4f7', '#e4e7ec', '#cbd0d9', '#f6f7f9', '#1c1f26', '#424855', '#5f6673', '#1a639c', '#e2e5ea', '#9aa2b0']),
  theme('ocean', 'Ocean', false, ['#101c26', '#172834', '#203542', '#2b4453', '#385565', '#0c151d', '#f1f7fa', '#c3d5de', '#96afbc', '#7fd0dc', '#1b2c38', '#6b8a99'], { accent: '#1f7a8c' }),
  theme('forest', 'Forest', false, ['#141c17', '#1d2821', '#27352c', '#334539', '#425747', '#0f1511', '#f3f8f4', '#c8d7cc', '#9db1a3', '#93d3ae', '#212d25', '#728a79'], { accent: '#34794f' }),
  theme('cocoa', 'Cocoa', false, ['#1e1815', '#2a221e', '#372d28', '#463a34', '#594a42', '#161210', '#faf5f1', '#dccfc6', '#b5a49a', '#ecb98c', '#2f2622', '#8f7c71'], { accent: '#a8553a' }),
  theme('berry', 'Berry', false, ['#1e161d', '#2a1f29', '#372a35', '#463643', '#594655', '#161015', '#faf4f8', '#dccdd8', '#b5a1af', '#e3a8cb', '#2f242d', '#8f7a89'], { accent: '#a83e73' }),
  theme('sky', 'Sky', true, ['#e3edf5', '#f9fcfe', '#edf4f9', '#d8e5ef', '#b9ccda', '#f2f7fb', '#172530', '#38505f', '#526a79', '#14608f', '#d7e3ec', '#8ba3b3'], { accent: '#20699b' }),
  theme('peach', 'Peach', true, ['#f7eae2', '#fffaf6', '#fbf0e9', '#f1ded2', '#dec3b3', '#fcf4ee', '#2e2019', '#5a4338', '#745a4d', '#94481f', '#f0dfd5', '#b39a8c'], { accent: '#b04a2e' }),
];

/** How big everything under the menu bar is: three steps, and nothing in between. */
export const sizeFactor = (size) => (size === 'small' ? 0.88 : size === 'large' ? 1.15 : 1);

export const themeOf = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

export const themesCss = () => THEMES.map((t) => `:root[data-theme="${t.id}"] { color-scheme: ${t.light ? 'light' : 'dark'}; ${Object.entries(t.colors).map(([k, v]) => `--${k}: ${v};`).join(' ')} }`).join('\n');
