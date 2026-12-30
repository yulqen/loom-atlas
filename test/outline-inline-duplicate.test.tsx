import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { fireEvent, within } from "@testing-library/dom";
import { openOutline } from "./outline-helpers.ts";
import { ensureLoom, findEdges } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("disambiguates duplicate titles by kind and space before inserting the stable ID", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	const input = (await page.screen.findByRole("textbox", { name: "Quick capture" })) as HTMLTextAreaElement;
	fireEvent.input(input, { target: { value: "Thinking about [[" } });
	const picker = await page.screen.findByRole("searchbox", { name: "Quick link search" });
	fireEvent.input(picker, { target: { value: "Gish" } });
	const form = document.querySelector<HTMLElement>("[data-quick-picker]");
	assert.ok(form);
	await page.user.click(within(form).getByRole("button", { name: "Search" }));
	const general = await page.screen.findByRole("button", { name: /Gish entity · general/ });
	const work = await page.screen.findByRole("button", { name: /Gish thought · work/ });
	assert.ok(general);
	await page.user.click(work);
	assert.equal(input.value, "Thinking about [[blk_gish_duplicate|Gish]] ");
	await page.user.click(await page.screen.findByRole("button", { name: "Create root in general" }));
	await page.screen.findByText("Root created in general with inline associations.");
	assert.equal((await findEdges("blk_root_1", "blk_gish_duplicate", "mentions")).length, 1);
	assert.equal((await findEdges("blk_root_1", "blk_gish", "mentions")).length, 0);
});
