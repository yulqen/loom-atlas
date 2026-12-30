import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor, within } from "@testing-library/dom";
import { openOutline, row } from "./outline-helpers.ts";
import { ensureLoom } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("creates a sibling and moves it with Enter, Tab, Shift+Tab, and reorder controls", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	const two = row("edg_two");
	two.focus();
	await page.user.keyboard("{Enter}");
	await page.screen.findByRole("heading", { name: "Add sibling" });
	await page.user.type(await page.screen.findByRole("textbox", { name: "New block title" }), "New sibling");
	await page.user.type(
		await page.screen.findByRole("textbox", { name: "New block content" }),
		"Created from the keyboard",
	);
	await page.user.click(await page.screen.findByRole("button", { name: "Create sibling" }));
	await page.screen.findByText("Block created in the outline.");
	await waitFor(() => assert.ok(document.querySelector('[data-outline-edge="edg_new_1"]')));
	const created = row("edg_new_1");
	assert.equal(created.getAttribute("data-outline-depth"), "0");

	created.focus();
	await page.user.keyboard("{Tab}");
	await page.screen.findByText("Block moved. Semantic overlays were preserved.");
	await waitFor(() => assert.equal(row("edg_new_1").getAttribute("data-outline-depth"), "1"));

	row("edg_new_1").focus();
	await page.user.keyboard("{Shift>}{Tab}{/Shift}");
	await waitFor(() => assert.equal(row("edg_new_1").getAttribute("data-outline-depth"), "0"));

	await page.user.click(within(row("edg_new_1")).getByRole("button", { name: "Move up New sibling" }));
	await page.screen.findByText("Sibling order updated.");
	await waitFor(() => {
		const ids = [...document.querySelectorAll("[data-outline-row]")].map((row) =>
			row.getAttribute("data-outline-edge"),
		);
		assert.deepEqual(ids, ["edg_new_1", "edg_two", "edg_four", "edg_three"]);
	});
	const methods = page.calls.log.map((call) => call.method);
	assert.equal(methods.filter((method) => method === "createOutlineChild").length, 1);
	assert.equal(methods.filter((method) => method === "moveOutlineChild").length, 2);
	assert.equal(methods.filter((method) => method === "reorderOutlineChildren").length, 1);
});
