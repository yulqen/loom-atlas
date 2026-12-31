import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { within } from "@testing-library/dom";
import { bulletAction, openOutline, row } from "./outline-helpers.ts";
import { ensureLoom, seedLegacyOutlineCycle } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("loads children lazily, reveals overlays, and returns to the prior root with Back", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.screen.findByText("Two");
	await page.screen.findByText("Open question");
	await page.screen.findByText("answers");

	const two = row("edg_two");
	await page.user.click(within(two).getByRole("button", { name: "Expand Two" }));
	await page.screen.findByText("Four");
	await bulletAction(page, two, "Hoist");
	await page.screen.findByRole("heading", { name: "Two" });
	await page.user.click(await page.screen.findByRole("button", { name: "Back" }));
	await page.screen.findByRole("heading", { name: "One" });
	await page.screen.findByText("Two");
	await page.screen.findByText("Open question");
});

it("dismisses root search with Escape without choosing a block", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	const picker = within(page.screen.getByRole("region", { name: "Find a root block" }));
	const input = picker.getByRole<HTMLInputElement>("searchbox", { name: "Search for a block…" });
	await page.user.type(input, "Gish");
	const result = await picker.findByRole("button", { name: /^Gish entity/ });
	result.focus();
	await page.user.keyboard("{Escape}");
	assert.equal(picker.queryByRole("button", { name: /^Gish/ }), null);
	assert.equal(document.activeElement, input);
	assert.equal(input.value, "Gish");
	assert.ok(page.screen.getByRole("heading", { name: "One" }));
	await page.user.keyboard("{ArrowDown}");
	await picker.findByRole("button", { name: /^Gish entity/ });
	await page.user.keyboard("{Escape}");
	assert.equal(picker.queryByRole("button", { name: /^Gish/ }), null);

	await page.user.click(input);
	const scrollbox = await picker.findByRole("region", { name: "Block search results" });
	scrollbox.focus();
	assert.equal(document.activeElement, scrollbox);
	await page.user.keyboard("{Escape}");
	assert.equal(picker.queryByRole("region", { name: "Block search results" }), null);
	assert.equal(document.activeElement, input);

	await page.user.keyboard("{ArrowDown}");
	await picker.findByRole("button", { name: /^Gish entity/ });
	input.blur(); // A click on the results scrollbar may leave no focused control.
	assert.equal(document.activeElement, document.body);
	await page.user.keyboard("{Escape}");
	assert.equal(picker.queryByRole("region", { name: "Block search results" }), null);
	assert.equal(document.activeElement, input);

	await page.user.click(input);
	await picker.findByRole("button", { name: /^Gish entity/ });
	row("edg_two").focus();
	await page.user.keyboard("{Escape}");
	assert.equal(picker.queryByRole("region", { name: "Block search results" }), null);
	assert.equal(document.activeElement, row("edg_two"));

	await page.user.click(input);
	await picker.findByRole("button", { name: /^Gish entity/ });
	await page.user.click(page.screen.getByRole("heading", { name: "One" }));
	assert.equal(picker.queryByRole("region", { name: "Block search results" }), null);
});

it("ends a legacy structural cycle at a non-expandable back-reference", async () => {
	await seedLegacyOutlineCycle();
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	const tree = page.screen.getByRole("tree", { name: "Outline" });
	await page.user.click(within(row("edg_two")).getByRole("button", { name: "Expand Two" }));
	const expandFour = await within(tree).findByRole("button", { name: "Expand Four" });
	await page.user.click(expandFour);
	await within(tree).findByText("Cycle back-reference");
	const backReference = row("edg_legacy_cycle");
	assert.equal(backReference.getAttribute("aria-level"), "3");
	assert.equal(backReference.hasAttribute("aria-expanded"), false);
	assert.equal(within(backReference).queryByRole("button", { name: /^(Expand|Collapse)/ }), null);
	const treeEdges = () =>
		within(tree)
			.getAllByRole("treeitem")
			.map((item) => item.getAttribute("data-outline-edge"));
	assert.deepEqual(treeEdges(), ["edg_two", "edg_four", "edg_legacy_cycle", "edg_three"]);
	const reads = () => page.calls.log.filter((call) => call.method === "outlineChildren").length;
	const before = reads();
	backReference.focus();
	await page.user.keyboard("{ArrowRight}");
	assert.equal(document.activeElement, backReference);
	await page.user.keyboard("{ArrowLeft}");
	assert.equal(document.activeElement, row("edg_four"));
	assert.equal(reads(), before);
	assert.deepEqual(treeEdges(), ["edg_two", "edg_four", "edg_legacy_cycle", "edg_three"]);
});
