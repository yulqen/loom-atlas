import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { type ComponentPage, closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor, within } from "@testing-library/dom";
import { AtlasKind } from "../contract.ts";
import { bulletAction, openOutline, row } from "./outline-helpers.ts";
import { ensureLoom, findEdges, isArchived, seedExtraSibling } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

function rootHeader() {
	const root = document.querySelector<HTMLElement>("[data-outline-root]");
	assert.ok(root);
	return within(root);
}

async function confirmDelete(page: ComponentPage) {
	const dialog = within(await page.screen.findByRole("dialog", { name: "Delete block" }));
	await page.user.click(dialog.getByRole("button", { name: "Confirm delete" }));
}

it("confirms and undoes a branch archive without removing descendants or structural links", async () => {
	await seedExtraSibling();
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(await within(row("edg_two")).findByRole("button", { name: "Expand Two" }));
	await page.screen.findByRole("treeitem", { name: "Four" });
	await bulletAction(page, row("edg_two"), "Delete");
	const dialog = within(await page.screen.findByRole("dialog", { name: "Delete block" }));
	assert.ok(dialog.getByText(/Descendants are not deleted/));
	await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
	assert.equal(
		page.calls.log.some((call) => call.method === "archiveBlock"),
		false,
	);

	await bulletAction(page, row("edg_two"), "Delete");
	await confirmDelete(page);
	const undo = await page.screen.findByRole("button", { name: "Undo delete" });
	assert.equal(page.screen.queryByRole("treeitem", { name: "Two" }), null);
	assert.equal(page.screen.queryByRole("treeitem", { name: "Four" }), null);
	assert.equal(await isArchived("blk_two"), true);
	assert.equal(await isArchived("blk_four"), false);
	assert.equal((await findEdges("blk_two", "blk_one", "child_of")).length, 1);
	assert.equal((await findEdges("blk_four", "blk_two", "child_of")).length, 1);
	assert.equal((await findEdges("blk_pumpkins", "blk_two", "inspires")).length, 1);

	await bulletAction(page, row("edg_five"), "Move up Five");
	await page.screen.findByText("Sibling order updated.");
	await waitFor(() => assert.deepEqual(page.screen.getAllByRole("treeitem"), [row("edg_five"), row("edg_three")]));
	await page.user.click(undo);
	await page.screen.findByRole("treeitem", { name: "Two" });
	assert.equal(await isArchived("blk_two"), false);
	await page.user.click(within(row("edg_two")).getByRole("button", { name: "Expand Two" }));
	await page.screen.findByRole("treeitem", { name: "Four" });
});

it("returns to the prior root after deleting a hoisted block", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await bulletAction(page, row("edg_two"), "Hoist");
	await page.screen.findByRole("heading", { name: "Two" });
	await page.user.click(rootHeader().getByRole("button", { name: "Delete" }));
	await confirmDelete(page);
	await page.screen.findByRole("heading", { name: "One" });
	await page.screen.findByRole("button", { name: "Undo delete" });
	assert.equal(rootHeader().queryByRole("button", { name: "Back" }), null);
	assert.equal(await isArchived("blk_four"), false);
});

it("keeps the block in place on a refused archive, and falls back to search after deleting the entry root", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(rootHeader().getByRole("button", { name: "Delete" }));
	page.calls.refuse(AtlasKind, "archiveBlock", new Error("Archive refused"));
	await confirmDelete(page);
	await within(page.screen.getByRole("dialog")).findByText(/Archive refused/);
	assert.equal(await isArchived("blk_one"), false);
	await confirmDelete(page);
	const undo = await page.screen.findByRole("button", { name: "Undo delete" });
	await waitFor(() => assert.equal(page.screen.queryByRole("heading", { name: "One" }), null));
	assert.ok(page.screen.getByRole("searchbox", { name: "Search for a block…" }));
	await page.user.click(undo);
	await page.screen.findByRole("heading", { name: "One" });
});

it("does not offer Delete to viewers", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.setRole("viewer");
	await waitFor(() => assert.equal(rootHeader().queryByRole("button", { name: "Delete" }), null));
	const bullet = within(row("edg_two"));
	await page.user.click(bullet.getByRole("button", { name: /^Bullet actions:/ }));
	assert.equal(bullet.queryByRole("button", { name: "Delete" }), null);
});

it("keeps the Back action available when a retained inline link points to an archived block", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	const search = page.screen.getByRole("searchbox", { name: "Search for a block…" });
	await page.user.type(search, "Gish");
	await page.user.click(await page.screen.findByRole("button", { name: /^Gish entity/ }));
	await page.screen.findByRole("heading", { name: "Gish" });
	await page.user.click(rootHeader().getByRole("button", { name: "Delete" }));
	await confirmDelete(page);
	await page.screen.findByRole("button", { name: "Undo delete" });
	await page.user.type(search, "One");
	await page.user.click(await page.screen.findByRole("button", { name: /^One thought/ }));
	await page.user.click(await page.screen.findByRole("button", { name: "Gish" }));
	await page.screen.findByText(/This block is archived/);
	await page.user.click(page.screen.getByRole("button", { name: "Back" }));
	await page.screen.findByRole("heading", { name: "One" });
});
