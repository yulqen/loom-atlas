// Pure filter behavior shared by the Loom client, server and Focus view. Text query is intentionally not applied to
// neighborhoods: it finds a focus block, while kind/space/tags/relation refine the connections around that focus.
import type { Static } from "@earendil-works/pi-roam/v1";
import type { AtlasFilters, BlockSummary, NeighborhoodResult } from "./contract.ts";

export type BlockFilters = {
	readonly kind?: string;
	readonly space?: string;
	readonly tags?: readonly string[];
};

/** Canonical saved/agent filter values: trimmed text and space, lower-case kind/relation/tags, sorted unique tags. */
export function normalizeFilters(filters: Static<typeof AtlasFilters>): Static<typeof AtlasFilters> {
	const query = clean(filters.query);
	const space = clean(filters.space);
	const kind = clean(filters.kind)?.toLowerCase();
	const relation = clean(filters.relation)?.toLowerCase();
	const tags = [
		...new Set(
			filters.tags
				.map((tag) => clean(tag.replace(/^#/, ""))?.toLowerCase())
				.filter((tag): tag is string => tag !== undefined),
		),
	].sort();
	return {
		...(query === undefined ? {} : { query }),
		...(space === undefined ? {} : { space }),
		...(kind === undefined ? {} : { kind }),
		...(relation === undefined ? {} : { relation }),
		tags,
	};
}

export function matchesBlock(block: Static<typeof BlockSummary>, filters: BlockFilters): boolean {
	if (filters.kind !== undefined && block.kind.toLowerCase() !== filters.kind.trim().toLowerCase()) return false;
	if (filters.space !== undefined && block.space !== filters.space) return false;
	const blockTags = new Set(block.tags.map((tag) => normalizeTag(tag)));
	return (filters.tags ?? []).every((tag) => blockTags.has(normalizeTag(tag)));
}

export function filterNeighborhood(
	neighborhood: Static<typeof NeighborhoodResult>,
	filters: Static<typeof AtlasFilters>,
): Static<typeof NeighborhoodResult> {
	const expectedRelation = filters.relation?.trim().toLowerCase();
	const relation = (edge: { readonly rel: string }): boolean =>
		expectedRelation === undefined || edge.rel.toLowerCase() === expectedRelation;
	const incoming = neighborhood.incoming.filter(
		(neighbor) => relation(neighbor.edge) && matchesBlock(neighbor.block, filters),
	);
	const outgoing = neighborhood.outgoing.filter(
		(neighbor) => relation(neighbor.edge) && matchesBlock(neighbor.block, filters),
	);
	// Loom derives open questions from direct edges. Keep only questions whose edge and block both survive filtering.
	const connected = new Set([...incoming, ...outgoing].map((neighbor) => neighbor.block.id));
	const openQuestions = neighborhood.openQuestions.filter(
		(block) => connected.has(block.id) && matchesBlock(block, filters),
	);
	let secondHop = neighborhood.secondHop.filter((block) => matchesBlock(block, filters));
	const visible = new Set([
		neighborhood.block.id,
		...incoming.map((neighbor) => neighbor.block.id),
		...outgoing.map((neighbor) => neighbor.block.id),
		...openQuestions.map((block) => block.id),
		...secondHop.map((block) => block.id),
	]);
	const secondEdges = neighborhood.secondEdges.filter(
		(edge) => relation(edge) && visible.has(edge.fromId) && visible.has(edge.toId),
	);
	if (expectedRelation !== undefined) {
		const connectedSecondHop = new Set(secondEdges.flatMap((edge) => [edge.fromId, edge.toId]));
		secondHop = secondHop.filter((block) => connectedSecondHop.has(block.id));
	}
	return {
		block: neighborhood.block,
		incoming,
		outgoing,
		openQuestions,
		secondHop,
		secondEdges,
	};
}

function normalizeTag(tag: string): string {
	return tag.trim().replace(/^#/, "").toLowerCase();
}

function clean(value: string | undefined): string | undefined {
	const trimmed = value?.trim();
	return trimmed === undefined || trimmed === "" ? undefined : trimmed;
}
