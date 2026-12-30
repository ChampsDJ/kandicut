// Luminosity in KandiCUT: a preset, and the Timetable with every streamed stage. The set times are in timetable.txt.
export const api = 1;

export const preset = {
  name: 'Luminosity',
  settings: { timeZone: 'Europe/Amsterdam', captureName: '{event}', setTemplate: '{artist} - {event}.mp4' },
};

export const festival = {
  name: 'Luminosity',
  about: "Four days of trance on the beach. Only the Mainstage is known to be streamed, on Twitch.",
  channel: '', // where Find Streams looks
  source: 'https://clashfinder.com/m/lbf2026/', // where the set times are from
  // Other ways the titles of the streams may write a stage's name.
  stages: {
    'Mainstage Beach': { url: 'https://www.twitch.tv/luminosityevents' },
  },
};

/** The page Trance at Heart asks this: what Twitch still has. */
export function routes({ listStreams, HttpError }) {
  return {
    'GET broadcasts': async () => {
      try { return { broadcasts: (await listStreams('https://www.twitch.tv/luminosityevents/videos?filter=archives&sort=time', 30)).map(({ title, url, at, seconds }) => ({ title, url, at, seconds })) }; } catch (err) { throw new HttpError(502, err.message); }
    },
  };
}
