// Coachella. It has bands, whose names can be anything, so they aren't read from a title: the line-up of that year is looked for in it.
const main = 'coachella stage|main ?stage';
export const RULES = {
  bands: true,
  first: 1999,
  names: 'coachella',
  stages: { 'Outdoor Theatre': 'outdoor (?:theat(?:re|er)|stage)', Sahara: 'sahara(?: tent| stage)?', Mojave: 'mojave(?: tent| stage)?', Gobi: 'gobi(?: tent| stage)?', Sonora: 'sonora(?: tent| stage)?', Yuma: 'yuma(?: tent| stage)?', Quasar: 'quasar(?: stage)?', 'Do LaB': 'do ?lab', 'Heineken House': 'heineken(?: house)?', 'Coachella Stage': main },
  editions: [{ id: 'coachella', match: 'coachella' }],
  no: /reaction|disaster|final part|remake|side ?show|episode|planning|who to see|\breacts?\b|party house|kroq|zenyara|vibes|afro house|recap|\breview|vlog|interview|podcast|documentary|trailer|after ?movie|preview|rehears|fan ?made|\bai\b|evolution|best of|highlights|moments|playlist|artist on artist|curated|minecraft|fortnite|roblox|\bpov\b|both week|how it happened|24\/7|warm ?up|soundcheck|camping|outfit|explained|ranking|worst|karaoke|lyrics|instrumental|\bcover(ed|s)?\b|concept|imaginary|simulation|\bpart(e|ial)?\b ?\d|\bpartial|pt\.? ?\d|\d ?\/ ?\d(?![\/\d])(?<!\d\d\/\d)|after ?party|get ready|behind the|remix pack|inspired|sample set|predict|megamix|mashup|compilation|guide|backstage|making of|tribute|\bnews\b|hologram explained|live stream (day|weekend)|snippet|teaser|\bep\.? ?\d|#shorts|stagecoach/i,
};
