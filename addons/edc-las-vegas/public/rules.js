// The editions of EDC, by what a title has to have in it.
const edc = '(?:edc|electric daisy carnival)';
export const RULES = {
  names: 'edco|edclv|edsea|edc(?: week)?',
  stages: { kineticFIELD: 'kinetic ?fields?', circuitGROUNDS: 'circuit ?grounds?', cosmicMEADOW: 'cosmic ?meadow', neonGARDEN: 'neon ?garden', bassPOD: 'bass ?pod', wasteLAND: 'waste ?land', quantumVALLEY: 'quantum ?valley', stereoBLOOM: 'stereo ?bloom', bionicJUNGLE: 'bionic ?jungle' },
  editions: [
    { id: 'edsea', match: '\\bedsea\\b' },
    { id: 'mexico', match: `${edc}.{0,20}(m[eé]xico|cdmx)|m[eé]xico.{0,12}\\bedc` },
    { id: 'orlando', match: `${edc}.{0,20}orlando|orlando.{0,12}\\bedc|\\bedco\\b` },
    { id: 'thailand', match: '\\bedc.{0,12}(thailand|phuket)' },
    { id: 'korea', match: '\\bedc.{0,12}(korea|incheon|seoul)' },
    { id: 'china', match: '\\bedc.{0,14}(china|shanghai|suzhou|guangdong|zhuhai)' },
    { id: 'colorado', match: `${edc}.{0,14}colorado` },
    // Canceled before it happened. It's here so that a title with it isn't taken for Las Vegas.
    { id: 'portugal', match: `${edc}.{0,14}portugal` },
    { id: 'japan', match: '\\bedc.{0,12}(japan|tokyo)' },
    { id: 'uk', match: `${edc}.{0,12}(uk\\b|london|milton|united kingdom)` },
    { id: 'new-york', match: `${edc}.{0,12}(ny\\b|nyc|new york)` },
    { id: 'puerto-rico', match: `${edc}.{0,14}puerto rico` },
    { id: 'brasil', match: `${edc}.{0,12}bra[sz]il` },
    { id: 'india', match: '\\bedc.{0,8}india' },
    { id: 'colombia', match: '\\bedc.{0,12}(colombia|medell)' },
    { id: 'chicago', match: `${edc}.{0,12}chicago` },
    { id: 'dallas', match: `${edc}.{0,12}(dallas|texas)` },
    { id: 'los-angeles', match: `${edc}.{0,24}(\\bla\\b|los angeles|california|coliseum)` },
    { id: 'las-vegas', match: `\\b${edc}` },
  ],
};
