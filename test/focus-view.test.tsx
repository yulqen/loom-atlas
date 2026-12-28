import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { AtlasKind, AtlasView } from "../contract.ts";
import { startLoom, stopLoom } from "./focus-view.node.ts";

beforeEach(startLoom);
afterEach(stopLoom);

it("searches, opens a neighborhood, and recenters on the desktop graph", async () => {
	const page = await componentPage({
		as: "editor",
		viewport: { width: 1280, height: 900, phone: false },
	});
	await openAtlas(page);
	await searchAndOpen(page);
	assert.equal(document.querySelectorAll("[data-atlas-edge]").length, 2);
	const centerTimes = document.querySelectorAll("[data-atlas-center] time");
	assert.equal(centerTimes.length, 3);
	assert.equal(centerTimes[0]?.getAttribute("datetime"), "1970-01-01T00:00:00.000Z");
	assert.equal(centerTimes[1]?.getAttribute("datetime"), "1970-01-02T00:00:00.000Z");
	assert.equal(centerTimes[2]?.getAttribute("datetime"), "1970-01-03T00:00:00.000Z");
	const neighborTime = document.querySelector('[data-atlas-graph] [data-atlas-block="blk_two"] time');
	assert.equal(neighborTime?.getAttribute("datetime"), "1970-01-02T00:00:00.000Z");
	await page.screen.findByText("Open question");
	await page.loaded();

	const neighbor = document.querySelector('[data-atlas-graph] [data-atlas-block="blk_two"]');
	assert.ok(neighbor);
	await page.user.click(neighbor);
	await waitFor(() =>
		assert.equal(
			document.querySelector("[data-atlas-neighborhood]")?.getAttribute("data-atlas-neighborhood"),
			"blk_two",
		),
	);
	assert.match(document.querySelector("[data-atlas-center]")?.textContent ?? "", /Two/);

	await page.user.click(await page.screen.findByRole("button", { name: "Check connection" }));
	await page.screen.findByText("Loom is connected.");
});

it("uses lists and recenters on a phone", async () => {
	const page = await componentPage({
		as: "editor",
		viewport: { width: 390, height: 844, phone: true },
	});
	await openAtlas(page);
	await searchAndOpen(page);
	const graph = document.querySelector("[data-atlas-graph]");
	const lists = document.querySelector("[data-atlas-lists]");
	assert.ok(graph && lists);
	assert.equal(getComputedStyle(graph).display, "none");
	assert.notEqual(getComputedStyle(lists).display, "none");
	assert.equal(document.querySelectorAll("[data-atlas-mobile-center] time").length, 3);
	assert.ok(document.documentElement.scrollWidth <= window.innerWidth);
	await page.loaded();

	const neighbor = document.querySelector('[data-atlas-lists] [data-atlas-block="blk_two"]');
	assert.ok(neighbor);
	await page.user.click(neighbor);
	await waitFor(() =>
		assert.equal(
			document.querySelector("[data-atlas-neighborhood]")?.getAttribute("data-atlas-neighborhood"),
			"blk_two",
		),
	);
});

it("drags and resizes cards without recentering on a drag", async () => {
	const page = await componentPage({
		as: "editor",
		viewport: { width: 1280, height: 900, phone: false },
	});
	await openAtlas(page);
	await searchAndOpen(page);
	await page.loaded();

	const center = document.querySelector<HTMLElement>("[data-atlas-center]");
	const handle = document.querySelector<HTMLElement>("[data-atlas-center] + [data-resize-handle]");
	assert.ok(center && handle);
	const beforeResize = center.getBoundingClientRect();
	const grip = handle.getBoundingClientRect();
	const startX = grip.right - 4;
	const startY = grip.bottom - 4;
	await page.user.mouse.move({ x: startX, y: startY });
	await page.user.mouse.down();
	await page.user.mouse.move({ x: startX + 90, y: startY + 50 });
	await page.user.mouse.up();
	await waitFor(() => {
		const after = center.getBoundingClientRect();
		assert.ok(after.width > beforeResize.width + 20);
		assert.ok(after.height > beforeResize.height + 10);
	});

	handle.focus();
	const beforeKeyboard = center.getBoundingClientRect();
	await page.user.keyboard("{ArrowRight}");
	await waitFor(() => assert.ok(center.getBoundingClientRect().width > beforeKeyboard.width));

	const neighbor = document.querySelector<HTMLElement>('[data-atlas-graph] [data-atlas-block="blk_two"]');
	assert.ok(neighbor);
	const beforeDrag = neighbor.getBoundingClientRect();
	await page.user.mouse.move({ x: beforeDrag.left + 30, y: beforeDrag.top + 30 });
	await page.user.mouse.down();
	await page.user.mouse.move({ x: beforeDrag.left + 150, y: beforeDrag.top + 90 });
	await page.user.mouse.up();
	await waitFor(() => {
		const after = neighbor.getBoundingClientRect();
		assert.ok(after.x > beforeDrag.x + 20);
		assert.ok(after.y > beforeDrag.y + 20);
	});
	assert.equal(
		document.querySelector("[data-atlas-neighborhood]")?.getAttribute("data-atlas-neighborhood"),
		"blk_one",
	);
});

it("shows a refused search beside the search controls", async () => {
	const page = await componentPage({ as: "editor" });
	await openAtlas(page);
	page.calls.refuse(AtlasKind, "search", new Error("Machine access refused"));
	const input = await page.screen.findByRole("textbox", { name: "Search blocks" });
	await page.user.type(input, "one");
	await page.user.click(await page.screen.findByRole("button", { name: "Search" }));
	await waitFor(() =>
		assert.match(document.querySelector("[data-error-line]")?.textContent ?? "", /Machine access refused/),
	);
});

async function openAtlas(page: ComponentPage): Promise<void> {
	const machine = (await page.things.placesIn(page.pi)).find((row) => row.kind === ThisDevice.name)?.thing;
	assert.ok(machine, "This device is seeded");
	const atlas = await page.make(AtlasKind, { name: "amp", input: { machine } });
	page.show(atlas, AtlasView);
	await page.screen.findByRole("textbox", { name: "Search blocks" });
}

async function searchAndOpen(page: ComponentPage): Promise<void> {
	const input = await page.screen.findByRole("textbox", { name: "Search blocks" });
	await page.user.type(input, "one");
	await page.user.click(await page.screen.findByRole("button", { name: "Search" }));
	await waitFor(() => assert.match(document.querySelector("[data-atlas-results]")?.textContent ?? "", /One/));
	const result = document.querySelector("[data-atlas-results] button");
	assert.ok(result);
	await page.user.click(result);
	await waitFor(() =>
		assert.equal(
			document.querySelector("[data-atlas-neighborhood]")?.getAttribute("data-atlas-neighborhood"),
			"blk_one",
		),
	);
}
