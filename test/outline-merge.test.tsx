import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor, within } from "@testing-library/dom";
import { openOutline, row } from "./outline-helpers.ts";
import { addAssociation, blockBody, ensureLoom, isArchived, setMergeSupport } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

function activeTextarea() {
	const input = document.activeElement;
	assert.ok(input instanceof HTMLTextAreaElement, "keyboard focus should be in a bullet textarea");
	return input;
}

it("discards an empty draft on Backspace and merges a safe untitled sibling into its predecessor", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);

	// Empty draft Backspace discards with zero writes and focuses previous bullet at end.
	await page.user.click(within(row("edg_two")).getByText("Two body"));
	const first = activeTextarea();
	first.setSelectionRange(first.value.length, first.value.length);
	await page.user.keyboard("{Enter}");
	assert.ok(document.querySelector("[data-outline-draft]"));
	await page.user.keyboard("{Backspace}");
	assert.equal(document.querySelector("[data-outline-draft]"), null);
	assert.equal(activeTextarea().closest("[data-outline-row]"), row("edg_two"));
	assert.equal(
		page.calls.log.some((call) => call.method === "createOutlineChild"),
		false,
	);

	// Create an untitled sibling after Two, persist it, then Backspace at offset 0 to merge it into Two.
	await page.user.keyboard("{Enter} plus more");
	await waitFor(() => assert.ok(row("edg_new_1")));
	await waitFor(async () => assert.equal(await blockBody("blk_new_1"), " plus more"));
	const createdInput = activeTextarea();
	createdInput.setSelectionRange(0, 0);
	await page.user.keyboard("{Backspace}");

	await waitFor(() => assert.equal(document.querySelector('[data-outline-edge="edg_new_1"]'), null));
	const merged = activeTextarea();
	assert.equal(merged.closest("[data-outline-row]"), row("edg_two"));
	assert.equal(merged.value, "Two body plus more");
	assert.equal(merged.selectionStart, "Two body".length);
	assert.equal(await blockBody("blk_two"), "Two body plus more");
	assert.equal(await isArchived("blk_new_1"), true);

	// Verify merge persisted after switching away and back.
	await page.user.keyboard("{Escape}");
	await page.user.click(await page.screen.findByRole("button", { name: "Focus" }));
	await page.user.click(await page.screen.findByRole("button", { name: "Outline" }));
	await page.screen.findByText("Two body plus more");
});

it("refuses unsafe merges (titled, overlays, hidden associations) and degrades cleanly without canMerge", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);

	// blk_three is titled and has an answers overlay -> client blocks with notice, zero merge calls.
	await page.user.click(within(row("edg_three")).getByText("Open question body"));
	const threeInput = activeTextarea();
	threeInput.setSelectionRange(0, 0);
	await page.user.keyboard("{Backspace}");
	await page.screen.findByText(/Cannot merge a titled bullet/);
	assert.equal(
		page.calls.log.some((call) => call.method === "mergeOutlineChild"),
		false,
	);

	// Create an untitled childless sibling, add a hidden association server-side, verify server refuses merge.
	await page.user.click(within(row("edg_two")).getByText("Two body"));
	const twoInput = activeTextarea();
	twoInput.setSelectionRange(twoInput.value.length, twoInput.value.length);
	await page.user.keyboard("{Enter}linked");
	await waitFor(() => assert.ok(row("edg_new_1")));
	await waitFor(async () => assert.equal(await blockBody("blk_new_1"), "linked"));
	await addAssociation("blk_new_1", "blk_gish", "mentions");
	const linkedInput = activeTextarea();
	linkedInput.setSelectionRange(0, 0);
	await page.user.keyboard("{Backspace}");
	await page.screen.findByText(/semantic overlays or associations/);
	assert.ok(row("edg_new_1"));
	assert.equal(await blockBody("blk_two"), "Two body");
	assert.equal(await isArchived("blk_new_1"), false);
});

it("reports merge unavailable on an older Loom without canMerge", async () => {
	await setMergeSupport(false);
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(within(row("edg_two")).getByText("Two body"));
	const input = activeTextarea();
	input.setSelectionRange(input.value.length, input.value.length);
	await page.user.keyboard("{Enter}tail");
	await waitFor(() => assert.ok(row("edg_new_1")));
	await waitFor(async () => assert.equal(await blockBody("blk_new_1"), "tail"));
	const createdInput = activeTextarea();
	createdInput.setSelectionRange(0, 0);
	await page.user.keyboard("{Backspace}");
	await page.screen.findByText(/needs the outline merge update/);
	assert.equal(
		page.calls.log.some((call) => call.method === "mergeOutlineChild"),
		false,
	);
	assert.equal(await blockBody("blk_two"), "Two body");
});
