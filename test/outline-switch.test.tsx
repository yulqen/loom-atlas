import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { HostedView } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type AtlasId, AtlasKind, AtlasView } from "../contract.ts";
import { ensureLoom } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("switches Focus and Outline through the existing host pane and keeps its root", async () => {
	const page = await componentPage({ as: "editor" });
	const machine = (await page.things.placesIn(page.pi)).find((row) => row.kind === ThisDevice.name)?.thing;
	assert.ok(machine);
	const atlas = await page.make(AtlasKind, { name: "Split Atlas", input: { machine } });
	const Pane = ({ thing }: { thing: AtlasId }) => {
		const [piece, setPiece] = useState<readonly string[]>(["blk_one"]);
		return (
			<section data-test-atlas-pane>
				<HostedView
					target={{ kind: "thing", workspace: page.team, thing }}
					view={AtlasView}
					piece={piece}
					onPiece={setPiece}
				/>
			</section>
		);
	};
	page.render(
		<>
			<aside>Chat stays open</aside>
			<Pane thing={atlas} />
		</>,
	);
	await page.screen.findByRole("heading", { name: "One" });
	const pane = document.querySelector("[data-test-atlas-pane]");
	const moves = page.moves.length;
	await page.user.click(await page.screen.findByRole("button", { name: "Outline" }));
	const field = (await page.screen.findByRole("textbox", { name: "Root block ID" })) as HTMLInputElement;
	assert.equal(field.value, "blk_one");
	assert.equal(field.closest("[data-test-atlas-pane]"), pane);
	await page.user.click(await page.screen.findByRole("button", { name: "Focus" }));
	await page.screen.findByRole("textbox", { name: "Search blocks" });
	assert.equal(document.querySelector("[data-test-atlas-pane]"), pane);
	assert.ok(page.screen.getByText("Chat stays open"));
	assert.equal(page.moves.length, moves);
});
