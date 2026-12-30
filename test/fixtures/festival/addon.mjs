// A made-up festival, for test/festival.test.js and the pictures in the tutorials. Copy this folder to start your own.
export const api = 1;

export const preset = {
  name: 'Neon Picnic',
  settings: { timeZone: 'America/New_York', captureName: '{event}', setTemplate: '{artist} - {event}.mp4' },
};

// The set times are in timetable.txt.
export const festival = {
  name: 'Neon Picnic',
  channel: 'https://www.youtube.com/@neonpicnic', // Find Streams looks here
  stages: {
    'Forest Stage': { words: ['The Woods'] }, // how else a title may write it
    'Beach': { url: 'https://www.twitch.tv/neonpicnicbeach' }, // the same link every day
  },
};
