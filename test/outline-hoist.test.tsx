import { afterEach, beforeEach, it } from "node:test";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { within } from "@testing-library/dom";
import { openOutline, row } from "./outline-helpers.ts";
import { ensureLoom } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("loads children lazily, reveals overlays, and hoists with breadcrumbs", async () => {
	const page = await componentPage({ as: "editor" });
	await openOutline(page);
	await page.screen.findByText("Two");
	await page.screen.findByText("Open question");
	await page.screen.findByText("answers");

	const two = row("edg_two");
	await page.user.click(within(two).getByRole("button", { name: "Expand Two" }));
	await page.screen.findByText("Four");
	await page.user.click(within(two).getByRole("button", { name: "Hoist" }));
	await page.screen.findByRole("heading", { name: "Two" });
	await page.user.click(await page.screen.findByRole("button", { name: "Back" }));
	await page.screen.findByRole("heading", { name: "One" });
	await page.screen.findByText("Two");
	await page.screen.findByText("Open question");
});
