// Where a problem is reported: an email, because not everyone has a GitHub account, or an issue on GitHub. Shared by the window and the page.
export const REPORT_TO = 'webdev@champsentertainment.com';
export const reportLink = (version) => `mailto:${REPORT_TO}?subject=${encodeURIComponent(`KandiCUT ${version}: Problem Report`)}`;
/** A new issue with `details` (systemDetails) already in it. Nothing is sent before somebody presses the button there. */
export const issueLink = (details) => `https://github.com/ChampsDJ/kandicut/issues/new?body=${encodeURIComponent(`What happened, and what did you do just before?\n\n\n${details}`)}`;

/** An idea for an add-on, the same two ways. */
const IDEA = 'Which festival or show?\n\n\nWhere can people watch it live? A link helps.\n\n\n';
export const ideaLink = () => `mailto:${REPORT_TO}?subject=${encodeURIComponent('KandiCUT: Add-On Idea')}&body=${encodeURIComponent(IDEA.replaceAll('\n', '\r\n'))}`;
export const ideaIssueLink = () => `https://github.com/ChampsDJ/kandicut/issues/new?title=${encodeURIComponent('Add-On Idea')}&body=${encodeURIComponent(IDEA)}`;

/** How to make an add-on: the guide of this version. A copy from Git may have no tag yet. */
export const guideLink = (version, released) => `https://github.com/ChampsDJ/kandicut/blob/${released ? `v${version}` : 'main'}/docs/tutorials/add-ons.md#make-your-own`;

const SYSTEMS = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' };
/** What helps to find a problem: versions, and nothing about whoever uses it. */
export function systemDetails({ version, platform, tools }) {
  const line = (name, t) => t && `${name} ${t.ok ? t.version || '' : 'not working'}`.trim();
  return [`KandiCUT ${version || ''}`.trim(), SYSTEMS[platform?.os] || platform?.os, line('streamlink', tools?.streamlink), line('yt-dlp', tools?.ytdlp), line('ffmpeg', tools?.ffmpeg)].filter(Boolean).join('\n');
}
