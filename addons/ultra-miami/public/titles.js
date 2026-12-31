// What a video's title says: which edition, which year, who plays, and on which stage. Used to make sets.json, and for "Look for New Sets".
// Copied into the add-ons by sync.mjs. Change it here.

const ELSEWHERE = /\b(podcast|ultra ?(music|miami|europe|korea|japan)|coachella|creamfields|untold|parookaville|medusa|escape (halloween|psycho)|nocturnal|beyond wonderland|lollapalooza|amsterdam music|amf|ibiza|mysteryland|balaton|a state of trance|asot|ade|veld|electric zoo|movement|hard summer|red rocks|exit festival|airbeat|ushua[iï]a|sunburn|hellfest|rock werchter|sensation|defqon|arc festival|cercle|disney\w*)\b/i;
const NO_SET = /warm ?up|prediction|mixtape|mega ?mix|reaction|recap|vlog|trailer|after ?movie|drops? only|only drops|best (of|songs)|best festival|festival mix|mashup mix|tribute|\bai set|hype mix|remake|fl studio|playlist|fan.?made|concept|countdown|top \d+|interview|documentary|music mix|festival music|preview|pre.?party|road to|sped up|radio show|one world radio|relive|announcement|new songs|party mix|#shorts|karaoke|24\/7|camp ?edc|home ?set|bootleg mix|edm mix|dance mix|imaginary|asmr|bass boosted|not live|inspired|esports|minecraft|fortnite|roblox|\bgta\b|line.?up|explained|q&a|guide|\btour\b|day in|packing|outfits|hotel|police|news|\bpov\b|movie|compilation|adventure|round \d|live mix|mix (20)?\d\d|walk ?through|highlights|moments|opportunit|gadget|\bgear\b|walmart|\btools\b|essentials|\bkits?\b|starter pack|bag dump|\bsetup\b|contest|submission|owl radio|co-?hosted|girl math|cdj-?\d|storm trooper|remixes|popular songs|non-?stop|mash-?up (mix|pack|set)|christmas|new year|mejor m[uú]sica|future sound of egypt|\bfsoe\b|podcast|boiler room|travel|home-?defense|\bdeals?\b|dj mix|audio remix|fan ?made|throwback mix|club mix|best edm|closing ceremony|🔥|\bfull (day|show) (1|2|3|one|two)|partial/i;

/** Made-up mixes with big names in the title: "Kygo vs Meduza | Epic Live Performance". A channel with one of these has more. */
export const FAKE = /epic live (performance|set)|went viral|shook the world|mainstage (edm|festival|mix|energy)|big ?room (edm|mix|set)|powerful|[🔥⚡].*,.*,|▲ mix|tech(no| house)? mix\b|\bedm (live )?(set|mix) 20\d\d|psytrance jou/iu;

/** An edition's `match` has to be in the title. They're tried in order, so the main one, whose name is in all of them, goes last. */
export function readTitle(title, rules, { channel = '', known = null, lineups = null } = {}) {
  const t = String(title).normalize('NFC').replace(/[\u200b-\u200f\ufeff]/g, '');
  if (rules.bands) return readBand(t, rules, { channel, lineups });
  if (rules.front) return readFront(t, rules);
  const { editions, stages, names } = rules;
  // `here`: words that are elsewhere or no set for the others, but belong to this festival.
  const other = rules.here ? t.replace(rules.here, ' ') : t;
  if (NO_SET.test(other) || FAKE.test(other) || ELSEWHERE.test(other) || rules.no?.test(t)) return null;
  const edition = editions.find((e) => new RegExp(e.match, 'i').test(t));
  if (!edition) return null;
  const years = new Set([...t.matchAll(/(?<!\d)(20[012]\d)(?!\d)/g)].map((m) => Number(m[1])));
  if (!years.size) for (const m of t.matchAll(/(?<!\d)\d\d?[./-]\d\d?[./-](\d\d)(?!\d)/g)) years.add(2000 + Number(m[1]));
  if (!years.size) { const m = new RegExp(`(?:${names})\\D{0,14}['’]?(\\d\\d)(?!\\d)`, 'i').exec(t); if (m) years.add(2000 + Number(m[1])); }
  if (years.size !== 1) return null;
  let artist = artistIn(t, edition, stages, names, rules.places);
  // On an artist's own channel it's often only "Live at … 2024", or the name of a show: then it's the channel's.
  const owner = known && ownerOf(channel, known);
  if (owner && !partsOf(artist).some((k) => known.has(k) || k === artistKey(owner))) artist = owner;
  if (!artist) return null;
  const stage = Object.keys(stages).find((s) => new RegExp(`\\b(${stages[s]})\\b`, 'i').test(t)) || '';
  const weekend = /\b(?:we|w|weekend) ?([123])\b/i.exec(t)?.[1];
  return { edition: edition.id, year: [...years][0], artist, stage, weekend: weekend ? Number(weekend) : 0 };
}

/** readTitle() for a channel that always writes "Who @ Where": whoever is in front. What's in brackets there is what kind of set it was. */
function readFront(t, { editions, stages, front, no }) {
  const m = front.exec(t);
  if (!m || no.test(t)) return null;
  const edition = editions.find((e) => new RegExp(e.match, 'i').test(t));
  const years = new Set([...t.slice(m[1].length).matchAll(/(?<!\d)(20[012]\d)(?!\d)/g)].map((x) => Number(x[1]))); // "NRG2000" is somebody
  if (!edition || years.size !== 1) return null;
  const part = /\bpart ?(\d)|(?:^|\s)(\d) ?\/ ?\d|\s(\d) \d(?=\d{3,4}p)/i.exec(t);
  const kind = Object.keys(stages).find((s) => new RegExp(`\\b(?:${stages[s]})\\b`, 'i').test(t)) || (part ? `Part ${part[1] || part[2] || part[3]}` : '');
  let who = m[1].replace(/\([^)]*\)?|\[[^\]]*\]?/g, ' ').replace(/\b(?:full|live|dj|classics?|liveset|set|hd|exclusive|hardtrance|anjunabeats|bonzai|special)(?=\s|$)/gi, (w, at, all) => (/^(full|live|hd|exclusive|liveset)$/i.test(w) || !all.slice(at).replace(/\b(full|live|dj|classics?|liveset|set|hd|special|hardtrance|anjunabeats|bonzai)\b/gi, '').trim() ? ' ' : w)).replace(/\+ intro.*$|\b\d{4} ?- ?\d{4}\b.*$/i, '').replace(/\s+/g, ' ').replace(/^[\s\-–:]+|[\s\-–:]+$/g, '');
  if (who.length < 2 || who.length > 70) return null;
  if (who.length > 7 && who === who.toUpperCase() && /\s/.test(who)) who = who.toLowerCase().replace(/(^|[\s.&(-])\p{L}/gu, (c) => c.toUpperCase());
  return { edition: edition.id, year: [...years][0], artist: who.replace(/\bb2b\b/gi, 'b2b'), stage: kind, weekend: 0 };
}

const FILLER = /\b(official|full|complete|entire|live ?stream(ed)?|live|sets?|liveset|dj|video|videoclip|audio|only|hd|uhd|hq|4k|1080p|720p|2160p|60 ?fps|multi ?-?cam|mainstage|main stage|main|stage|closing|opening|show|performance|performs?|performing|concert|by|in|at|the|on|from|of|en|vivo|with|day|night|dia|día|sunset set|first|epic|minutes?|after ?party|uncut|festival|completo|cortes|sin|half|weekend|filed|dawn|sunrise|sunset|we ?\d?|w ?\d?|weekend|friday|saturday|sunday|fri|sat|sun|viernes|s[aá]bado|domingo|part|pt|recorded|rip|remastered|setlist|tracklist|cam|mix|crowd|front row|hour|\d+ ?(hours?|min(utes)?)|enhanced|incl\w*|new|ids?|january|february|march|april|may|june|july|august|september|october|november|december|feb|jan|nov|oct|dec|jun|jul|clip|wmv|debut|go ?pro|fullset|edit|download|unreleased|track|bassrush|massive|lost|footage|\d\/\d|pt\.? ?\d|awesome|crazy|insane|again|back|lvms|fontainebleau|closer|chantebise|ful|description|special guest)\b/gi;

// Names with a word in them that otherwise says nothing, or is a place.
const WHOLE = ['12th Planet', 'DJ Licious', 'Lost Frequencies', 'Lost Kings', 'Don Diablo', 'Steve Aoki', 'KREAM', 'Dimitri Vegas', 'DJ Snake', 'DJ Diesel', 'Ganja White Night', 'Of The Trees', 'Nora En Pure', 'Tale Of Us', 'Agents Of Time', 'Oscar and the Wolf', 'Ship Wrek', 'Louis The Child', 'Said The Sky', 'What So Not', 'Kill The Noise', 'Dab the Sky', 'Will Sparks', 'Lil Texas', 'Lil Jon', 'Party Favor', 'Audien', 'Sunday Scaries', 'Wax Motif', 'Fred again', 'Below Zero', 'Omdat Het Kan', 'Sub Zero Project', 'I Hate Models', 'Swedish House Mafia', 'Major Lazer', 'Mind Against', 'Miss Monique', 'Dom Dolla', 'Disco Lines', 'Good Times Ahead', 'Cirez D', 'Da Tweekaz', 'Third Party', 'The Chainsmokers', 'The Magician', 'The Martinez Brothers', 'The Glitch Mob', 'The Bloody Beetroots', 'Armand Van Helden', 'New World Punx', 'NEW ID', 'Boys Noize', 'Kill the Clowns', 'Seven Lions', 'Four Tet', 'Life In Color', 'Hot Since 82', 'Day Din', 'Night Lovell', 'Day N Vegas', 'W&W', 'Virtual Self'];
const NOT_A_NAME = /^(360|my|summer|summer \+.*|the best hits|afro house|vibing with.*|marzo.*|lane|walk|0day ?mixes|hardstyle|house|techno|summer vibes|mini|best|edition|experience|anthems|hours|tennis|sky|my mind|waiting for|special gift|electro house|dannic presents.*|.* radio \d+|.*radio special|latin house|trace|the masquerade|fly with us|fuckoff|asteroid|bzars.*|.*fireworks.*|3 \+ .*|was .*|.*\bblog\b.*|hero|continuous|presents|my experience|special|songs?|records?|finale|embarkation|our story|times|dave|dirty|vip|dead space|candyland full|owl experience|night owl experience|virtual rave-?a-?thon|miked out.*|continuous mix|water spirit|we.?re back|was unreal.*|early walk.*|discovery project|cosmicmeadows? arena|mega-?mix|went on.*|i finally.*|cezary.*|galantis performing.*|x koncert.*|\d.*(에이티즈|hardstyle).*|l planaxis|the symphony.{0,2}|uplifting.*|firebeatz presents.*|pr lost.*|music will unite.*|insomnia x at.*|avicii marquee.*|david guetta full set w.*|blacklizt|35|we.?re|.*\/cn .*|hero \d|the night owl.*|electric anarchy.*|astrix- .*|frozen lotus|.*& more.*|.*\bfullset.*|\S*[ƧƎ].*|love|life|peace|unity)$/i;

function artistIn(t, edition, stages, names, more) {
  const kept = [];
  t = t.replace(/W＆W/g, 'W&W').replace(/per[úÚ]/gi, 'Peru').replace(/m[éÉ]xico/gi, 'Mexico').replace(/¥ØU\$UK€ ¥UK1MAT\$U/gi, 'Yousuke Yukimatsu').replace(/Ti\ufffdsto/gi, 'Tiësto').replace(/R\ufffdZ/g, 'RØZ').replace(/\bDonDiablo\b/gi, 'Don Diablo').replace(/\bTiesto\b/gi, 'Tiësto').replace(/\bNick Romero\b/gi, 'Nicky Romero').replace(/\bAlan Waker\b/gi, 'Alan Walker').replace(/\bPaul van Dyke\b/gi, 'Paul van Dyk').replace(/³/g, '').replace(/\bRiont Ten\b/gi, 'Riot Ten').replace(/\bGuiseppe Ottaviani\b/gi, 'Giuseppe Ottaviani').replace(/\bBenni Benassi\b/gi, 'Benny Benassi').replace(/\bSven Vaeth\b/gi, 'Sven Väth').replace(/\bArmin Van Buren\b/gi, 'Armin van Buuren').replace(/\bReiner Zonneveld\b/gi, 'Reinier Zonneveld').replace(/\bBLONDE:ISH\b/gi, 'BLOND:ISH').replace(/\bMartin Iken\b/gi, 'Martin Ikin').replace(/ at the Frozen Lotus/gi, '').replace(/\bAudiffried\b/gi, 'Audiffred').replace(/\bDr\.? P\b/gi, 'Doctor P').replace(/\bB2B2B\b/gi, '').replace(/\bDillion Francis\b/gi, 'Dillon Francis').replace(/\bExcison\b/gi, 'Excision').replace(/\bAllison Wonderland\b/gi, 'Alison Wonderland').replace(/\bSvden Death\b/gi, 'Svdden Death').replace(/\bGanja White Knight\b/gi, 'Ganja White Night').replace(/\bDublaodz\b/gi, 'Dubloadz').replace(/\bBarley Alive\b/gi, 'Barely Alive').replace(/\bMartín Solveig\b/gi, 'Martin Solveig').replace(/\ufffd/g, '');
  for (const w of WHOLE) t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${w}(?![\\p{L}\\p{N}])`, 'giu'), () => { kept.push(w); return String.fromCharCode(0xa000 + kept.length - 1); });
  const back = (s) => s.replace(/[\ua000-\ua0ff]/g, (c) => kept[c.charCodeAt(0) - 0xa000]);
  const places = 'lv|mx|(?:at )?(?:the )?basscon|(?:at )?(?:the )?factory 93|(?:at )?(?:the )?upside ?down house|kalliope(?: art car)?|freedom ?stage|q-?dance|las vegas|vegas|nevada|orlando|florida|tinker field|mexico city|m[eé]xico|cdmx|thailand|phuket|korea|incheon|seoul|china|shanghai|suzhou|japan|tokyo|chiba|uk|united kingdom|london|milton keynes( bowl)?|new york|nyc?|metlife stadium|citi field|puerto rico|san juan|los angeles|la|california|coliseum|bra[sz]il|s[aã]o paulo|itu|india|colombia|medell[ií]n|chicago|dallas|texas|belgium|boom|alpe d.?huez|france|winter|atlanta|georgia|usa|sphere|insomniac|united through music|around the world';
  const other = new RegExp(`\\b(${names}|electric daisy carnival|${more ? `${more}|` : ''}${places}|${Object.values(stages).join('|')})\\b`, 'gi');
  const clean = (s) => s.replace(/\((?!.*b2b)[^)]*\)|\[[^\]]*\]/gi, ' ').replace(other, ' ').replace(/(?<!\d)(20)?\d\d[./-]\d\d?[./-]\d{2,4}(?!\d)|(?<![\d\w])'?(20)?[012]\d(?![\d\w])/g, ' ').replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}|[\ufe0f"“”•*#_]/gu, ' ').replace(/\s+/g, ' ').trim();
  const parts = t.split(/\s*[|｜@⎮┃]\s*|\s+[-–—:]+\s*|\s*[:–—]\s+|\blive (?:at|from|in|on|@)\b|\b(?:at|from|en|in)\s+(?=.{0,14}(?:edc|electric|tomorrow|ultra|resistance))/i).map((p) => clean(p || ''));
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
export const artistKey = (name) => String(name).replace(/³/g, '').replace(/[$¥€]/g, (c) => ({ $: 's', '¥': 'y', '€': 'e' })[c]).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/&|\band\b/g, '').replace(/[^\p{L}\p{N}]+/gu, '');

/** Everybody who plays in it: "A b2b B", "B & A" and "A vs. B" are the same two. */
const SAME = { armhmr: ['armnhmr'], dirtphonics: ['dirtyphonics'], styles: ['darrenstyles'], btsm: ['blacktigersexmachine'], skullmachine: ['blacktigersexmachine', 'kaiwachi'], leveltronics: ['levelup', 'subtronics'], voyd: ['svddendeath'], kettema: ['kettama'], kx5: ['kaskade', 'deadmau5'], tnt: ['technoboy', 'tuneboy'], technoboyntuneboy: ['technoboy', 'tuneboy'], shaq: ['djdiesel'], shaqakadjdiesel: ['djdiesel'], shaqakdjdiesel: ['djdiesel'], tntakatechnoboyntuneboy: ['technoboy', 'tuneboy'], '3arelegends': ['3arelegend'] };
export const partsOf = (name) => [...new Set(String(name).replace(/\bW ?& ?W\b/gi, 'WW').replace(/(.)\s+(pres\.?|presents?)\s.*$/i, '$1').split(/\s+(?:b\db|vs\.?|x|and|λ|feat\.?|ft\.?|with)\s+|\s*[&+,/]\s*/i).map(artistKey).filter(Boolean).flatMap((k) => (Object.hasOwn(SAME, k) ? SAME[k] : [k])))].sort();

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

const bare = (k) => k.replace(/^the(?=.{3})/, '');
// Names that are also words: only at the start, after a sign, or right before the festival.
const WORDS = /^(air|cake|muse|south|ash|tool|future|spoon|live|bis|lamb|plaid|elbow|blur|gomez|kinky|oasis|beck|moby|love|low|hot|sleep|friends|girls|boy|the bug|jungle|health|hole|yes|suede|pulp|ride|savages|kiss|war|bonobo|glass|tennis|breakfast|justice|warpaint|local|foals|run|foxes|haim|poor|battles|islands|swans|magic|festival|usa|mix|show|sunday|raw|gary|lany|nina|sofi|sky|dawn|big|best|gold|dub|tents?|sound|cut|copy)$/;

const BETWEEN = /^(x|vs|b2b|λ|ʌ)$/;

/** Whoever of a line-up (artistKey → name) a title names, in its order. "JAY Z", "Jay-Z" and "JAYZ" are all the same one. */
export function namesIn(title, lineup) {
  const byKey = new Map(Object.entries(lineup).flatMap(([k, n]) => [[bare(k), n], [n.split(/\s+/).map(artistKey).filter((w, i) => !i || !BETWEEN.test(w)).join(''), n], [k, n]]).filter(([k]) => k.length > 1));
  const words = [...String(title).normalize('NFC').matchAll(/[\p{L}\p{N}\p{M}$€¥!'’.]+/gu)].map((m) => ({ k: artistKey(m[0]), at: m.index, end: m.index + m[0].length }));
  const found = [];
  for (let i = 0; i < words.length;) {
    let hit = null;
    for (let n = Math.min(9, words.length - i); n && !hit; n -= 1) {
      const some = words.slice(i, i + n).map((w) => w.k);
      if (!some[0] || BETWEEN.test(some[0]) || BETWEEN.test(some.at(-1))) continue;
      // "Porter Robinson x Madeon" is "Porter Robinson & Madeon", and "The 1975's set" is The 1975's.
      const k = [some.join(''), some.filter((w) => !BETWEEN.test(w)).join(''), /['’]s$/i.test(title.slice(0, words[i + n - 1].end)) ? some.join('').slice(0, -1) : ''].find((x) => byKey.has(x));
      if (!k) continue;
      const before = title.slice(0, words[i].at).trimEnd(), after = title.slice(words[i + n - 1].end);
      if (n === 1 && WORDS.test(k) && !(!before || /[-–—|:([,"/]$/.test(before)) && !/^\W*(live|@|at|coachella)/i.test(after)) continue;
      hit = { name: byKey.get(k), at: words[i].at, end: words[i + n - 1].end, n };
    }
    if (hit) { if (!found.some((f) => f.name === hit.name)) found.push(hit); i += hit.n; } else i += 1;
  }
  return found;
}

/** readTitle() for a festival with bands. `lineups`: year → artistKey → name. A title without a year counts if they only played there once. */
function readBand(t, rules, { channel, lineups }) {
  if (rules.no.test(t) || ELSEWHERE_TOO.test(t)) return null;
  const edition = rules.editions.find((e) => new RegExp(e.match, 'i').test(t));
  if (!edition || !lineups) return null;
  const years = new Set([...t.matchAll(/(?<!\d)(199\d|20[012]\d)(?!\d)/g)].map((m) => Number(m[1])));
  if (!years.size) for (const m of t.matchAll(/(?<!\d)\d\d?[./-]\d\d?[./-](\d\d)(?!\d)/g)) years.add((m[1] > '90' ? 1900 : 2000) + Number(m[1]));
  if (!years.size) { const m = /coachella\D{0,16}['’‘](\d\d)(?!\d)/i.exec(t); if (m) years.add((m[1] > '90' ? 1900 : 2000) + Number(m[1])); }
  if (years.size > 1) return null;
  // The stages' names go first: "Sahara" is one, not a band. So does the festival's.
  const stage = Object.keys(rules.stages).find((s) => new RegExp(`\\b(${rules.stages[s]})\\b`, 'i').test(t)) || '';
  const rest = t.replace(new RegExp(`\\b(${Object.values(rules.stages).join('|')})\\b`, 'gi'), ' | ');
  const who = (year) => {
    const lineup = lineups[year] || {};
    const all = namesIn(rest, lineup);
    if (!all.length) { const own = Object.keys(lineup).find((k) => k.length > 3 && bare(k) === bare(artistKey(ownerName(channel)))); return own && /^\W*(live|full|coachella)\b/i.test(rest) ? lineup[own] : ''; }
    if (all.length > 3 && /,.*,/.test(rest)) return '';
    // "This one, that one" or "this / that" is somebody's day, not a set.
    if (all.slice(1).some((x, i) => /^\s*[,/]\s*$/.test(rest.slice(all[i].end, x.at)))) return '';
    let name = all[0].name;
    for (let i = 1; i < all.length && /^\s*(b\db|x|&|and|\+|vs\.?)\s*$/i.test(rest.slice(all[i - 1].end, all[i].at)); i += 1) name += ` b2b ${all[i].name}`;
    return name;
  };
  const played = years.size ? [...years] : Object.keys(lineups).filter((y) => namesIn(rest, lineups[y]).length);
  const artist = played.length === 1 ? who(played[0]) : '';
  if (!artist) return null;
  const weekend = /\b(?:we|w|wk|wknd|week|weekend) ?#?(?:([12])\b|(one|two)\b)/i.exec(t);
  return { edition: edition.id, year: Number(played[0]), artist, stage, weekend: weekend ? Number(weekend[1]) || (/one/i.test(weekend[2]) ? 1 : 2) : 0 };
}
const ELSEWHERE_TOO = new RegExp(ELSEWHERE.source.replace('|coachella', '').replace('|movement', '').replace('|ade', ''), 'i');
