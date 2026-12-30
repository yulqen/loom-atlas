import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { openOutline, row } from "./outline-helpers.ts";
import { ensureLoom, findEdges } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("adds an inline link to an existing block atomically and hoists through it", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	const two = row("edg_two");
	await page.user.click(within(two).getByRole("button", { name: "Link distant block" }));
	const picker = await page.screen.findByRole("searchbox", { name: "Association target search" });
	fireEvent.input(picker, { target: { value: "Gish" } });
	const search = document.querySelector<HTMLElement>("[data-association-search]");
	assert.ok(search);
	await page.user.click(within(search).getByRole("button", { name: "Search" }));
	await page.user.click(await page.screen.findByRole("button", { name: /Gish.*entity/ }));
	const relation = (await page.screen.findByRole("combobox", { name: "Overlay relationship" })) as HTMLSelectElement;
	await waitFor(() => assert.ok([...relation.options].some((option) => option.value === "mentions")));
	assert.equal(relation.value, "mentions");
	await page.user.click(await page.screen.findByRole("button", { name: "Save inline link" }));
	await waitFor(() => assert.ok(within(row("edg_two")).queryByRole("button", { name: "Gish" })));
	const edges = await findEdges("blk_two", "blk_gish", "mentions");
	assert.equal(edges.length, 1);
	await page.user.click(within(row("edg_two")).getByRole("button", { name: "Gish" }));
	await page.screen.findByRole("heading", { name: "Gish" });
});
