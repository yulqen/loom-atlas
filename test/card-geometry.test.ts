import assert from "node:assert/strict";
import { it } from "node:test";
import { curveBetween, moveRect, resizeRect } from "../card-geometry.ts";

const source = { x: 40, y: 150, w: 280, h: 220 };
const target = { x: 460, y: 120, w: 280, h: 280 };

it("moves a rectangle by the pointer delta", () => {
	assert.deepEqual(moveRect(source, 25, -30), { ...source, x: 65, y: 120 });
});

it("resizes a rectangle and enforces its bounds", () => {
	assert.deepEqual(resizeRect(source, 50, 40), { ...source, w: 330, h: 260 });
	assert.deepEqual(resizeRect(source, -1_000, -1_000), { ...source, w: 220, h: 160 });
	assert.deepEqual(resizeRect(source, 1_000, 1_000), { ...source, w: 800, h: 800 });
});

it("curves between rectangle boundaries rather than card centers", () => {
	const curve = curveBetween(source, target);
	assert.equal(curve.d, "M 320 260 C 400 260 380 260 460 260");
	assert.equal(curve.labelX, 390);
	assert.equal(curve.labelY, 248);
});
