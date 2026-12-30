import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { openOutline } from "./outline-helpers.ts";
import { ensureLoom } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("switches directly between the Focus and Outline views of the same Atlas", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.user.click(await page.screen.findByRole("link", { name: "Focus" }));
	await page.screen.findByRole("textbox", { name: "Search blocks" });
	await page.user.click(await page.screen.findByRole("link", { name: "Outline" }));
	await page.screen.findByRole("textbox", { name: "Root block ID" });
});
