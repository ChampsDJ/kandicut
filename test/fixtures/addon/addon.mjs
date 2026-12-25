// A made-up add-on, for test/addons.test.js: a preset with one more folder, a route of its own and a tab.
export const api = 1;
export const preset = { name: 'Rooftop Radio', settings: { channelUrl: 'https://example.com/rooftop', captureName: 'Rooftop-{number}', setTemplate: '{artist}.mp4' } };
export const folders = { roofPath: 'roof folder' };
export const fix = ({ streams }, { chosen }) => (chosen || streams.length > 1 ? { streams: [{ url: preset.settings.channelUrl }] } : null);
export const routes = ({ config, hold, HttpError, wasPicked, readJson }) => {
  let done;
  return {
    'GET folder': () => ({ folder: config().roofPath }),
    'GET picked': (req, url) => { if (!wasPicked(url.searchParams.get('path'))) throw new HttpError(403, 'Not picked'); return {}; },
    'POST busy': async (req) => { if ((await readJson(req)).on) done = hold('The roof is being painted'); else done(); return {}; },
  };
};
