import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor, within } from "@testing-library/dom";
import { AtlasKind } from "../contract.ts";
import { openOutline, row } from "./outline-helpers.ts";
import { blockBody, ensureLoom, failNextContinuation, findEdges, seedInlineSearchPages } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

async function openPagedPicker() {
	await seedInlineSearchPages();
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(within(row("edg_two")).getByText("Two body"));
	const input = document.activeElement;
	assert.ok(input instanceof HTMLTextAreaElement);
	input.setSelectionRange(input.value.length, input.value.length);
	await page.user.type(input, " [[Crescent");
	return { page, input };
}

it("loads more with the keyboard, suppresses creation for a later exact match, and links at the caret", async () => {
	const { page, input } = await openPagedPicker();
	const more = await page.screen.findByRole("button", { name: "Load more" });
	assert.equal(page.screen.getAllByRole("option", { name: /^Crescent/ }).length, 20);
	assert.equal(page.screen.queryByRole("button", { name: /^Create .*Crescent/ }), null);
	await page.user.keyboard("{Tab}");
	assert.equal(document.activeElement, more);
	await page.user.keyboard("{Enter}");
	const exact = await page.screen.findByRole("option", { name: /^Crescent entity/ });
	assert.equal(exact.getAttribute("aria-selected"), "true");
	assert.equal(page.screen.getAllByRole("option", { name: /^Crescent/ }).length, 22);
	assert.equal(page.screen.queryByRole("button", { name: "Load more" }), null);
	assert.equal(page.screen.queryByRole("button", { name: /^Create .*Crescent/ }), null);
	assert.equal(document.activeElement, input);
	assert.equal(input.selectionStart, "Two body [[Crescent".length);
	assert.equal(await blockBody("blk_two"), "Two body");
	await page.user.keyboard("{Enter}");
	assert.equal(input.value, "Two body [[blk_crescent|Crescent]] ");
	await waitFor(async () => assert.equal((await findEdges("blk_two", "blk_crescent", "mentions")).length, 1));
	assert.equal(
		page.calls.log.some((call) => call.method === "createBlock"),
		false,
	);
});

it("keeps previous matches on failure and offers creation after all partial matches have been checked", async () => {
	const { page, input } = await openPagedPicker();
	await page.user.keyboard("{Backspace}"); // Crescent isn't exact for the shorter query.
	const more = await page.screen.findByRole("button", { name: "Load more" });
	await failNextContinuation();
	await page.user.click(more);
	await page.screen.findByText(/Search temporarily unavailable/);
	assert.equal(page.screen.getAllByRole("option", { name: /^Crescent/ }).length, 20);
	assert.equal(document.activeElement, input);
	assert.equal(page.screen.queryByRole("button", { name: /^Create .*Crescen/ }), null);
	await page.user.click(await page.screen.findByRole("button", { name: "Load more" }));
	await page.screen.findByRole("button", { name: "Create “Crescen” as a new block…" });
	assert.equal(page.screen.getAllByRole("option", { name: /^Crescent/ }).length, 22);
});

it("ignores a late page after the query changes", async () => {
	const { page } = await openPagedPicker();
	const more = await page.screen.findByRole("button", { name: "Load more" });
	const late = page.calls.holdAnswer(AtlasKind, "searchPage");
	await page.user.click(more);
	await late.answered;
	await page.user.keyboard(" missing");
	await page.screen.findByRole("button", { name: "Create target block" });
	late.release();
	await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
	assert.equal(page.screen.queryByRole("option", { name: /^Crescent/ }), null);
	assert.ok(page.screen.getByRole("button", { name: "Create target block" }));
});
