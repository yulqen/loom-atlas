// Parser for Loom's stable-ID inline links: [[blk_…|Readable label]].
// Malformed or incomplete links remain literal text rather than losing user content.

export type InlineSegment =
	| { readonly type: "text"; readonly text: string; readonly start: number }
	| {
			readonly type: "link";
			readonly blockId: string;
			readonly label: string;
			readonly raw: string;
			readonly start: number;
	  };

const BLOCK_ID = /^[a-zA-Z0-9_-]+$/;
const ESCAPABLE = new Set(["\\", "[", "]", "|"]);

type ParsedLink = { blockId: string; label: string; raw: string; end: number };

function parseLinkAt(text: string, start: number): ParsedLink | undefined {
	let index = start + 2;
	let blockId = "";
	while (index < text.length) {
		const char = text[index]!;
		if (char === "\\" && index + 1 < text.length && ESCAPABLE.has(text[index + 1]!)) {
			blockId += text[index + 1]!;
			index += 2;
			continue;
		}
		if (char === "|") break;
		if (char === "[" || text.startsWith("]]", index)) return undefined;
		blockId += char;
		index += 1;
	}
	if (index >= text.length || text[index] !== "|" || !BLOCK_ID.test(blockId)) return undefined;
	index += 1;

	let label = "";
	while (index < text.length) {
		const char = text[index]!;
		if (char === "\\" && index + 1 < text.length && ESCAPABLE.has(text[index + 1]!)) {
			label += text[index + 1]!;
			index += 2;
			continue;
		}
		if (char === "[") return undefined;
		if (text.startsWith("]]", index)) {
			if (label.trim() === "") return undefined;
			return { blockId, label, raw: text.slice(start, index + 2), end: index + 2 };
		}
		label += char;
		index += 1;
	}
	return undefined;
}

export function parseInlineLinks(text: string): InlineSegment[] {
	const segments: InlineSegment[] = [];
	let plain = "";
	let plainStart = 0;
	let index = 0;
	const flush = () => {
		if (plain === "") return;
		segments.push({ type: "text", text: plain, start: plainStart });
		plain = "";
	};
	while (index < text.length) {
		const char = text[index]!;
		if (char === "\\" && index + 1 < text.length && ESCAPABLE.has(text[index + 1]!)) {
			plain += text[index + 1]!;
			index += 2;
			continue;
		}
		if (text.startsWith("[[", index)) {
			const parsed = parseLinkAt(text, index);
			if (parsed) {
				flush();
				segments.push({
					type: "link",
					blockId: parsed.blockId,
					label: parsed.label,
					raw: parsed.raw,
					start: index,
				});
				index = parsed.end;
				plainStart = index;
				continue;
			}
		}
		if (plain === "") plainStart = index;
		plain += char;
		index += 1;
	}
	flush();
	return segments;
}

export function stringifyInlineLink(blockId: string, label: string): string {
	if (!BLOCK_ID.test(blockId)) throw new Error(`Invalid Loom block ID: ${blockId}`);
	if (label.trim() === "") throw new Error("An inline link needs a nonempty label");
	const escaped = label.replace(/([\\|[\]])/g, "\\$1");
	return `[[${blockId}|${escaped}]]`;
}

export function inlineLinkTargets(text: string): string[] {
	const targets = new Set<string>();
	for (const segment of parseInlineLinks(text)) {
		if (segment.type === "link") targets.add(segment.blockId);
	}
	return [...targets];
}

/** An unfinished [[query immediately before the caret, not a completed link. */
export function inlineLinkDraftAt(text: string, caret: number): { start: number; query: string } | undefined {
	if (caret < 2 || caret > text.length) return undefined;
	const start = text.lastIndexOf("[[", caret - 2);
	if (start < 0) return undefined;
	let slashes = 0;
	for (let index = start - 1; index >= 0 && text[index] === "\\"; index--) slashes++;
	if (slashes % 2 === 1) return undefined;
	if (parseInlineLinks(text).some((segment) => segment.type === "link" && segment.start === start)) return undefined;
	const query = text.slice(start + 2, caret);
	if (query.includes("]]") || query.includes("\n") || query.includes("|")) return undefined;
	return { start, query };
}
