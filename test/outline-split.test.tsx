import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { AtlasKind } from "../contract.ts";
import { openOutline, row } from "./outline-helpers.ts";
import { blockBody, ensureLoom, findBlocks, findEdges, setSplitSupport } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

const editRow = async (edge: string, offset: number) => {
	row(edge).focus();
	fireEvent.keyDown(row(edge), { key: "F2" });
	await waitFor(() => assert.ok(document.activeElement instanceof HTMLTextAreaElement));
	const input = document.activeElement;
	assert.ok(input instanceof HTMLTextAreaElement);
	input.setSelectionRange(offset, offset);
	return input;
};

it("splits an edited parent atomically, keeps the subtree and relationships, and types ahead of the response", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(within(row("edg_two")).getByRole("button", { name: "Expand Two" }));
	await page.screen.findByText("Four");
	const slow = page.calls.holdAnswer(AtlasKind, "splitOutlineChild");
	const input = await editRow("edg_two", 0);
	await page.user.keyboard("New ");
	input.setSelectionRange(8, 8);
	await page.user.keyboard("{Enter}");
	const suffix = (await page.screen.findByRole("textbox", { name: "New bullet" })) as HTMLTextAreaElement;
	assert.equal(document.activeElement, suffix);
	assert.equal(suffix.value, "body");
	assert.equal(suffix.selectionStart, 0);
	await slow.answered;
	assert.equal(await blockBody("blk_two"), "New Two ");
	assert.equal(await blockBody("blk_new_1"), "body");
	await page.user.keyboard("with ");
	try {
		assert.equal(suffix.value, "with body");
	} finally {
		slow.release();
	}
	await waitFor(() => assert.ok(row("edg_new_1")));
	assert.equal(document.activeElement, suffix);
	await waitFor(async () => assert.equal(await blockBody("blk_new_1"), "with body"));
	assert.equal((await findBlocks("Two"))[0]?.id, "blk_two");
	assert.equal((await findEdges("blk_four", "blk_two", "child_of")).length, 1);
	assert.equal((await findEdges("blk_pumpkins", "blk_two", "inspires")).length, 1);
	assert.equal((await findEdges("blk_new_1", "blk_one", "child_of"))[0]?.position, 1);
	assert.equal(
		page.calls.log.some((call) => call.method === "createOutlineChild"),
		false,
	);
	await page.user.keyboard("{Escape}");
	await page.user.click(await page.screen.findByRole("button", { name: "Focus" }));
	await page.user.click(await page.screen.findByRole("button", { name: "Outline" }));
	await page.screen.findByText("with body");
	assert.equal((await findBlocks("")).length, 1);
});

it("rejects a split inside a link, then keeps both portions on refusal and retries without a prefix patch", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	const input = await editRow("edg_three", 25);
	await page.user.keyboard("{Enter}");
	assert.equal(document.activeElement, input);
	await page.screen.findByText(/outside a link/);
	assert.equal(
		page.calls.log.some((call) => call.method === "splitOutlineChild"),
		false,
	);
	page.calls.refuse(AtlasKind, "splitOutlineChild", new Error("Offline"));
	input.setSelectionRange(19, 19);
	await page.user.keyboard("{Enter}");
	const retry = await page.screen.findByRole("button", { name: "Retry save" });
	assert.equal(await blockBody("blk_three"), "Open question body [[blk_gish|Gish]]");
	assert.equal((document.activeElement as HTMLTextAreaElement).value, "[[blk_gish|Gish]]");
	await page.user.click(retry);
	await waitFor(() => assert.ok(row("edg_new_1")));
	assert.equal(await blockBody("blk_three"), "Open question body ");
	await within(row("edg_new_1")).findByRole("button", { name: "Gish" });
	assert.equal((await findEdges("blk_new_1", "blk_gish", "mentions")).length, 1);
	assert.equal((await findEdges("blk_three", "blk_one", "answers")).length, 1);
	assert.equal(
		page.calls.log.some((call) => call.method === "updateBlock"),
		false,
	);
});

it("keeps boundary Enter available on an older Loom without attempting a split", async () => {
	await setSplitSupport(false);
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	const input = await editRow("edg_two", 3);
	await page.user.keyboard("{Enter}");
	await page.screen.findByText(/needs the outline split update/);
	assert.equal(input.value, "Two body");
	assert.equal(
		page.calls.log.some((call) => call.method === "splitOutlineChild"),
		false,
	);
	input.setSelectionRange(input.value.length, input.value.length);
	await page.user.keyboard("{Enter}New");
	await waitFor(() => assert.ok(row("edg_new_1")));
});
