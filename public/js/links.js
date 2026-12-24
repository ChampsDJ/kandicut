// Where a problem is reported: an email, because not everyone has a GitHub account. Shared by the window and the page.
export const REPORT_TO = 'webdev@champsentertainment.com';
export const reportLink = (version) => `mailto:${REPORT_TO}?subject=${encodeURIComponent(`KandiCUT ${version}: Problem Report`)}`;
