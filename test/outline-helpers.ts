import assert from "node:assert/strict";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ComponentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { within } from "@testing-library/dom";
import { type AtlasId, AtlasKind, AtlasOutlineView } from "../contract.ts";

export async function openOutline(page: ComponentPage): Promise<AtlasId> {
	const machine = (await page.things.placesIn(page.pi)).find((row) => row.kind === ThisDevice.name)?.thing;
	assert.ok(machine, "This device is seeded");
	const atlas = await page.make(AtlasKind, { name: "amp", input: { machine } });
	page.show(atlas, AtlasOutlineView);
	const search = await page.screen.findByRole("searchbox", { name: "Search for a block…" });
	await page.user.type(search, "One");
	await page.user.click(await page.screen.findByRole("button", { name: /^One thought/ }));
	await page.screen.findByRole("heading", { name: "One" });
	return atlas;
}

export function row(edgeId: string): HTMLElement {
	const element = document.querySelector<HTMLElement>(`[data-outline-edge="${edgeId}"]`);
	assert.ok(element, `missing outline row ${edgeId}`);
	return element;
}

export async function bulletAction(page: ComponentPage, item: HTMLElement, name: string) {
	const toggle = within(item).getByRole("button", { name: /^Bullet actions:/ });
	if (toggle.getAttribute("aria-expanded") !== "true") await page.user.click(toggle);
	await page.user.click(within(item).getByRole("button", { name }));
}
