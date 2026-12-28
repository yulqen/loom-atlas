import assert from "node:assert/strict";
import { it } from "node:test";
import type { Static } from "@earendil-works/pi-roam/v1";
import type { NeighborhoodResult, NeighborSummary } from "../contract.ts";
import { layoutFocus } from "../focus-layout.ts";

it("limits each side before expanding and preserves the hidden counts", () => {
	const neighborhood = sample(6, 2);
	const layout = layoutFocus(neighborhood);
	assert.equal(layout.incoming.length, 4);
	assert.equal(layout.outgoing.length, 2);
	assert.equal(layout.hiddenIncoming, 2);
	assert.equal(layout.hiddenOutgoing, 0);
	assert.equal(layout.edges.length, 6);
	assert.equal(layout.center.y + layout.center.h / 2, layout.height / 2);

	const expanded = layoutFocus(neighborhood, true);
	assert.equal(expanded.incoming.length, 6);
	assert.equal(expanded.hiddenIncoming, 0);
	assert.equal(expanded.edges.length, 8);
	for (const [candidate, height] of [
		[layout, layout.height],
		[expanded, expanded.height],
	] as const) {
		for (const node of [...candidate.incoming, ...candidate.outgoing]) {
			assert.ok(node.y >= 0, `${node.block.id} starts inside the graph`);
			assert.ok(node.y + node.h <= height, `${node.block.id} fits`);
		}
	}
});

it("points incoming edges toward the focus and outgoing edges away from it", () => {
	const layout = layoutFocus(sample(1, 1));
	assert.equal(layout.height, 520);
	assert.equal(layout.edges[0]?.d, "M 320 260 C 400 260 380 260 460 260");
	assert.equal(layout.edges[1]?.d, "M 740 260 C 820 260 800 260 880 260");
	assert.equal(layout.edges[0]?.direction, "in");
	assert.equal(layout.edges[1]?.direction, "out");
});

function sample(incoming: number, outgoing: number): Static<typeof NeighborhoodResult> {
	return {
		block: block("focus"),
		incoming: Array.from({ length: incoming }, (_, index) => neighbor(`in-${index}`, "in")),
		outgoing: Array.from({ length: outgoing }, (_, index) => neighbor(`out-${index}`, "out")),
		openQuestions: [],
		secondHop: [],
		secondEdges: [],
	};
}

function neighbor(id: string, direction: "in" | "out"): Static<typeof NeighborSummary> {
	return {
		direction,
		edge: {
			id: `edge-${id}`,
			fromId: direction === "in" ? id : "focus",
			toId: direction === "in" ? "focus" : id,
			rel: "mentions",
			note: "",
		},
		block: block(id),
	};
}

function block(id: string) {
	return { id, kind: "thought", space: "general", title: id, body: `${id} body`, tags: [] };
}
