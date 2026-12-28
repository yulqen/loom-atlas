// Deterministic geometry for the Focus view. The UI supplies data and interaction; this module only places nodes and
// draws directed curves, so layout behavior can be tested without a browser.
import type { Static } from "@earendil-works/pi-roam/v1";
import type { BlockSummary, NeighborhoodResult, NeighborSummary } from "./contract.ts";

const WIDTH = 1200;
const NODE_W = 280;
const NODE_H = 220;
const CENTER_H = 280;
const VISIBLE_PER_SIDE = 4;

export type LayoutNode = {
	readonly block: Static<typeof BlockSummary>;
	readonly x: number;
	readonly y: number;
	readonly w: number;
	readonly h: number;
};

export type LayoutEdge = {
	readonly id: string;
	readonly rel: string;
	readonly note: string;
	readonly direction: "in" | "out";
	readonly d: string;
	readonly labelX: number;
	readonly labelY: number;
};

export type FocusLayout = {
	readonly width: number;
	readonly height: number;
	readonly center: LayoutNode;
	readonly incoming: readonly LayoutNode[];
	readonly outgoing: readonly LayoutNode[];
	readonly edges: readonly LayoutEdge[];
	readonly hiddenIncoming: number;
	readonly hiddenOutgoing: number;
};

type Point = { readonly x: number; readonly y: number };

export function layoutFocus(neighborhood: Static<typeof NeighborhoodResult>, expanded = false): FocusLayout {
	const incoming = expanded ? neighborhood.incoming : neighborhood.incoming.slice(0, VISIBLE_PER_SIDE);
	const outgoing = expanded ? neighborhood.outgoing : neighborhood.outgoing.slice(0, VISIBLE_PER_SIDE);
	const rows = Math.max(incoming.length, outgoing.length, 1);
	const height = Math.max(520, rows * 240 + 80);
	const middle = height / 2;
	const center: LayoutNode = {
		block: neighborhood.block,
		x: 460,
		y: middle - CENTER_H / 2,
		w: NODE_W,
		h: CENTER_H,
	};
	const incomingNodes = incoming.map((neighbor, index) =>
		nodeAt(neighbor.block, 40, yFor(index, incoming.length, height), NODE_H),
	);
	const outgoingNodes = outgoing.map((neighbor, index) =>
		nodeAt(neighbor.block, 880, yFor(index, outgoing.length, height), NODE_H),
	);
	const edges = [
		...incoming.map((neighbor, index) =>
			edgeOf(neighbor, { x: 320, y: centerY(incomingNodes[index]!) }, { x: 460, y: middle }),
		),
		...outgoing.map((neighbor, index) =>
			edgeOf(neighbor, { x: 740, y: middle }, { x: 880, y: centerY(outgoingNodes[index]!) }),
		),
	];
	return {
		width: WIDTH,
		height,
		center,
		incoming: incomingNodes,
		outgoing: outgoingNodes,
		edges,
		hiddenIncoming: neighborhood.incoming.length - incoming.length,
		hiddenOutgoing: neighborhood.outgoing.length - outgoing.length,
	};
}

function nodeAt(block: Static<typeof BlockSummary>, x: number, center: number, h: number): LayoutNode {
	return { block, x, y: center - h / 2, w: NODE_W, h };
}

function yFor(index: number, count: number, height: number): number {
	if (count <= 1) return height / 2;
	const padding = NODE_H / 2 + 40;
	return padding + (index * (height - 2 * padding)) / (count - 1);
}

function centerY(node: LayoutNode): number {
	return node.y + node.h / 2;
}

function edgeOf(neighbor: Static<typeof NeighborSummary>, from: Point, to: Point): LayoutEdge {
	const bend = Math.max(80, Math.abs(to.x - from.x) / 2);
	const direction = to.x >= from.x ? 1 : -1;
	return {
		id: neighbor.edge.id,
		rel: neighbor.edge.rel,
		note: neighbor.edge.note,
		direction: neighbor.direction,
		d: `M ${from.x} ${from.y} C ${from.x + bend * direction} ${from.y} ${to.x - bend * direction} ${to.y} ${to.x} ${to.y}`,
		labelX: (from.x + to.x) / 2,
		labelY: (from.y + to.y) / 2 - 12,
	};
}
