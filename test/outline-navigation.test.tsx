import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor, within } from "@testing-library/dom";
import { openOutline, row } from "./outline-helpers.ts";
import { blockBody, ensureLoom } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

function activeTextarea() {
	const input = document.activeElement;
	assert.ok(input instanceof HTMLTextAreaElement, "keyboard focus should be in a bullet textarea");
	return input;
}

it("navigates rows, expands/collapses with arrows, and supports viewers and Alt+Arrow reorder", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	row("edg_two").focus();

	await page.user.keyboard("{ArrowDown}");
	assert.equal(document.activeElement, row("edg_three"));

	await page.user.keyboard("{Home}");
	assert.equal(document.activeElement, row("edg_two"));

	await page.user.keyboard("{ArrowRight}");
	await page.screen.findByText("Four body");
	assert.equal(row("edg_two").getAttribute("aria-expanded"), "true");

	await page.user.keyboard("{ArrowRight}");
	assert.equal(document.activeElement, row("edg_four"));

	await page.user.keyboard("{ArrowLeft}");
	assert.equal(document.activeElement, row("edg_two"));

	await page.user.keyboard("{ArrowLeft}");
	await waitFor(() => assert.equal(document.querySelector('[data-outline-edge="edg_four"]'), null));

	await page.user.keyboard("{End}");
	assert.equal(document.activeElement, row("edg_three"));

	await page.user.keyboard("{Alt>}{ArrowUp}{/Alt}");
	await page.screen.findByText("Sibling order updated.");
	await waitFor(() => {
		const ids = [...document.querySelectorAll("[data-outline-row]")].map((item) =>
			item.getAttribute("data-outline-edge"),
		);
		assert.deepEqual(ids, ["edg_three", "edg_two"]);
	});

	await page.setRole("viewer");
	row("edg_three").focus();
	await page.user.keyboard("{ArrowDown}");
	assert.equal(document.activeElement, row("edg_two"));
});

it("moves smoothly across adjacent bullet editors with boundary arrows and discards empty drafts", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(within(row("edg_two")).getByText("Two body"));
	const first = activeTextarea();
	first.setSelectionRange(first.value.length, first.value.length);

	await page.user.keyboard("{ArrowDown}");
	const second = activeTextarea();
	assert.equal(second.closest("[data-outline-row]"), row("edg_three"));
	assert.equal(second.selectionStart, 0);

	await page.user.keyboard("{ArrowUp}");
	const back = activeTextarea();
	assert.equal(back.closest("[data-outline-row]"), row("edg_two"));
	assert.equal(back.selectionStart, back.value.length);

	await page.user.keyboard("{Enter}");
	assert.ok(document.querySelector("[data-outline-draft]"));
	await page.user.keyboard("{ArrowUp}");
	assert.equal(document.querySelector("[data-outline-draft]"), null);
	assert.equal(activeTextarea().closest("[data-outline-row]"), row("edg_two"));
	assert.equal(
		page.calls.log.some((call) => call.method === "createOutlineChild"),
		false,
	);
});

it("supports Home/End and Tab into missing-target creation inside the inline link picker without indenting", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(within(row("edg_two")).getByText("Two body"));
	const input = activeTextarea();
	input.setSelectionRange(input.value.length, input.value.length);
	await page.user.type(input, " [[Gish");
	const picker = await waitFor(() => {
		const element = document.querySelector<HTMLElement>("[data-inline-picker]");
		assert.ok(element);
		return element;
	});
	const options = await within(picker).findAllByRole("option");
	assert.equal(options.length, 3);

	await page.user.keyboard("{End}");
	assert.equal(options[2]?.getAttribute("aria-selected"), "true");
	await page.user.keyboard("{Home}");
	assert.equal(options[0]?.getAttribute("aria-selected"), "true");

	await page.user.type(input, " missing");
	await page.screen.findByRole("button", { name: "Create target block" });
	await page.user.keyboard("{Tab}");
	assert.equal(document.activeElement?.getAttribute("aria-label"), "New target block kind");
	assert.equal(row("edg_two").getAttribute("data-outline-depth"), "0");
	assert.equal(
		page.calls.log.some((call) => call.method === "moveOutlineChild"),
		false,
	);

	await page.user.keyboard("{Escape}");
	assert.equal(document.querySelector("[data-inline-picker]"), null);
	assert.equal(document.activeElement, input);
	await page.user.keyboard("{Escape}");
	await waitFor(async () => assert.equal(await blockBody("blk_two"), "Two body [[Gish missing"));
});
