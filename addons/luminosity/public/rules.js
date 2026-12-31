// Luminosity. Its own channel has nearly everything, always written the same way: "Will Rees [FULL SET] @ Luminosity Beach Festival 23-06-2017".
export const RULES = {
  names: 'luminosity|lbf ?\\d*',
  front: /^(.*?)(?:\s*@\s*|\s+-?\s*live (?:at|from)(?: the)?\s+|\s+-\s+)(?=(?:the |after ?party )?(?:luminosity|this is trance|infinity|amsterdam dance event))/i,
  no: /\bplaying\b|new years?|after ?movie|trailer|teaser|\bmix\b|recap|podcast|interview|\btrack|closing track|presents: |pure trance 15/i,
  stages: { 'Infinity Stage': 'infinity stage', 'After Party': 'after ?party', 'Producer Set': 'producers? (?:set|special)', Classics: 'classics?(?: (?:set|special))?', 'In Search of Sunrise': 'isos(?: set)?|in search of sunrise', 'Rave Set': 'rave set', 'Vinyl Set': 'vinyl(?: only)?(?: set)?', 'Album Special': 'album[^)\\]]*(?:special|set)' },
  editions: [
    { id: 'gathering', match: 'trance gathering' },
    { id: 'beach', match: 'beach festival|#?lbf ?\\d\\d' },
    { id: 'ade', match: '\\bade\\b|amsterdam dance event|this is trance! 19-10' },
  ],
};
