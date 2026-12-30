import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { openOutline, row } from "./outline-helpers.ts";
import { blockBody, ensureLoom, findEdges } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("renders the target's current title after rename while keeping the stable raw ID and cached label", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	const two = row("edg_two");
	await page.user.click(within(two).getByRole("button", { name: "Link distant block" }));
	const picker = await page.screen.findByRole("searchbox", { name: "Association target search" });
	fireEvent.input(picker, { target: { value: "Gish" } });
	const search = document.querySelector<HTMLElement>("[data-association-search]");
	assert.ok(search);
	await page.user.click(within(search).getByRole("button", { name: "Search" }));
	await page.user.click(await page.screen.findByRole("button", { name: /Gish entity · general/ }));
	await page.user.click(await page.screen.findByRole("button", { name: "Save inline link" }));
	await waitFor(() => assert.ok(within(row("edg_two")).queryByRole("button", { name: "Gish" })));
	assert.equal((await findEdges("blk_two", "blk_gish", "mentions")).length, 1);
	assert.match((await blockBody("blk_two")) ?? "", /\[\[blk_gish\|Gish\]\]/);

	await page.user.click(within(row("edg_two")).getByRole("button", { name: "Gish" }));
	await page.screen.findByRole("heading", { name: "Gish" });
	await page.user.click(await page.screen.findByRole("button", { name: "Edit" }));
	const title = await page.screen.findByRole("textbox", { name: "Title" });
	await page.user.clear(title);
	await page.user.type(title, "Gish (Remastered)");
	await page.user.click(await page.screen.findByRole("button", { name: "Save changes" }));
	await waitFor(() => assert.equal(document.querySelector("dialog[open]"), null));
	await page.user.click(await page.screen.findByRole("button", { name: "Back" }));
	await page.screen.findByRole("heading", { name: "One" });
	await waitFor(() => assert.ok(within(row("edg_two")).queryByRole("button", { name: "Gish (Remastered)" })));
	assert.match((await blockBody("blk_two")) ?? "", /\[\[blk_gish\|Gish\]\]/);
});
