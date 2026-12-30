// Conversion between the explorer's form-friendly draft and the stored wire shapes. Kept pure so restoration and
// normalization can be tested without a browser.
import type { Static } from "@earendil-works/pi-roam/v1";
import type { Rect } from "./card-geometry.ts";
import type { AtlasFilters, BlockQuery, SavedCard, SavedView } from "./contract.ts";
import { normalizeFilters, normalizeTag } from "./filters.ts";

export type ExplorerDraft = {
	readonly query: string;
	readonly space: string;
	readonly kind: string;
	readonly tagsText: string;
	readonly relation: string;
	/** Narrows a search for questions; saved views don't keep it. */
	readonly status: "" | "open" | "answered";
	readonly depth: 1 | 2;
	readonly expanded: boolean;
};

export const EMPTY_EXPLORER: ExplorerDraft = {
	query: "",
	space: "",
	kind: "",
	tagsText: "",
	relation: "",
	status: "",
	depth: 1,
	expanded: false,
};

export function filtersOfDraft(draft: ExplorerDraft): Static<typeof AtlasFilters> {
	return normalizeFilters({
		query: draft.query,
		space: draft.space,
		kind: draft.kind,
		relation: draft.relation,
		tags: parseTags(draft.tagsText),
	});
}

export function searchOfDraft(draft: ExplorerDraft): Static<typeof BlockQuery> {
	const filters = filtersOfDraft(draft);
	return {
		...(filters.query === undefined ? {} : { query: filters.query }),
		...(filters.space === undefined ? {} : { space: filters.space }),
		...(filters.kind === undefined ? {} : { kind: filters.kind }),
		...(filters.tags.length === 0 ? {} : { tags: filters.tags }),
		...(filters.kind === "question" && draft.status !== "" ? { status: draft.status } : {}),
		limit: 20,
	};
}

export function draftFromView(view: Static<typeof SavedView>): ExplorerDraft {
	return {
		query: view.filters.query ?? "",
		space: view.filters.space ?? "",
		kind: view.filters.kind ?? "",
		tagsText: view.filters.tags.join(", "),
		relation: view.filters.relation ?? "",
		status: "",
		depth: view.depth,
		expanded: view.expanded,
	};
}

export function clearFilters(draft: ExplorerDraft): ExplorerDraft {
	return { ...draft, query: "", space: "", kind: "", tagsText: "", relation: "", status: "" };
}

export function cardsOfRects(rects: Readonly<Record<string, Rect>>): Static<typeof SavedCard>[] {
	return Object.entries(rects).map(([blockId, rect]) => ({ blockId, ...rect }));
}

export function rectsOfCards(cards: readonly Static<typeof SavedCard>[]): Record<string, Rect> {
	const rects: Record<string, Rect> = Object.create(null) as Record<string, Rect>;
	for (const { blockId, x, y, w, h } of cards) rects[blockId] = { x, y, w, h };
	return rects;
}

export function invalidTagOf(text: string): string | undefined {
	for (const tag of parseTags(text)) {
		if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(normalizeTag(tag))) return tag;
	}
	return undefined;
}

export function parseTags(text: string): string[] {
	return [
		...new Set(
			text
				.split(/[,;]/)
				.map((tag) => tag.trim())
				.filter((tag) => tag !== ""),
		),
	];
}

type BlockText = { readonly title: string; readonly body: string };

export function blockTitle(block: BlockText, untitled = ""): string {
	return block.title.trim() || block.body.trim().split(/\r?\n/, 1)[0]?.trim() || untitled;
}

/** The first line is a display fallback, not a separate title unless explicitly edited. */
export function titleForSave(original: BlockText | undefined, draft: string): string {
	return original && draft === blockTitle(original) ? original.title : draft;
}
