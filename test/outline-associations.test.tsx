import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor, within } from "@testing-library/dom";
import { openOutline, row } from "./outline-helpers.ts";
import { ensureLoom, findEdges } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("shows legacy distant associations, hoists through them, and removes them without touching child_of", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(within(row("edg_two")).getByRole("button", { name: "Associations" }));
	const panel = document.querySelector<HTMLElement>('[data-association-panel="blk_two"]');
	assert.ok(panel);
	await waitFor(() => assert.match(panel.textContent ?? "", /inspires/));
	assert.match(panel.textContent ?? "", /legacy rationale/);
	await page.user.click(within(panel).getByRole("button", { name: "Smashing Pumpkins" }));
	await page.screen.findByRole("heading", { name: "Smashing Pumpkins" });
	await page.user.click(await page.screen.findByRole("button", { name: "Back" }));
	await page.screen.findByRole("heading", { name: "One" });

	await page.user.click(within(row("edg_two")).getByRole("button", { name: "Associations" }));
	const reopened = document.querySelector<HTMLElement>('[data-association-panel="blk_two"]');
	assert.ok(reopened);
	await waitFor(() => assert.match(reopened.textContent ?? "", /inspires/));
	await page.user.click(within(reopened).getByRole("button", { name: "Remove association inspires" }));
	await waitFor(() => assert.match(reopened.textContent ?? "", /No semantic associations/));
	assert.equal((await findEdges("blk_pumpkins", "blk_two", "inspires")).length, 0);
	assert.equal((await findEdges("blk_two", "blk_one", "child_of")).length, 1);
	assert.ok(row("edg_two"));
});
