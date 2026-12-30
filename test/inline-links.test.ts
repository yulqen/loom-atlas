import assert from "node:assert/strict";
import { it } from "node:test";
import { inlineLinkTargets, parseInlineLinks, stringifyInlineLink } from "../inline-links.ts";

function shape(text: string) {
	return parseInlineLinks(text).map((segment) =>
		segment.type === "text"
			? { type: segment.type, text: segment.text }
			: { type: segment.type, blockId: segment.blockId, label: segment.label, raw: segment.raw },
	);
}

it("parses titled inline links anywhere in a sentence", () => {
	const text =
		"One of my favourite bands is [[blk_pumpkins|Smashing Pumpkins]]. I love their first album, [[blk_gish|Gish]].";
	assert.deepEqual(shape(text), [
		{ type: "text", text: "One of my favourite bands is " },
		{ type: "link", blockId: "blk_pumpkins", label: "Smashing Pumpkins", raw: "[[blk_pumpkins|Smashing Pumpkins]]" },
		{ type: "text", text: ". I love their first album, " },
		{ type: "link", blockId: "blk_gish", label: "Gish", raw: "[[blk_gish|Gish]]" },
		{ type: "text", text: "." },
	]);
	assert.deepEqual(inlineLinkTargets(text), ["blk_pumpkins", "blk_gish"]);
});

it("round-trips labels containing pipes, brackets, backslashes, and Unicode", () => {
	const label = "A | B [draft] \\ si [[Siamese]] 🎸";
	const raw = stringifyInlineLink("blk_music-1", label);
	const segments = shape(raw);
	assert.equal(segments.length, 1);
	assert.deepEqual(segments[0], { type: "link", blockId: "blk_music-1", label, raw });
	assert.equal(stringifyInlineLink("blk_music-1", label), raw);
});

it("preserves malformed, incomplete, empty, and nested-looking links as text", () => {
	for (const text of [
		"before [[blk_open|Unclosed",
		"before [[|Missing ID]]",
		"before [[blk_empty| ]]",
		"before [[bad id|Bad ID]]",
		"before [[blk_outer|[[]]",
	] as const) {
		assert.deepEqual(shape(text), [{ type: "text", text }], text);
		assert.deepEqual(inlineLinkTargets(text), [], text);
	}
});

it("handles adjacent links, escaped opening brackets, and duplicate targets", () => {
	const text = String.raw`\[\[literal]] [[blk_a|One]][[blk_b|Two]] and [[blk_a|One again]]`;
	assert.deepEqual(inlineLinkTargets(text), ["blk_a", "blk_b"]);
	const segments = shape(text);
	assert.equal(segments[0]?.type, "text");
	assert.equal(segments.filter((segment) => segment.type === "link").length, 3);
});

it("rejects invalid IDs and blank labels when creating links", () => {
	assert.throws(() => stringifyInlineLink("bad id", "Title"), /Invalid Loom block ID/);
	assert.throws(() => stringifyInlineLink("blk_valid", "  "), /nonempty label/);
});

it("finds only an unfinished inline-link query at the caret", async () => {
	const { inlineLinkDraftAt } = await import("../inline-links.ts");
	assert.deepEqual(inlineLinkDraftAt("See [[", 6), { start: 4, query: "" });
	assert.deepEqual(inlineLinkDraftAt("See [[Gish", 10), { start: 4, query: "Gish" });
	assert.equal(inlineLinkDraftAt("See [[Gish]]", 12), undefined);
	assert.equal(inlineLinkDraftAt("See [[blk_one|Gish]]", 10), undefined);
	assert.equal(inlineLinkDraftAt("See [[blk_one|Gish", 18), undefined);
	assert.equal(inlineLinkDraftAt("See \\[[Gish", 11), undefined);
	assert.equal(inlineLinkDraftAt("See [[two\nlines", 15), undefined);
});
