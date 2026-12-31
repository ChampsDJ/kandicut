// The editions of Ultra, by what a title has to have in it. "Road to Ultra" is a smaller one of the same place.
const u = '(?:ultra(?: music fest\\w*)?|umf|resistance|rtu)';
const at = (id, words) => ({ id, match: `\\b${u}\\b.{0,34}\\b(?:${words})|\\b(?:${words})\\b.{0,16}\\b${u}\\b` });
export const RULES = {
  names: 'road to ultra|ultra music festival|ultra worldwide|ultra live|ultra|umf ?tv|umf|music festival|resistance(?: ultra)?',
  here: /road to ultra|(?:a state of trance|asot)(?: ?\d{3})?(?: festival| stage)?|ultra ?(?:music(?: festival)?|miami|europe|korea|japan)|ibiza/gi,
  no: /\bpar?te? ?\d|\(\d ?\/ ?\d\)|resumen|ep\.\d|marathon|makeup|music week|landing show|\bday \d ?(?:4k)?$|full day|aftermovie|yearmix|drops|partial/i,
  stages: { Megastructure: '(?:resistance )?(?:carl cox )?mega ?structure', 'The Cove': '(?:resistance )?(?:the )?cove', 'Worldwide Stage': '(?:ultra )?worldwide(?: stage)?', 'Live Stage': '(?:the )?live stage', 'ASOT Stage': '(?:a state of trance|asot)(?: ?\\d{3})?(?: festival)?(?: stage)?', Arcadia: '(?:powered by )?arcadia(?: spider)?', 'UMF Radio': 'umf radio(?: stage)?', RESISTANCE: 'resistance(?: stage)?', 'Main Stage': 'main ?stage' },
  places: 'miami|bayfront(?: park)?|virginia key|united states|us|croatia|split|hvar|poljud(?: stadium)?|park mlade[zž]i|europe|odaiba|taiwan|taipei|bali|indonesia|singapore|south africa|cape town|johannesburg|buenos aires|argentina|chile|santiago|peru|lima|mexico|cdmx|australia|melbourne|sydney|new zealand|wellington|bra[sz]il|rio(?: de janeiro)?|beijing|hong ?kong|philippines|manila|abu dhabi|delhi|mumbai|virtual(?: audio| music)?(?: festival)?|audio festival|worldwide|day ?\\d|be-at\\.tv|umf ?tv|presented by.*',
  editions: [
    at('europe', 'europe|croatia|split|hvar|poljud'), at('japan', 'japan|tokyo|odaiba'), at('korea', 'korea|seoul|incheon'), at('taiwan', 'taiwan|taipei|kaohsiung'),
    at('south-africa', 'south africa|cape town|johannesburg'), at('buenos-aires', 'buenos aires|argentina'), at('peru', 'per[uú]|lima'), at('mexico', 'm[eé]xico|cdmx'), at('australia', 'australia|melbourne|sydney'),
    at('new-zealand', 'new zealand|wellington'), at('bali', 'bali|indonesia'), at('singapore', 'singapore'), at('brasil', 'bra[sz]il|rio de janeiro|s[aã]o paulo'), at('chile', 'chile|santiago'), at('china', 'china|shanghai|beijing'),
    at('hong-kong', 'hong ?kong'), at('philippines', 'philippines|manila'), at('india', 'india|delhi|mumbai'), at('abu-dhabi', 'abu ?dhabi|uae'), at('thailand', 'thailand|bangkok|phuket'),
    // Not on the line, but not Miami either.
    at('elsewhere', 'ibiza|costa del sol|marbella|paraguay|bolivia|colombia|bogot|macau|vietnam|hanoi|ho chi minh|puerto rico|boat|beach hvar|spain|london|new york|los angeles|costa rica|guatemala|ecuador|dubai|romania|beach(?: club)?\\b(?<!south beach)|privilege|hawaii|malaysia'),
    { id: 'miami', match: `\\bultra\\b.{0,24}\\b(?:miami|music fest|umf|festival|live|20[012]\\d)|\\bumf\\b|\\bmiami\\b.{0,16}\\bultra\\b|ultra 20[012]\\d|\\bresistance\\b.{0,20}miami` },
  ],
};
