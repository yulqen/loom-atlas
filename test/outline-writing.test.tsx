import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { AtlasKind } from "../contract.ts";
import { openOutline, row } from "./outline-helpers.ts";
import { blockBody, ensureLoom, findBlocks, findEdges } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

function editor() {
	const input = document.activeElement;
	assert.ok(input instanceof HTMLTextAreaElement, "keyboard focus should stay in the bullet");
	return input;
}

it("positions and discards empty drafts, then keeps typing ahead of a slow create and reloads the tree", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(within(row("edg_two")).getByText("Two body"));
	editor().setSelectionRange(0, 0);
	await page.user.keyboard("{Enter}");
	assert.equal(document.querySelector("[data-outline-row]"), editor().closest("[data-outline-draft]"));
	await page.user.keyboard("{Escape}");
	assert.equal(document.querySelector("[data-outline-draft]"), null);
	row("edg_two").focus();
	await page.user.keyboard("{Enter}{Tab}");
	assert.equal(editor().closest("[data-outline-row]")?.getAttribute("data-outline-depth"), "1");
	await page.user.keyboard("{Shift>}{Tab}{/Shift}{Escape}");
	assert.equal(document.querySelector("[data-outline-draft]"), null);
	assert.equal(
		page.calls.log.some((call) => ["createOutlineChild", "moveOutlineChild", "updateBlock"].includes(call.method)),
		false,
	);

	const slow = page.calls.holdAnswer(AtlasKind, "createOutlineChild");
	row("edg_two").focus();
	await page.user.keyboard("{Enter}First");
	await slow.answered;
	await page.user.keyboard(" thought{Enter}{Tab}Child{Enter}Another");
	const last = editor();
	assert.equal(last.value, "Another");
	slow.release();
	await waitFor(() => assert.ok(row("edg_new_3")), { timeout: 4000 });
	assert.equal(editor(), last);
	assert.equal(await blockBody("blk_new_1"), "First thought");
	assert.equal((await findBlocks("")).length, 3);
	assert.equal((await findEdges("blk_new_2", "blk_new_1", "child_of")).length, 1);
	assert.equal((await findEdges("blk_new_3", "blk_new_1", "child_of")).length, 1);
	assert.equal(page.calls.log.filter((call) => call.method === "createOutlineChild").length, 3);
	await page.user.keyboard("{Escape}");
	await page.user.click(await page.screen.findByRole("button", { name: "Focus" }));
	await page.user.click(await page.screen.findByRole("button", { name: "Outline" }));
	await page.screen.findByRole("heading", { name: "One" });
	await page.user.click(await page.screen.findByRole("button", { name: "Expand First thought" }));
	await page.screen.findByText("Another");
	assert.deepEqual(
		[...document.querySelectorAll("[data-outline-row]")].map((item) => item.getAttribute("data-outline-edge")),
		["edg_two", "edg_new_1", "edg_new_2", "edg_new_3", "edg_three"],
	);
});

it("preserves title, retries a refused save and flushes newer edits without replacing the focused input", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	page.calls.refuse(AtlasKind, "updateBlock", new Error("Offline"));
	row("edg_two").focus();
	fireEvent.keyDown(row("edg_two"), { key: "F2" });
	await page.user.keyboard(" changed");
	await page.screen.findByRole("button", { name: "Retry save" });
	assert.equal(editor().value, "Two body changed");
	assert.equal(await blockBody("blk_two"), "Two body");
	await page.user.click(page.screen.getByRole("button", { name: "Retry save" }));
	await waitFor(async () => assert.equal(await blockBody("blk_two"), "Two body changed"));
	assert.equal((await findBlocks("Two")).length, 1);
	await page.user.click(within(row("edg_two")).getByText("Two body changed"));
	const input = editor();
	input.setSelectionRange(input.value.length, input.value.length);
	await page.user.keyboard("{Shift>}{Enter}{/Shift}more{Enter}");
	assert.equal(editor().value, "");
	await waitFor(async () => assert.equal(await blockBody("blk_two"), "Two body changed\nmore"));
	assert.equal(
		page.calls.log.some((call) => call.method === "createOutlineChild"),
		false,
	);
});

it("adds an untitled child, retries a rejected create once and keeps the new block editable", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	page.calls.refuse(AtlasKind, "createOutlineChild", new Error("Offline"));
	await page.user.click(page.screen.getByRole("button", { name: "Write a bullet…" }));
	await page.user.keyboard("New thought");
	const retry = await page.screen.findByRole("button", { name: "Retry save" });
	assert.equal(editor().value, "New thought");
	await page.user.keyboard(" retained");
	await page.user.click(retry);
	await waitFor(() => assert.ok(row("edg_new_1")));
	assert.equal(await blockBody("blk_new_1"), "New thought retained");
	assert.equal((await findBlocks("")).length, 1);
	assert.equal(within(row("edg_new_1")).getAllByText("New thought retained").length, 1);
	assert.equal((await findEdges("blk_new_1", "blk_one", "child_of"))[0]?.position, 2);
	await page.setRole("viewer");
	await waitFor(() =>
		assert.equal(within(row("edg_new_1")).queryByRole("button", { name: "New thought retained" }), null),
	);
	row("edg_new_1").focus();
	await page.user.keyboard("{Enter}");
	assert.equal(document.querySelector("[data-outline-draft]"), null);
});
