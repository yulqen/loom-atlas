import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { openOutline } from "./outline-helpers.ts";
import { ensureLoom, findEdges } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("creates a general root with atomic mentions links and preserves the edge after text deletion", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	const input = (await page.screen.findByRole("textbox", { name: "Quick capture" })) as HTMLTextAreaElement;
	fireEvent.input(input, { target: { value: "I love [[" } });
	const picker = await page.screen.findByRole("searchbox", { name: "Quick link search" });
	fireEvent.input(picker, { target: { value: "Gish" } });
	const pickerForm = document.querySelector<HTMLElement>("[data-quick-picker]");
	assert.ok(pickerForm);
	await page.user.click(within(pickerForm).getByRole("button", { name: "Search" }));
	await page.user.click(await page.screen.findByRole("button", { name: /Gish.*entity/ }));
	assert.equal(input.value, "I love [[blk_gish|Gish]] ");
	await page.user.click(await page.screen.findByRole("button", { name: "Create root in general" }));
	await page.screen.findByText("Root created in general with inline associations.");
	await page.user.click(await page.screen.findByRole("button", { name: "Gish" }));
	await page.screen.findByRole("heading", { name: "Gish" });
	await page.user.click(await page.screen.findByRole("button", { name: "Back" }));

	await waitFor(() => assert.ok(document.querySelector("[data-outline-root]")));
	const root = document.querySelector<HTMLElement>("[data-outline-root]");
	assert.ok(root);
	await page.user.click(within(root).getByRole("button", { name: "Edit" }));
	const content = await page.screen.findByRole("textbox", { name: "Content" });
	await page.user.clear(content);
	await page.user.type(content, "No link now");
	await page.user.click(await page.screen.findByRole("button", { name: "Save changes" }));
	await waitFor(() => assert.equal(document.querySelector("dialog[open]"), null));
	const edges = await findEdges("blk_root_1", "blk_gish", "mentions");
	assert.equal(edges.length, 1);
	assert.equal(edges[0].rel, "mentions");
});
