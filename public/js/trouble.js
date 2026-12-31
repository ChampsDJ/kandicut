// What streamlink and yt-dlp say when something is wrong, in fewer words, and whether a newer one may help. Shared by the page and the server.

// The site changed something, and the tool doesn't understand it anymore. A video that's private or gone, a wrong link or no internet isn't that.
const OUTDATED = /please report this issue|latest version|validat(e|ing|ion)|access token|integrity|persistedquery|unable to (extract|parse|decode)|could not (extract|parse)|signature|nsig|player response|requested format is not available|(error|status)[ :]*(400|401|403|410)\b|\b(400|401|403|410) client error/i;
const NOT_THERE = /private|members.only|removed|terminated|not available in your|copyright|age.restricted|confirm your age|sub(scriber)?s?.only/i;
const BREAK = /try again later|rate.?limit|too many requests|\b429\b|confirm (that )?you.{0,3}re not a (bot|robot)/i;
const NO_ANSWER = /getaddrinfo|name ?resolution|max retries|timed? ?out|connection ?(error|aborted|refused|reset)|unreachable|failed to resolve/i;

/** Would a newer streamlink or yt-dlp help with this? */
export const looksOutdated = (text) => OUTDATED.test(text) && !NOT_THERE.test(text);

/** The last error in what a tool said: { text, fix }, or null. */
export function troubleIn(text) {
  const lines = String(text).split(/\r?\n/);
  const at = lines.findLastIndex((l) => /^(\[[\w.]+\]\[error\]|error:|Traceback \(most recent)/i.test(l));
  if (at < 0) return null;
  const line = lines[at];
  if (line.startsWith('Traceback')) return { text: 'it stopped with an error of its own', fix: true };
  const said = line.replace(/^(\[[\w.]+\]\[error\]|error:)\s*/i, '');
  if (BREAK.test(said)) return { text: 'the site wants a break from this internet connection', fix: false };
  if (NO_ANSWER.test(said) && !looksOutdated(said)) return { text: 'no internet, or the site gives no answer', fix: false };
  const short = said.replace(/^\[[^\]]+\]\s*/, '').replace(/[;.]? please report this issue.*$/i, '').replace(/https?:\/\/([^/\s'"?]+)[^\s'"]*/gi, '$1').trim().replace(/[.:]+$/, '');
  return { text: short.length > 200 ? `${short.slice(0, 199)}…` : short || 'an error it didn\'t explain', fix: looksOutdated(said) };
}
