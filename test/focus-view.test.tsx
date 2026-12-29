import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, withTicks } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { type AtlasId, AtlasKind, AtlasView } from "../contract.ts";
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
	assert.ok((await page.screen.findAllByText("Open question")).length > 0);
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
	handle.scrollIntoView({ block: "center" });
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
	neighbor.scrollIntoView({ block: "center" });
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

it("filters connections and restores a saved depth-two view with its card geometry", async () => {
	const page = await componentPage({
		as: "editor",
		viewport: { width: 1280, height: 1000, phone: false },
	});
	await openAtlas(page);
	await searchAndOpen(page);
	await page.loaded();

	const kind = await page.screen.findByRole("textbox", { name: "Kind" });
	await page.user.type(kind, "entity");
	await waitFor(() => {
		assert.ok(document.querySelector('[data-atlas-graph] [data-atlas-block="blk_two"]'));
		assert.equal(document.querySelector('[data-atlas-graph] [data-atlas-block="blk_three"]'), null);
		assert.equal(document.querySelectorAll("[data-atlas-edge]").length, 1);
	});
	await page.user.clear(kind);
	const relation = await page.screen.findByRole("textbox", { name: "Relationship" });
	await page.user.type(relation, "about");
	await waitFor(() => assert.equal(document.querySelector('[data-atlas-graph] [data-atlas-block="blk_two"]'), null));
	await setDepth(page, 2);
	await waitFor(() => assert.ok(document.querySelector('[data-atlas-second-hop-block="blk_four"]')));

	const handle = document.querySelector<HTMLElement>("[data-atlas-center] + [data-resize-handle]");
	const center = document.querySelector<HTMLElement>("[data-atlas-center]");
	assert.ok(handle && center);
	handle.scrollIntoView({ block: "center" });
	handle.focus();
	const beforeSave = center.getBoundingClientRect().width;
	await page.user.keyboard("{ArrowRight}");
	await waitFor(() => assert.ok(center.getBoundingClientRect().width > beforeSave));
	const savedWidth = center.getBoundingClientRect().width;

	await page.user.type(await page.screen.findByRole("textbox", { name: "View name" }), "About AI");
	await page.user.click(await page.screen.findByRole("button", { name: "Save view" }));
	await page.screen.findByText("View saved.");
	await waitFor(() => assert.ok(document.querySelector('[data-atlas-saved-views] option[value]:not([value=""])')));

	await page.user.click(await page.screen.findByRole("button", { name: "Clear filters" }));
	await setDepth(page, 1);
	await page.loaded();
	const changedHandle = document.querySelector<HTMLElement>("[data-atlas-center] + [data-resize-handle]");
	const changedCenter = document.querySelector<HTMLElement>("[data-atlas-center]");
	assert.ok(changedHandle && changedCenter);
	changedHandle.scrollIntoView({ block: "center" });
	changedHandle.focus();
	const beforeChange = changedCenter.getBoundingClientRect().width;
	await page.user.keyboard("{ArrowRight}");
	await waitFor(() => assert.ok(changedCenter.getBoundingClientRect().width > beforeChange));
	const changedWidth = changedCenter.getBoundingClientRect().width;
	assert.ok(changedWidth > savedWidth);

	await page.user.click(await page.screen.findByRole("button", { name: "Apply view" }));
	await page.screen.findByText("Saved view applied.");
	await waitFor(() => {
		assert.equal((relation as HTMLInputElement).value, "about");
		assert.equal((document.querySelector('select[aria-label="Depth"]') as HTMLSelectElement).value, "2");
		assert.ok(document.querySelector('[data-atlas-second-hop-block="blk_four"]'));
	});
	await waitFor(() => {
		const restored = document.querySelector<HTMLElement>("[data-atlas-center]");
		assert.ok(restored);
		assert.ok(Math.abs(restored.getBoundingClientRect().width - savedWidth) < 1);
	});
});

it("shares saved views with viewers and confirms deletion", async () => {
	const page = await componentPage({ as: "editor" });
	await openAtlas(page);
	await page.user.type(await page.screen.findByRole("textbox", { name: "View name" }), "Shared");
	await page.user.click(await page.screen.findByRole("button", { name: "Save view" }));
	await page.screen.findByText("View saved.");

	await page.setRole("viewer");
	await waitFor(() => {
		assert.equal(page.screen.queryByRole("button", { name: "Save view" }), null);
		assert.equal(page.screen.queryByRole("textbox", { name: "View name" }), null);
		assert.equal(page.screen.queryByRole("button", { name: "Delete view" }), null);
	});
	const picker = await page.screen.findByRole("combobox", { name: "Open saved view" });
	await waitFor(() => assert.equal((picker as HTMLSelectElement).disabled, false));
	await page.user.click(await page.screen.findByRole("button", { name: "Apply view" }));
	await page.screen.findByText("Saved view applied.");

	await page.setRole("editor");
	await page.user.click(await page.screen.findByRole("button", { name: "Delete view" }));
	await page.user.click(await page.screen.findByRole("button", { name: "Confirm delete" }));
	await page.screen.findByText("Saved view deleted.");
	await waitFor(() => assert.equal((picker as HTMLSelectElement).disabled, true));
	await page.screen.findByText("No saved views yet");
});

it("refuses a stale draft after another writer advances the live revision", async () => {
	const page = await componentPage({ as: "editor" });
	const atlas = await openAtlas(page);
	const name = await page.screen.findByRole("textbox", { name: "View name" });
	await page.user.type(name, "Shared");
	await page.user.click(await page.screen.findByRole("button", { name: "Save view" }));
	await page.screen.findByText("View saved.");
	await page.loaded();

	const other = withTicks(
		await page.host.get(AtlasKind.contract, { workspace: page.team, thing: atlas }, context),
		"edit",
	);
	assert.ok(other);
	const current = other.savedViews.value.views[0];
	assert.ok(current);
	const written = await other.saveView({ view: { ...current, name: "Other window" }, expectedRevision: 1 }, context);
	assert.equal(written.revision, 2);
	await waitFor(() =>
		assert.ok([...document.querySelectorAll("option")].some((option) => option.textContent === "Other window")),
	);

	await page.user.clear(name);
	await page.user.type(name, "Local stale");
	await page.user.click(await page.screen.findByRole("button", { name: "Save view" }));
	await waitFor(() =>
		assert.match(document.querySelector("[data-error-line]")?.textContent ?? "", /Saved views changed/),
	);
	assert.equal(other.savedViews.value.revision, 2);
	assert.equal(other.savedViews.value.views[0]?.name, "Other window");

	await page.user.click(await page.screen.findByRole("button", { name: "Apply view" }));
	await page.screen.findByText("Saved view applied.");
	await page.loaded();
	await page.user.clear(name);
	await page.user.type(name, "Local after reapply");
	await page.user.click(await page.screen.findByRole("button", { name: "Save view" }));
	await page.screen.findByText("View saved.");
	await waitFor(() => {
		assert.equal(other.savedViews.value.revision, 3);
		assert.equal(other.savedViews.value.views[0]?.name, "Local after reapply");
	});
});

it("applies a saved search without requiring another Search click", async () => {
	const page = await componentPage({ as: "editor" });
	await openAtlas(page);
	const query = await page.screen.findByRole("textbox", { name: "Search blocks" });
	const tags = await page.screen.findByRole("textbox", { name: "Tags" });
	const search = await page.screen.findByRole("button", { name: "Search" });
	await page.user.type(query, "one");
	await page.user.type(tags, "ai");
	await page.user.click(search);
	await page.loaded();
	await waitFor(() => assert.match(document.querySelector("[data-atlas-results]")?.textContent ?? "", /One/));

	await page.user.type(await page.screen.findByRole("textbox", { name: "View name" }), "One AI");
	await page.user.click(await page.screen.findByRole("button", { name: "Save view" }));
	await page.screen.findByText("View saved.");
	await page.loaded();

	await page.user.clear(query);
	await page.user.clear(tags);
	await page.user.click(search);
	await page.loaded();
	await waitFor(() => assert.match(document.querySelector("[data-atlas-results]")?.textContent ?? "", /Two/));
	const searches = page.calls.log.filter((call) => call.method === "search").length;

	await page.user.click(await page.screen.findByRole("button", { name: "Apply view" }));
	await page.loaded();
	await page.screen.findByText("Saved view applied.");
	await waitFor(() => {
		assert.equal((query as HTMLInputElement).value, "one");
		assert.equal((tags as HTMLInputElement).value, "ai");
		const results = document.querySelector("[data-atlas-results]");
		assert.match(results?.textContent ?? "", /One/);
		assert.doesNotMatch(results?.textContent ?? "", /Two/);
	});
	assert.equal(page.calls.log.filter((call) => call.method === "search").length, searches + 1);
});

it("accepts comma and semicolon tag separators and explains invalid tags", async () => {
	const page = await componentPage({ as: "editor" });
	await openAtlas(page);
	const tags = await page.screen.findByRole("textbox", { name: "Tags" });
	const search = await page.screen.findByRole("button", { name: "Search" });

	await page.user.type(tags, "ai, people");
	await page.user.click(search);
	await page.loaded();
	await waitFor(() => assert.match(document.querySelector("[data-atlas-results]")?.textContent ?? "", /Two/));
	assert.equal(document.querySelector("[data-error-line]")?.textContent ?? "", "");

	await page.user.clear(tags);
	await page.user.type(tags, "ai; people");
	await page.user.click(search);
	await page.loaded();
	await waitFor(() => assert.match(document.querySelector("[data-atlas-results]")?.textContent ?? "", /Two/));
	assert.equal(document.querySelector("[data-error-line]")?.textContent ?? "", "");

	const searches = page.calls.log.filter((call) => call.method === "search").length;
	await page.user.clear(tags);
	await page.user.type(tags, "ai; machine learning");
	await page.user.click(search);
	await waitFor(() =>
		assert.match(document.querySelector("[data-error-line]")?.textContent ?? "", /Invalid tag “machine learning”/),
	);
	assert.doesNotMatch(document.querySelector("[data-error-line]")?.textContent ?? "", /args\/tags/);
	assert.equal(page.calls.log.filter((call) => call.method === "search").length, searches);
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

async function openAtlas(page: ComponentPage): Promise<AtlasId> {
	const machine = (await page.things.placesIn(page.pi)).find((row) => row.kind === ThisDevice.name)?.thing;
	assert.ok(machine, "This device is seeded");
	const atlas = await page.make(AtlasKind, { name: "amp", input: { machine } });
	page.show(atlas, AtlasView);
	await page.screen.findByRole("textbox", { name: "Search blocks" });
	return atlas;
}

async function setDepth(page: ComponentPage, depth: 1 | 2): Promise<void> {
	const select = (await page.screen.findByRole("combobox", { name: "Depth" })) as HTMLSelectElement;
	select.focus();
	await page.user.keyboard(depth === 2 ? "{ArrowDown}" : "{ArrowUp}");
	await waitFor(() => assert.equal(select.value, String(depth)));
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
