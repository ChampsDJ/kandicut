// Luminosity in KandiCUT: a preset, and a page that goes through the years.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pastRoutes } from './past-server.mjs';

export const api = 1;
export const about = 'Trance at Heart: the Beach Festival, ADE and Trance Gathering, with posters and past sets to download.'; // in the list of available add-ons

export const preset = {
  name: 'Luminosity',
  settings: { timeZone: 'Europe/Amsterdam', captureName: '{event}', setTemplate: '{artist} - {event}.mp4' },
};

/** The page Trance at Heart: the past sets, and what Twitch still has. */
export function routes(kit) {
  const { listStreams, HttpError } = kit;
  return {
    ...pastRoutes(kit, { id: 'luminosity', dir: path.dirname(fileURLToPath(import.meta.url)), brand: 'Luminosity' }),
    'GET broadcasts': async () => {
      try { return { broadcasts: (await listStreams('https://www.twitch.tv/luminosityevents/videos?filter=archives&sort=time', 30)).map(({ title, url, at, seconds }) => ({ title, url, at, seconds })) }; } catch (err) { throw new HttpError(502, err.message); }
    },
  };
}
