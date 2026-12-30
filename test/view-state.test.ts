import assert from "node:assert/strict";
import { it } from "node:test";
import type { Static } from "@earendil-works/pi-roam/v1";
import type { SavedView, SavedViewId } from "../contract.ts";
import {
	blockTitle,
	cardsOfRects,
	clearFilters,
	draftFromView,
	EMPTY_EXPLORER,
	filtersOfDraft,
	invalidTagOf,
	rectsOfCards,
	searchOfDraft,
	titleForSave,
} from "../view-state.ts";

it("normalizes form text and turns comma/semicolon separators into search filters", () => {
	const draft = {
		...EMPTY_EXPLORER,
		query: "  one  ",
		space: " general ",
		kind: " Thought ",
		tagsText: " #AI, people; ai, , #PEOPLE ",
		relation: " Mentions ",
		depth: 2 as const,
		expanded: true,
	};
	assert.deepEqual(filtersOfDraft(draft), {
		query: "one",
		space: "general",
		kind: "thought",
		relation: "mentions",
		tags: ["ai", "people"],
	});
	assert.deepEqual(searchOfDraft(draft), {
		query: "one",
		space: "general",
		kind: "thought",
		tags: ["ai", "people"],
		limit: 20,
	});
	assert.deepEqual(clearFilters(draft), { ...EMPTY_EXPLORER, depth: 2, expanded: true });
});

it("accepts mixed separators and identifies invalid normalized tags", () => {
	assert.equal(invalidTagOf("ai, people; #AI"), undefined);
	assert.equal(invalidTagOf("ai,,;; people"), undefined);
	assert.equal(invalidTagOf("ai; machine learning"), "machine learning");
	assert.equal(invalidTagOf("ai, bad!"), "bad!");
});

it("restores every saved explorer field", () => {
	const view = {
		id: "01900000-0000-7000-8000-000000000000" as SavedViewId,
		name: "AI people",
		blockId: "blk_one",
		filters: { query: "one", kind: "entity", relation: "mentions", tags: ["ai", "people"] },
		depth: 2,
		expanded: true,
		cards: [],
	} satisfies Static<typeof SavedView>;
	assert.deepEqual(draftFromView(view), {
		query: "one",
		space: "",
		kind: "entity",
		tagsText: "ai, people",
		relation: "mentions",
		status: "",
		depth: 2,
		expanded: true,
	});
});

it("round-trips card geometry without trusting block ids as object prototypes", () => {
	const cards = [
		{ blockId: "__proto__", x: 10.5, y: 20, w: 300, h: 220 },
		{ blockId: "blk_two", x: -5, y: 40, w: 280, h: 200 },
	];
	const rects = rectsOfCards(cards);
	assert.equal(Object.getPrototypeOf(rects), null);
	// biome-ignore lint/complexity/useLiteralKeys: computed access is the prototype-safety case under test.
	assert.deepEqual(rects["__proto__"], { x: 10.5, y: 20, w: 300, h: 220 });
	assert.deepEqual(cardsOfRects(rects), cards);
});

it("prefills the displayed heading but does not write a derived title on unrelated edits", () => {
	const original = { title: "", body: "  \n   First line  \r\nDetails" };
	assert.equal(blockTitle(original), "First line");
	assert.equal(titleForSave(original, "First line"), "");
	assert.equal(titleForSave(original, "New heading"), "New heading");
	assert.equal(blockTitle({ ...original, title: "Saved title" }), "Saved title");
});
