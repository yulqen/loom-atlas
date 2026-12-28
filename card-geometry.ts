// Pointer and edge geometry for movable, resizable graph cards.

export type Rect = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
export type Point = { readonly x: number; readonly y: number };

export const MIN_CARD_W = 220;
export const MIN_CARD_H = 160;
export const MAX_CARD_W = 800;
export const MAX_CARD_H = 800;

export function moveRect<T extends Rect>(rect: T, dx: number, dy: number): T {
	return { ...rect, x: rect.x + dx, y: rect.y + dy };
}

export function resizeRect<T extends Rect>(rect: T, dx: number, dy: number): T {
	return {
		...rect,
		w: Math.min(MAX_CARD_W, Math.max(MIN_CARD_W, rect.w + dx)),
		h: Math.min(MAX_CARD_H, Math.max(MIN_CARD_H, rect.h + dy)),
	};
}

/** A directed cubic curve between the rectangle boundaries facing each other. */
export function curveBetween(source: Rect, target: Rect): { d: string; labelX: number; labelY: number } {
	const from = boundaryToward(source, centerOf(target));
	const to = boundaryToward(target, centerOf(source));
	const bend = Math.max(80, Math.abs(to.x - from.x) / 2);
	const direction = to.x >= from.x ? 1 : -1;
	return {
		d: `M ${from.x} ${from.y} C ${from.x + bend * direction} ${from.y} ${to.x - bend * direction} ${to.y} ${to.x} ${to.y}`,
		labelX: (from.x + to.x) / 2,
		labelY: (from.y + to.y) / 2 - 12,
	};
}

function centerOf(rect: Rect): Point {
	return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

function boundaryToward(rect: Rect, toward: Point): Point {
	const center = centerOf(rect);
	const dx = toward.x - center.x;
	const dy = toward.y - center.y;
	if (dx === 0 && dy === 0) return center;
	const scale = Math.min(
		dx === 0 ? Number.POSITIVE_INFINITY : rect.w / 2 / Math.abs(dx),
		dy === 0 ? Number.POSITIVE_INFINITY : rect.h / 2 / Math.abs(dy),
	);
	return { x: center.x + dx * scale, y: center.y + dy * scale };
}
