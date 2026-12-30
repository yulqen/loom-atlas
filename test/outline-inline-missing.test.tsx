import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { openOutline } from "./outline-helpers.ts";
import { ensureLoom, findBlocks, findEdges } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("requires explicit create-or-cancel when an inline target search has no match", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	const input = (await page.screen.findByRole("textbox", { name: "Quick capture" })) as HTMLTextAreaElement;
	fireEvent.input(input, { target: { value: "I like [[" } });
	const picker = await page.screen.findByRole("searchbox", { name: "Quick link search" });
	fireEvent.input(picker, { target: { value: "Mellon Collie" } });
	const pickerForm = document.querySelector<HTMLElement>("[data-quick-picker]");
	assert.ok(pickerForm);
	await page.user.click(within(pickerForm).getByRole("button", { name: "Search" }));
	await page.screen.findByText("No matching block. Create one explicitly or cancel.");
	assert.equal((await findBlocks("Mellon Collie")).length, 0);
	await page.user.click(within(pickerForm).getByRole("button", { name: "Cancel" }));
	assert.equal(document.querySelector("[data-quick-picker]"), null);
	assert.equal((await findBlocks("Mellon Collie")).length, 0);

	fireEvent.input(input, { target: { value: "I really like [[" } });
	const reopened = await page.screen.findByRole("searchbox", { name: "Quick link search" });
	fireEvent.input(reopened, { target: { value: "Mellon Collie" } });
	const reopenedPicker = document.querySelector<HTMLElement>("[data-quick-picker]");
	assert.ok(reopenedPicker);
	await page.user.click(within(reopenedPicker).getByRole("button", { name: "Search" }));
	await page.screen.findByText("No matching block. Create one explicitly or cancel.");
	const kind = (await page.screen.findByRole("combobox", { name: "New target block kind" })) as HTMLSelectElement;
	fireEvent.change(kind, { target: { value: "entity" } });
	await page.user.click(within(reopenedPicker).getByRole("button", { name: "Create target block" }));
	await waitFor(() => assert.match(input.value, /\[\[blk_root_1\|Mellon Collie\]\]/));
	const created = await findBlocks("Mellon Collie");
	assert.equal(created.length, 1);
	assert.equal(created[0]?.kind, "entity");
	assert.equal(created[0]?.space, "general");
	await page.user.click(await page.screen.findByRole("button", { name: "Create root in general" }));
	await page.screen.findByText("Root created in general with inline associations.");
	assert.equal((await findEdges("blk_root_2", "blk_root_1", "mentions")).length, 1);
});
