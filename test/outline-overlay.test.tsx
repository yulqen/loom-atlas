import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { openOutline, row } from "./outline-helpers.ts";
import { ensureLoom } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("adds and explicitly removes a semantic overlay without removing child_of", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	const two = row("edg_two");
	await page.user.click(within(two).getByRole("button", { name: "Add overlay" }));
	const relation = (await page.screen.findByRole("combobox", { name: "Overlay relationship" })) as HTMLSelectElement;
	await waitFor(() => assert.ok([...relation.options].some((option) => option.value === "mentions")));
	relation.focus();
	fireEvent.change(relation, { target: { value: "mentions" } });
	await waitFor(() => assert.equal(relation.value, "mentions"));
	await page.user.click(await page.screen.findByRole("button", { name: "Save overlay" }));
	await waitFor(() => assert.match(row("edg_two").textContent ?? "", /mentions/));
	await page.user.click(within(row("edg_two")).getByRole("button", { name: "Remove overlay mentions" }));
	await waitFor(() => assert.doesNotMatch(row("edg_two").textContent ?? "", /mentions/));
	assert.ok(document.querySelector('[data-outline-edge="edg_two"]'));
	assert.equal(page.calls.log.filter((call) => call.method === "editLink").length, 2);
});
