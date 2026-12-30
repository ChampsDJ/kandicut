// The editions of Tomorrowland, by what a title has to have in it.
export const RULES = {
  names: 'tomorrowland|tomorrow ?world|tml',
  stages: { Mainstage: 'main ?stage', Freedom: 'freedom(?: stage| by bud)?', Atmosphere: 'atmosphere(?: stage)?', Core: 'core(?: stage)?', 'Crystal Garden': 'crystal garden', 'The Rose Garden': '(?:the )?rose garden', 'The Library': '(?:the )?library', Elixir: 'elixir', Cage: 'cage', Orbyz: 'orbyz stage', 'Crystal Dome': 'crystal dome', 'Trance Energy': 'trance energy' },
  editions: [
    { id: 'winter', match: 'tomorrowland.{0,14}winter|alpe d.?huez.{0,30}tomorrowland|tomorrowland.{0,40}alpe d' },
    { id: 'brasil', match: 'tomorrowland.{0,14}bra[sz]il' },
    { id: 'thailand', match: 'tomorrowland.{0,14}thailand' },
    { id: 'tomorrowworld', match: 'tomorrow ?world' },
    { id: 'china', match: 'tomorrowland.{0,40}(china|shanghai)' },
    { id: 'unity', match: 'unity.{0,40}sphere|sphere.{0,60}unity' },
    { id: 'belgium', match: 'tomorrowland' },
  ],
};
