import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { AtlasKind } from "../contract.ts";
import { openOutline, row } from "./outline-helpers.ts";
import { blockBody, ensureLoom, findBlocks, findEdges } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

function activeTextarea() {
	const input = document.activeElement;
	assert.ok(input instanceof HTMLTextAreaElement);
	return input;
}

it("inserts a duplicate-title target at the caret and saves its mentions edge on an existing bullet", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(within(row("edg_two")).getByText("Two body"));
	const input = activeTextarea();
	input.setSelectionRange(input.value.length, input.value.length);
	await page.user.type(input, " [[Gish");
	const options = await page.screen.findAllByRole("option", { name: /Gish/ });
	assert.equal(options.length, 2);
	assert.ok(page.screen.getByRole("option", { name: /Gish.*entity.*general/ }));
	assert.ok(page.screen.getByRole("option", { name: /Gish.*thought.*work/ }));
	await page.user.keyboard("{ArrowDown}{Enter}");
	assert.equal(input.value, "Two body [[blk_gish_duplicate|Gish]] ");
	assert.equal(document.activeElement, input);
	assert.equal(input.selectionStart, input.value.length);
	await page.user.keyboard("after");
	await waitFor(async () => assert.equal(await blockBody("blk_two"), "Two body [[blk_gish_duplicate|Gish]] after"));
	assert.equal((await findEdges("blk_two", "blk_gish_duplicate", "mentions")).length, 1);
	assert.equal((await findEdges("blk_two", "blk_gish", "mentions")).length, 0);
	assert.equal(
		page.calls.log.some((call) => call.method === "associateInlineLink"),
		true,
	);
	assert.equal(
		page.calls.log.some((call) => call.method === "updateBlock"),
		false,
	);
	await page.user.keyboard("{Escape}");
	await within(row("edg_two")).findByRole("button", { name: "Gish" });
	await page.user.click(within(row("edg_two")).getByText("after"));
	fireEvent.input(activeTextarea(), { target: { value: "Two body without a link" } });
	await page.user.keyboard("{Escape}");
	await waitFor(async () => assert.equal(await blockBody("blk_two"), "Two body without a link"));
	assert.equal((await findEdges("blk_two", "blk_gish_duplicate", "mentions")).length, 1);
});

it("creates a new bullet and its inline mentions in one create operation", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(page.screen.getByRole("button", { name: "Write a bullet…" }));
	await page.user.type(activeTextarea(), "See [[Gish");
	await page.screen.findAllByRole("option", { name: /Gish/ });
	await page.user.keyboard("{Enter}");
	const input = activeTextarea();
	assert.equal(input.value, "See [[blk_gish|Gish]] ");
	await page.user.keyboard("now");
	await waitFor(() => assert.ok(row("edg_new_1")));
	await waitFor(async () => assert.equal(await blockBody("blk_new_1"), "See [[blk_gish|Gish]] now"));
	assert.equal((await findEdges("blk_new_1", "blk_gish", "mentions")).length, 1);
	assert.equal(page.calls.log.filter((call) => call.method === "createOutlineChild").length, 1);
	assert.equal(
		page.calls.log.some((call) => call.method === "associateInlineLink"),
		false,
	);
});

it("keeps an unmatched query as text when the picker is cancelled", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(within(row("edg_two")).getByText("Two body"));
	const input = activeTextarea();
	input.setSelectionRange(input.value.length, input.value.length);
	await page.user.type(input, " [[not-a-target");
	await page.screen.findByText("No matching blocks. Escape keeps your text.");
	await page.user.keyboard("{Escape}");
	assert.equal(document.querySelector("[data-inline-picker]"), null);
	assert.equal(input.value, "Two body [[not-a-target");
	assert.equal(
		page.calls.log.some((call) => call.method === "associateInlineLink"),
		false,
	);
	await page.user.keyboard("{Escape}");
	await waitFor(async () => assert.equal(await blockBody("blk_two"), "Two body [[not-a-target"));
});

it("retains a picked link for retry when its association write is refused", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	page.calls.refuse(AtlasKind, "associateInlineLink", new Error("Offline"));
	await page.user.click(within(row("edg_two")).getByText("Two body"));
	const input = activeTextarea();
	input.setSelectionRange(input.value.length, input.value.length);
	await page.user.type(input, " [[Gish");
	await page.screen.findAllByRole("option", { name: /Gish/ });
	await page.user.keyboard("{Enter}");
	const retry = await page.screen.findByRole("button", { name: "Retry save" });
	assert.equal(input.value, "Two body [[blk_gish|Gish]] ");
	assert.equal(await blockBody("blk_two"), "Two body");
	await page.user.click(retry);
	await waitFor(async () => assert.equal(await blockBody("blk_two"), "Two body [[blk_gish|Gish]] "));
	assert.equal((await findEdges("blk_two", "blk_gish", "mentions")).length, 1);
});

it("creates a missing target inline with explicit kind, cancels cleanly, and saves mentions on an existing bullet", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(within(row("edg_two")).getByText("Two body"));
	const input = activeTextarea();
	input.setSelectionRange(input.value.length, input.value.length);
	await page.user.type(input, " [[Mellon Collie");
	await page.screen.findByText("No matching blocks. Escape keeps your text.");
	await page.user.keyboard("{Enter}");
	assert.equal((await findBlocks("Mellon Collie")).length, 0);

	const picker = document.querySelector<HTMLElement>("[data-inline-picker]");
	assert.ok(picker);
	await page.user.click(within(picker).getByRole("button", { name: "Cancel" }));
	assert.equal(document.querySelector("[data-inline-picker]"), null);
	assert.equal(document.activeElement, input);
	assert.equal(input.value, "Two body [[Mellon Collie");
	assert.equal((await findBlocks("Mellon Collie")).length, 0);

	await page.user.type(input, "!");
	const reopened = await page.screen.findByRole("button", { name: "Create target block" });
	const pickerAgain = reopened.closest<HTMLElement>("[data-inline-picker]");
	assert.ok(pickerAgain);
	const kind = within(pickerAgain).getByRole("combobox", { name: "New target block kind" }) as HTMLSelectElement;
	fireEvent.change(kind, { target: { value: "entity" } });
	await page.user.click(reopened);

	await waitFor(() => assert.equal(input.value, "Two body [[blk_root_1|Mellon Collie!]] "));
	assert.equal(document.activeElement, input);
	assert.equal(input.selectionStart, input.value.length);
	await page.user.keyboard("rocks");
	await waitFor(async () => assert.equal(await blockBody("blk_two"), "Two body [[blk_root_1|Mellon Collie!]] rocks"));
	const created = await findBlocks("Mellon Collie!");
	assert.equal(created.length, 1);
	assert.equal(created[0]?.kind, "entity");
	assert.equal(created[0]?.space, "general");
	assert.equal((await findEdges("blk_two", "blk_root_1", "mentions")).length, 1);
	await page.user.keyboard("{Escape}");
	await within(row("edg_two")).findByRole("button", { name: "Mellon Collie!" });
});

it("creates a missing target inline for a brand-new bullet and saves both link and bullet atomically", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(page.screen.getByRole("button", { name: "Write a bullet…" }));
	await page.user.type(activeTextarea(), "Listen to [[Adore");
	const createBtn = await page.screen.findByRole("button", { name: "Create target block" });
	const picker = createBtn.closest<HTMLElement>("[data-inline-picker]");
	assert.ok(picker);
	const kind = within(picker).getByRole("combobox", { name: "New target block kind" }) as HTMLSelectElement;
	fireEvent.change(kind, { target: { value: "entity" } });
	await page.user.click(createBtn);

	await waitFor(() => assert.equal(activeTextarea().value, "Listen to [[blk_root_1|Adore]] "));
	await waitFor(() => assert.ok(row("edg_new_2")));
	await waitFor(async () => assert.equal(await blockBody("blk_new_2"), "Listen to [[blk_root_1|Adore]] "));
	assert.equal((await findEdges("blk_new_2", "blk_root_1", "mentions")).length, 1);
	assert.equal(page.calls.log.filter((call) => call.method === "createOutlineChild").length, 1);
	assert.equal(
		page.calls.log.some((call) => call.method === "associateInlineLink"),
		false,
	);
});

it("keeps picker open with error when creating a missing inline target fails, then succeeds on retry", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	page.calls.refuse(AtlasKind, "createBlock", new Error("Offline"));
	await page.user.click(within(row("edg_two")).getByText("Two body"));
	const input = activeTextarea();
	input.setSelectionRange(input.value.length, input.value.length);
	await page.user.type(input, " [[Siamese");
	const createBtn = await page.screen.findByRole("button", { name: "Create target block" });
	await page.user.click(createBtn);

	await page.screen.findByText("Offline");
	assert.equal(input.value, "Two body [[Siamese");
	assert.ok(document.querySelector("[data-inline-picker]"));

	await page.user.click(page.screen.getByRole("button", { name: "Create target block" }));
	await waitFor(() => assert.equal(input.value, "Two body [[blk_root_1|Siamese]] "));
	await waitFor(async () => assert.equal(await blockBody("blk_two"), "Two body [[blk_root_1|Siamese]] "));
	assert.equal((await findEdges("blk_two", "blk_root_1", "mentions")).length, 1);
});
