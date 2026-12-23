// The qualities you can record or download in. Shared by the page and the server.
// Every site offers other sizes, so a choice means the best there is up to it.
export const QUALITIES = {
  streamlink: ['best', '1080', '720', '480', '360'],
  'yt-dlp': ['best', '2160', '1440', '1080', '720', '480'],
};
export const QUALITY_KEYS = { streamlink: 'streamQuality', 'yt-dlp': 'videoQuality' };

export const qualityOr = (tool, value) => (QUALITIES[tool].includes(String(value)) ? String(value) : 'best');
export const qualityLabel = (q) => (q === 'best' ? 'Best (Recommended)' : q === '2160' ? 'Up to 4K' : `Up to ${q}p`);
