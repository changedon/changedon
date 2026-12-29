// Finds the dated versions of web APIs a repository calls. Pure functions: no file, no network.
const LINE_MAX = 500;
const COMMENT = /^\s*(#|\/\/|\*|\/\*|--|<!--)/;

/** How each API is written with its version. A version held in a variable without a telling name is not read. */
const FORMS = [
	['github-rest-api', /X-GitHub-Api-Version\b[\s"'`\]:=>,)]{1,8}(\d{4}-\d\d-\d\d)\b/i],
	['github-rest-api', /\bGITHUB_(?:REST_)?API_VERSION["']?\s*(?::\s*\w+\s*)?[:=]\s*["'`]?(\d{4}-\d\d-\d\d)\b/i],
	['google-ads-api', /\bgoogleads\.googleapis\.com\/(v\d+)\b/],
	['google-ads-api', /\bgoogle\.ads\.googleads\.(v\d+)\b/i],
	['google-ads-api', /\bGoogle\\{1,2}Ads\\{1,2}GoogleAds\\{1,2}(V\d+)\b/],
	['google-ads-api', /\bGOOGLE_?ADS_(?:API_)?VERSION["']?\s*(?::\s*\w+\s*)?[:=]\s*["'`]?(v\d+)\b/i],
	['google-ads-api', /\bGoogleAdsClient\b.*\bversion\s*=\s*["'](v\d+)["']/]
];

/** The versions of dated APIs a file calls, each with its product and its line; a version said twice on a line counts once. A client library keeps a folder per version: its own files call nothing. */
export function apisIn(path, text) {
	const folders = path.toLowerCase().split('/').slice(0, -1);
	return text.split('\n').flatMap((line, index) => {
		if (line.length > LINE_MAX || COMMENT.test(line)) return [];
		const found = new Map();
		for (const [product, form] of FORMS) {
			const cycle = form.exec(line)?.[1].toLowerCase();
			if (cycle && !folders.includes(cycle)) found.set(`${product} ${cycle}`, { product, cycle, path, line: index + 1 });
		}
		return [...found.values()];
	});
}
