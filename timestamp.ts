/** A Loom timestamp as the reader's locale date and time. The optional zone is for deterministic tests. */
export function formatTimestamp(milliseconds: number, locale?: string, timeZone?: string): string {
	return new Intl.DateTimeFormat(locale, {
		dateStyle: "medium",
		timeStyle: "short",
		...(timeZone === undefined ? {} : { timeZone }),
	}).format(new Date(milliseconds));
}
