// A throwaway website folder like edcmnl-site, with its own "GitHub" next to
// it to publish to. Nothing here can reach the real website.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };

export function makeSite(dir) {
  const site = path.join(dir, 'website');
  const github = path.join(dir, 'github.git');
  const write = (rel, text) => { const f = path.join(site, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  write('.gitignore', 'node_modules/\n_site/\n');
  write('src/episodes/vol-50.md', "---\ndate: '2026-12-19'\nnextShow: >-\n  Stay tuned for our next episode in late January!\ndjs:\n  - name: Spectral Redshift\n    link: 'https://soundcloud.com/spectral_redshift'\n---\nBody\n");
  write('README.md', '│   │   ├── vol-50.md              ← ONE FILE PER EPISODE — edit\n│   │   ├── vol-49.md\n│   │   ├── ... (51 total: Vol 1–50 plus Rewind 1)\n');
  // Stand-ins for what `npm install` puts there: enough to read, "build" and check an episode.
  write('node_modules/gray-matter/index.js', `module.exports = (t) => ({ data: {
    date: /^date: '?([\\d-]+)/m.exec(t)?.[1],
    djs: [...t.matchAll(/^  - name: (.+)\\n    link: '(.+)'/gm)].map(([, name, link]) => ({ name, link })),
  } });\n`);
  write('node_modules/@11ty/eleventy/cmd.cjs', `const fs = require('fs');
    fs.mkdirSync('_site', { recursive: true });
    for (const f of fs.readdirSync('src/episodes')) fs.copyFileSync('src/episodes/' + f, '_site/' + f);
    console.log('built');\n`);
  write('scripts/check-links.mjs', `import fs from 'node:fs';
    for (const f of process.argv.slice(2)) if (fs.readFileSync(f, 'utf8').includes('MEGA_LINK_PLACEHOLDER')) { console.error('missing link in ' + f); process.exit(1); }\n`);
  const git = (...args) => execFileSync('git', ['-c', 'core.autocrlf=false', ...args], { cwd: site, env: { ...process.env, ...GIT_ENV }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-q', '-m', 'init');
  git('init', '-q', '--bare', '-b', 'main', github);
  git('remote', 'add', 'origin', github);
  git('push', '-q', '-u', 'origin', 'main');
  return { dir: site, published: (...args) => git(`--git-dir=${github}`, ...args) };
}
