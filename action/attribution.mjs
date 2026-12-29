/** The last line of what the action opens. The address carries no parameter: it tells nobody which repository it was read in. */
export const ATTRIBUTION = '<sub>Opened by [ChangedOn public facts](https://github.com/changedon/changedon).</sub>';

/** An issue or a pull request with the attribution at its end, unless the workflow turned it off. */
export const signed = (text, { attribution }) => (attribution ? { ...text, body: `${text.body}\n\n${ATTRIBUTION}` } : text);
