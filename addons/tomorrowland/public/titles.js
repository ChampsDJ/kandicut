// What a video's title says: which edition, which year, who plays, and on which stage. Used to make sets.json, and for "Look for New Sets".
// Copied into the add-ons by sync.mjs. Change it here.

const ELSEWHERE = /\b(podcast|ultra ?(music|miami|europe|korea|japan)|coachella|creamfields|untold|parookaville|medusa|escape (halloween|psycho)|nocturnal|beyond wonderland|lollapalooza|amsterdam music|amf|ibiza|mysteryland|balaton|a state of trance|asot|ade|veld|electric zoo|movement|hard summer|red rocks|exit festival|airbeat|ushua[iï]a|sunburn|hellfest|rock werchter|sensation|defqon|arc festival|cercle|disney\w*)\b/i;
const NO_SET = /warm ?up|prediction|mixtape|mega ?mix|reaction|recap|vlog|trailer|after ?movie|drops? only|only drops|best (of|songs)|best festival|festival mix|mashup mix|tribute|\bai set|hype mix|remake|fl studio|playlist|fan.?made|concept|countdown|top \d+|interview|documentary|music mix|festival music|preview|pre.?party|road to|sped up|radio show|one world radio|relive|announcement|new songs|party mix|#shorts|karaoke|24\/7|camp ?edc|home ?set|bootleg mix|edm mix|dance mix|imaginary|asmr|bass boosted|not live|inspired|esports|minecraft|fortnite|roblox|\bgta\b|line.?up|explained|q&a|guide|\btour\b|day in|packing|outfits|hotel|police|news|\bpov\b|movie|compilation|adventure|round \d|live mix|mix (20)?\d\d|walk ?through|highlights|moments|opportunit|gadget|\bgear\b|walmart|\btools\b|essentials|\bkits?\b|starter pack|bag dump|\bsetup\b|contest|submission|owl radio|co-?hosted|girl math|cdj-?\d|storm trooper|remixes|popular songs|non-?stop|mash-?up (mix|pack|set)|christmas|new year|mejor m[uú]sica|future sound of egypt|\bfsoe\b|podcast|boiler room|travel|home-?defense|\bdeals?\b|dj mix|audio remix|fan ?made|throwback mix|club mix|best edm|closing ceremony|🔥|\bfull (day|show) (1|2|3|one|two)|partial/i;

/** Made-up mixes with big names in the title: "Kygo vs Meduza | Epic Live Performance". A channel with one of these has more. */
export const FAKE = /epic live (performance|set)|went viral|shook the world|mainstage (edm|festival|mix|energy)|big ?room (edm|mix|set)|powerful|[🔥⚡].*,.*,|▲ mix|tech(no| house)? mix\b|\bedm (live )?(set|mix) 20\d\d|psytrance jou/iu;

/** An edition's `match` has to be in the title. They're tried in order, so the main one, whose name is in all of them, goes last. */
export function readTitle(title, { editions, stages, names }, { channel = '', known = null } = {}) {
  const t = String(title).normalize('NFC').replace(/[\u200b-\u200f\ufeff]/g, '');
  if (NO_SET.test(t) || FAKE.test(t) || ELSEWHERE.test(t)) return null;
  const edition = editions.find((e) => new RegExp(e.match, 'i').test(t));
  if (!edition) return null;
  const years = new Set([...t.matchAll(/(?<!\d)(20[012]\d)(?!\d)/g)].map((m) => Number(m[1])));
  if (!years.size) for (const m of t.matchAll(/(?<!\d)\d\d?[./-]\d\d?[./-](\d\d)(?!\d)/g)) years.add(2000 + Number(m[1]));
  if (!years.size) { const m = new RegExp(`(?:${names})\\D{0,14}['’]?(\\d\\d)(?!\\d)`, 'i').exec(t); if (m) years.add(2000 + Number(m[1])); }
  if (years.size !== 1) return null;
  let artist = artistIn(t, edition, stages, names);
  // On an artist's own channel it's often only "Live at … 2024", or the name of a show: then it's the channel's.
  const owner = known && ownerOf(channel, known);
  if (owner && !partsOf(artist).some((k) => known.has(k) || k === artistKey(owner))) artist = owner;
  if (!artist) return null;
  const stage = Object.keys(stages).find((s) => new RegExp(`\\b(${stages[s]})\\b`, 'i').test(t)) || '';
  const weekend = /\b(?:we|w|weekend) ?([123])\b/i.exec(t)?.[1];
  return { edition: edition.id, year: [...years][0], artist, stage, weekend: weekend ? Number(weekend) : 0 };
}

const FILLER = /\b(official|full|complete|entire|live ?stream(ed)?|live|sets?|liveset|dj|video|videoclip|audio|only|hd|uhd|hq|4k|1080p|720p|2160p|60 ?fps|multi ?-?cam|mainstage|main stage|main|stage|closing|opening|show|performance|performs?|performing|concert|by|in|at|the|on|from|of|en|vivo|with|day|night|dia|día|sunset set|first|epic|minutes?|after ?party|uncut|festival|completo|cortes|sin|half|weekend|filed|dawn|sunrise|sunset|we ?\d?|w ?\d?|weekend|friday|saturday|sunday|fri|sat|sun|viernes|s[aá]bado|domingo|part|pt|recorded|rip|remastered|setlist|tracklist|cam|mix|crowd|front row|hour|\d+ ?(hours?|min(utes)?)|enhanced|incl\w*|new|ids?|january|february|march|april|may|june|july|august|september|october|november|december|feb|jan|nov|oct|dec|jun|jul|clip|wmv|debut|go ?pro|fullset|edit|download|unreleased|track|bassrush|massive|lost|footage|\d\/\d|pt\.? ?\d|awesome|crazy|insane|again|back|lvms|fontainebleau|closer|chantebise|ful|description|special guest)\b/gi;

// Names with a word in them that otherwise says nothing, or is a place.
const WHOLE = ['12th Planet', 'DJ Licious', 'Lost Frequencies', 'Lost Kings', 'Don Diablo', 'Steve Aoki', 'KREAM', 'Dimitri Vegas', 'DJ Snake', 'DJ Diesel', 'Ganja White Night', 'Of The Trees', 'Nora En Pure', 'Tale Of Us', 'Agents Of Time', 'Oscar and the Wolf', 'Ship Wrek', 'Louis The Child', 'Said The Sky', 'What So Not', 'Kill The Noise', 'Dab the Sky', 'Will Sparks', 'Lil Texas', 'Lil Jon', 'Party Favor', 'Audien', 'Sunday Scaries', 'Wax Motif', 'Fred again', 'Below Zero', 'Omdat Het Kan', 'Sub Zero Project', 'I Hate Models', 'Swedish House Mafia', 'Major Lazer', 'Mind Against', 'Miss Monique', 'Dom Dolla', 'Disco Lines', 'Good Times Ahead', 'Cirez D', 'Da Tweekaz', 'Third Party', 'The Chainsmokers', 'The Magician', 'The Martinez Brothers', 'The Glitch Mob', 'The Bloody Beetroots', 'Armand Van Helden', 'New World Punx', 'NEW ID', 'Boys Noize', 'Kill the Clowns', 'Seven Lions', 'Four Tet', 'Life In Color', 'Hot Since 82', 'Day Din', 'Night Lovell', 'Day N Vegas'];
const NOT_A_NAME = /^(360|my|summer|summer \+.*|the best hits|afro house|vibing with.*|marzo.*|lane|walk|0day ?mixes|hardstyle|house|techno|summer vibes|mini|best|edition|experience|anthems|hours|tennis|sky|my mind|waiting for|special gift|electro house|dannic presents.*|.* radio \d+|.*radio special|latin house|trace|the masquerade|fly with us|fuckoff|asteroid|bzars.*|.*fireworks.*|3 \+ .*|was .*|.*\bblog\b.*|hero|continuous|presents|my experience|special|songs?|records?|finale|embarkation|our story|times|dave|dirty|vip|dead space|candyland full|owl experience|night owl experience|virtual rave-?a-?thon|miked out.*|continuous mix|water spirit|we.?re back|was unreal.*|early walk.*|discovery project|cosmicmeadows? arena|mega-?mix|went on.*|i finally.*|cezary.*|galantis performing.*|x koncert.*|\d.*(에이티즈|hardstyle).*|l planaxis|the symphony.{0,2}|uplifting.*|firebeatz presents.*|pr lost.*|music will unite.*|insomnia x at.*|avicii marquee.*|david guetta full set w.*|blacklizt|35|we.?re|.*\/cn .*|hero \d|the night owl.*|electric anarchy.*|astrix- .*|frozen lotus|.*& more.*|.*\bfullset.*|\S*[ƧƎ].*|love|life|peace|unity)$/i;

function artistIn(t, edition, stages, names) {
  const kept = [];
  t = t.replace(/Ti\ufffdsto/gi, 'Tiësto').replace(/R\ufffdZ/g, 'RØZ').replace(/\bDonDiablo\b/gi, 'Don Diablo').replace(/\bTiesto\b/gi, 'Tiësto').replace(/\bNick Romero\b/gi, 'Nicky Romero').replace(/\bAlan Waker\b/gi, 'Alan Walker').replace(/\bPaul van Dyke\b/gi, 'Paul van Dyk').replace(/³/g, '').replace(/\bRiont Ten\b/gi, 'Riot Ten').replace(/\bGuiseppe Ottaviani\b/gi, 'Giuseppe Ottaviani').replace(/\bBenni Benassi\b/gi, 'Benny Benassi').replace(/\bSven Vaeth\b/gi, 'Sven Väth').replace(/\bArmin Van Buren\b/gi, 'Armin van Buuren').replace(/\bReiner Zonneveld\b/gi, 'Reinier Zonneveld').replace(/\bBLONDE:ISH\b/gi, 'BLOND:ISH').replace(/\bMartin Iken\b/gi, 'Martin Ikin').replace(/ at the Frozen Lotus/gi, '').replace(/\bAudiffried\b/gi, 'Audiffred').replace(/\bDr\.? P\b/gi, 'Doctor P').replace(/\bB2B2B\b/gi, '').replace(/\bDillion Francis\b/gi, 'Dillon Francis').replace(/\bExcison\b/gi, 'Excision').replace(/\bAllison Wonderland\b/gi, 'Alison Wonderland').replace(/\bSvden Death\b/gi, 'Svdden Death').replace(/\bGanja White Knight\b/gi, 'Ganja White Night').replace(/\bDublaodz\b/gi, 'Dubloadz').replace(/\bBarley Alive\b/gi, 'Barely Alive').replace(/\bMartín Solveig\b/gi, 'Martin Solveig').replace(/\ufffd/g, '');
  for (const w of WHOLE) t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${w}(?![\\p{L}\\p{N}])`, 'giu'), () => { kept.push(w); return String.fromCharCode(0xa000 + kept.length - 1); });
  const back = (s) => s.replace(/[\ua000-\ua0ff]/g, (c) => kept[c.charCodeAt(0) - 0xa000]);
  const places = 'lv|mx|(?:at )?(?:the )?basscon|(?:at )?(?:the )?factory 93|(?:at )?(?:the )?upside ?down house|kalliope(?: art car)?|freedom ?stage|q-?dance|las vegas|vegas|nevada|orlando|florida|tinker field|mexico city|m[eé]xico|cdmx|thailand|phuket|korea|incheon|seoul|china|shanghai|suzhou|japan|tokyo|chiba|uk|united kingdom|london|milton keynes( bowl)?|new york|nyc?|metlife stadium|citi field|puerto rico|san juan|los angeles|la|california|coliseum|bra[sz]il|s[aã]o paulo|itu|india|colombia|medell[ií]n|chicago|dallas|texas|belgium|boom|alpe d.?huez|france|winter|atlanta|georgia|usa|sphere|insomniac|united through music|around the world';
  const other = new RegExp(`\\b(${names}|electric daisy carnival|${places}|${Object.values(stages).join('|')})\\b`, 'gi');
  const clean = (s) => s.replace(/\((?!.*b2b)[^)]*\)|\[[^\]]*\]/gi, ' ').replace(other, ' ').replace(/(?<!\d)(20)?\d\d[./-]\d\d?[./-]\d{2,4}(?!\d)|(?<![\d\w])'?(20)?[012]\d(?![\d\w])/g, ' ').replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}|[\ufe0f"“”•*#_]/gu, ' ').replace(/\s+/g, ' ').trim();
  const parts = t.split(/\s*[|｜@⎮┃]\s*|\s+[-–—:]+\s*|\s*[:–—]\s+|\blive (?:at|from|in|on|@)\b|\b(?:at|from|en|in)\s+(?=.{0,14}(?:edc|electric|tomorrow))/i).map((p) => clean(p || ''));
  for (const p of parts) {
    const rest = p.replace(FILLER, ' ').replace(/[^\p{L}\p{N}]+/gu, '');
    if (back(rest).length < 2) continue;
    let name = p.replace(/^[\s\-–—|,.:&!]+|[\s\-–—|,.:&]+$/g, '');
    // "FULL SET Mossy live": what's at either end and says nothing goes.
    for (let was = ''; was !== name;) {
      was = name;
      const words = name.split(' ');
      const says = (w) => w.replace(FILLER, '').replace(/[^\p{L}\p{N}]+/gu, '') !== '' || /^(the|a)$/i.test(w);
      if (words.length > 1 && !says(words[0])) name = words.slice(1).join(' ');
      else if (words.length > 1 && (!says(words.at(-1)) || /^the$/i.test(words.at(-1)))) name = words.slice(0, -1).join(' ');
      name = name.replace(/^[\s\-–—|,.:&]+|[\s\-–—|,.:&]+$/g, '');
    }
    name = name.replace(/\s+(full (live )?set|live act|after party|sunrise set|sunset set|set part|part \d|for virtual|edclv\d*|live day|live special|pt\.? ?\d|vol\.? ?\d|full hybrid|half|present(s|ed)?$|back2back$|redux$|at the$).*$/i, '').replace(/ ~.*$| \d$| b2b$|（.*$| \+ opening.*$| daybreak$/i, '').replace(/^edcmx /i, '').replace(/\s+(\+ (live )?fireworks|live \+ fireworks|4k 60.?fps.*|360°?( live)?|no redemption|\/ no redemption|gud ?vibrations|skull machine|throwback|individual|q ?dance|on the stage.*|b3b|= europa|edc ?\d{4}|we ?\d?)$/i, '').replace(/^\(.*?\)\s*|^x (?=\S)/, '').replace(/[\s/~▲+-]+$/, '').trim();
    if (NOT_A_NAME.test(back(name)) || back(name).length < 2 || name.length > 60 || name.includes(',')) return '';
    // ALL CAPS is shouting, but "NERVO" and "REZZ" aren't.
    const known = name; name = back(name);
    if (name.length > 60) return '';
    return known === name && name.length > 7 && name === name.toUpperCase() && /\s/.test(name) ? name.toLowerCase().replace(/(^|[\s.&(-])\p{L}/gu, (c) => c.toUpperCase()).replace(/\bB2b\b/g, 'b2b') : name.replace(/\bB2B\b/gi, 'b2b');
  }
  return '';
}

/** Two editions in one year (January and December): the later one only if the title says so. `list`: that year's, in order. */
export function whichOf(list, title) {
  if (list.length < 2) return list[0];
  const month = list[1].year.split(' ')[1];
  const number = String(new Date(`${month} 1, 2000`).getMonth() + 1).padStart(2, '0');
  return new RegExp(`\\b${month.slice(0, 3)}|[/.-]${number}[/.-]|guangdong|zhuhai`, 'i').test(title) ? list[1] : list[0];
}

/** Two titles with the same artist. */
export const artistKey = (name) => String(name).replace(/³/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/&|\band\b/g, '').replace(/[^\p{L}\p{N}]+/gu, '');

/** Everybody who plays in it: "A b2b B", "B & A" and "A vs. B" are the same two. */
const SAME = { armhmr: ['armnhmr'], dirtphonics: ['dirtyphonics'], styles: ['darrenstyles'], btsm: ['blacktigersexmachine'], skullmachine: ['blacktigersexmachine', 'kaiwachi'], leveltronics: ['levelup', 'subtronics'], voyd: ['svddendeath'], kettema: ['kettama'], kx5: ['kaskade', 'deadmau5'], tnt: ['technoboy', 'tuneboy'], technoboyntuneboy: ['technoboy', 'tuneboy'], shaq: ['djdiesel'], shaqakadjdiesel: ['djdiesel'], shaqakdjdiesel: ['djdiesel'], tntakatechnoboyntuneboy: ['technoboy', 'tuneboy'], '3arelegends': ['3arelegend'] };
export const partsOf = (name) => [...new Set(String(name).replace(/(.)\s+(pres\.?|presents?)\s.*$/i, '$1').split(/\s+(?:b\db|vs\.?|x|and|λ|feat\.?|ft\.?|with)\s+|\s*[&+,/]\s*/i).map(artistKey).filter(Boolean).flatMap((k) => (Object.hasOwn(SAME, k) ? SAME[k] : [k])))].sort();

/** The artist whose own channel this is, or ''. `known`: artistKey → name. */
export const ownerName = (channel) => String(channel).replace(/VEVO$/, '').replace(/\s+-\s+Topic$/i, '').replace(/\s*\b(official|music|tv|channel)\b\s*/gi, ' ').trim();
export const ownerOf = (channel, known) => known.get(artistKey(ownerName(channel))) || '';

/** Among sets of one year, one of each artist, and another one only from another stage or weekend.
    First the ones that are the festival's or the artist's own (`own`), then the most watched. */
export function withoutDoubles(sets) {
  const kept = [];
  for (const s of [...sets].sort((a, b) => (b.own ? 1 : 0) - (a.own ? 1 : 0) || (b.views || 0) - (a.views || 0))) {
    const who = partsOf(s.artist);
    const twice = kept.some(({ w, whose }) => {
      if (w.id === s.id) return true;
      if (!who.some((k) => whose.includes(k))) return false;
      const apart = Math.abs(w.seconds - s.seconds);
      if ((s.weekend && w.weekend && s.weekend !== w.weekend) || (s.stage && w.stage && s.stage !== w.stage)) return apart === 0 && !(s.own && w.own);
      if (apart <= 3) return true; // the same recording, whatever its title says
      // "A presents B" is another show than A's own set, unless it's as good as equally long.
      const shows = (x) => /\spres(\.|ents?\b)/i.test(x.artist);
      return who.join() === whose.join() && (shows(s) === shows(w) || apart < s.seconds * (s.own && w.own ? 0.03 : 0.08));
    });
    if (!twice) kept.push({ w: s, whose: who });
  }
  return kept.map((k) => k.w).sort((a, b) => (b.views || 0) - (a.views || 0));
}

/** Did they play there? `lineup` is one edition's year of lineups.json: people name videos after festivals they never played. */
export function played(lineup, artist) {
  if (!lineup) return false;
  const names = Object.keys(lineup);
  const bare = (k) => k.replace(/^(dj|the)(?=.{3})/, '');
  const is = (k) => Object.hasOwn(lineup, k) || names.some((n) => bare(n) === bare(k) || (n.length > 5 && k.length > 5 && (n.startsWith(k) || k.startsWith(n))));
  const parts = partsOf(artist);
  return Object.hasOwn(lineup, artistKey(artist)) || (parts.length > 0 && parts.every(is)); // of a b2b, everybody
}
