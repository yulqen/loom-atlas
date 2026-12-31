import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { openOutline, row } from "./outline-helpers.ts";
import { ensureLoom } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("keeps an untitled bullet body-only in Focus and leaves its optional title blank in Edit", async () => {
	const page = await componentPage({ as: "editor", viewport: { width: 1280, height: 900, phone: false } });
	await openOutline(page);
	await page.user.click(page.screen.getByRole("button", { name: "Write a bullet…" }));
	await page.user.keyboard("Body only");
	await waitFor(() => assert.ok(row("edg_new_1")));
	await page.user.keyboard("{Escape}");
	await page.user.click(await page.screen.findByRole("button", { name: "Focus" }));
	const search = await page.screen.findByRole("textbox", { name: "Search blocks" });
	await page.user.type(search, "Body only");
	await page.user.click(await page.screen.findByRole("button", { name: "Search" }));
	const result = await page.screen.findByRole("button", { name: /Body only/ });
	await page.user.click(result);
	await waitFor(() =>
		assert.equal(
			document.querySelector("[data-atlas-neighborhood]")?.getAttribute("data-atlas-neighborhood"),
			"blk_new_1",
		),
	);
	const center = document.querySelector("[data-atlas-center]");
	assert.ok(center);
	assert.equal((center.textContent?.match(/Body only/g) ?? []).length, 1);
	assert.equal(center.querySelector("[data-card-title]"), null);
	await page.user.click(center.querySelector('button[aria-label="Edit block"]')!);
	const title = await page.screen.findByRole("textbox", { name: "Title" });
	assert.equal((title as HTMLInputElement).value, "");
	await page.user.click(await page.screen.findByRole("button", { name: "Cancel" }));
	await page.user.click(await page.screen.findByRole("button", { name: "Outline" }));
	await page.screen.findByText("Body only");
});
