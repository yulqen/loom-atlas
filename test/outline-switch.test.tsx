import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { HostedView } from "@earendil-works/pi-roam/v1/web";
import { waitFor, within } from "@testing-library/dom";
import { useState } from "react";
import { type AtlasId, AtlasKind, AtlasView } from "../contract.ts";
import { ensureLoom, findEdges, seedRootConnections } from "./outline-view.node.ts";

beforeEach(ensureLoom);
afterEach(closePage);

it("switches Focus and Outline in place, with related blocks separate from structural children", async () => {
	await seedRootConnections();
	const page = await componentPage({ as: "editor" });
	const machine = (await page.things.placesIn(page.pi)).find((row) => row.kind === ThisDevice.name)?.thing;
	assert.ok(machine);
	const atlas = await page.make(AtlasKind, { name: "Split Atlas", input: { machine } });
	const Pane = ({ thing }: { thing: AtlasId }) => {
		const [piece, setPiece] = useState<readonly string[]>(["blk_one"]);
		return (
			<section data-test-atlas-pane style={{ overflowY: "auto", height: "260px" }}>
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
	const pane = document.querySelector<HTMLElement>("[data-test-atlas-pane]");
	assert.ok(pane);
	const moves = page.moves.length;
	await page.user.click(await page.screen.findByRole("button", { name: "Outline" }));
	const search = await page.screen.findByRole("searchbox", { name: "Search for a block…" });
	assert.equal(search.closest("[data-test-atlas-pane]"), pane);
	await page.screen.findByRole("heading", { name: "One" });
	assert.equal(page.screen.queryByRole("textbox", { name: "Root block ID" }), null);
	assert.equal(page.screen.queryByText(/^Click text or press F2/), null);
	assert.equal(page.screen.queryByRole("textbox", { name: "Quick capture" }), null);
	assert.equal(page.screen.queryByRole("button", { name: "Back" }), null);

	const related = await page.screen.findByRole("region", { name: "Related blocks" });
	const toggle = within(related).getByRole("button", { name: "Related (2)" });
	assert.equal(toggle.getAttribute("aria-expanded"), "false");
	assert.equal(within(related).queryByRole("button", { name: "Smashing Pumpkins" }), null);
	const tree = page.screen.getByRole("tree", { name: "Outline" });
	assert.equal(within(tree).getAllByRole("treeitem").length, 2);
	assert.ok(!tree.contains(related));
	await page.user.click(toggle);
	assert.ok(within(related).getByText("Incoming · inspires"));
	assert.ok(within(related).getByText("Outgoing · mentions"));
	const longLink = within(related).getByRole("button", { name: /^An untitled related block/ });
	const longLinkStyle = getComputedStyle(longLink);
	assert.equal(longLinkStyle.whiteSpace, "nowrap");
	assert.equal(longLinkStyle.textOverflow, "ellipsis");
	assert.equal(longLinkStyle.textAlign, "start");
	assert.ok(longLink.scrollWidth > longLink.clientWidth, "long previews are clipped, not wrapped");
	const badge = within(related).getByText("Incoming · answers");
	assert.ok(badge.getBoundingClientRect().left >= longLink.getBoundingClientRect().right);
	await page.user.click(within(tree).getByRole("button", { name: "Expand Two" }));
	await within(tree).findByRole("treeitem", { name: "Four" });
	const target = within(related).getByRole("button", { name: "Smashing Pumpkins" });
	target.scrollIntoView({ block: "center" });
	const previousScroll = pane.scrollTop;
	assert.ok(previousScroll > 0);
	await page.user.click(target);
	await page.screen.findByRole("heading", { name: "Smashing Pumpkins" });
	assert.equal(pane.scrollTop, 0);
	const neighborToggle = await page.screen.findByRole("button", { name: "Related (2)" });
	assert.equal(neighborToggle.getAttribute("aria-expanded"), "true");
	const write = page.screen.getByRole("button", { name: "Write a bullet…" });
	const rootBody = page.screen.getByText("Smashing Pumpkins body");
	assert.ok(rootBody.compareDocumentPosition(write) & Node.DOCUMENT_POSITION_FOLLOWING);
	assert.ok(write.compareDocumentPosition(neighborToggle) & Node.DOCUMENT_POSITION_FOLLOWING);
	write.focus();
	await page.user.keyboard("{Enter}");
	assert.ok(document.activeElement instanceof HTMLTextAreaElement);
	assert.ok(document.activeElement.closest("[data-outline-draft]"));
	await page.user.keyboard("{Escape}");
	assert.equal(document.querySelector("[data-outline-draft]"), null);
	assert.equal(page.calls.log.filter((call) => call.method === "createOutlineChild").length, 0);
	assert.ok(page.screen.getByRole("button", { name: "One" }));
	assert.equal((await findEdges("blk_pumpkins", "blk_one", "child_of")).length, 0);
	assert.equal((await findEdges("blk_pumpkins", "blk_one", "inspires")).length, 1);
	assert.equal(page.screen.queryByRole("navigation", { name: "Back" }), null);
	const rootHeader = document.querySelector<HTMLElement>("[data-outline-root]");
	assert.ok(rootHeader);
	const relatedRead = page.calls.holdAnswer(AtlasKind, "neighborhood");
	await page.user.click(within(rootHeader).getByRole("button", { name: "Back" }));
	await relatedRead.answered;
	await page.screen.findByRole("heading", { name: "One" });
	assert.equal(page.screen.queryByRole("button", { name: "Back" }), null);
	await page.screen.findByRole("treeitem", { name: "Four" });
	assert.equal(page.screen.queryByRole("button", { name: "Related (2)" }), null);
	relatedRead.release();
	assert.equal(
		(await page.screen.findByRole("button", { name: "Related (2)" })).getAttribute("aria-expanded"),
		"true",
	);
	const resumed = within(await page.screen.findByRole("region", { name: "Related blocks" })).getByRole("button", {
		name: "Smashing Pumpkins",
	});
	await waitFor(() => {
		assert.equal(document.activeElement, resumed);
		assert.ok(
			Math.abs(pane.scrollTop - previousScroll) <= 1,
			`expected scroll ${previousScroll}, got ${pane.scrollTop}`,
		);
	});

	await page.user.click(await page.screen.findByRole("button", { name: "Focus" }));
	await page.screen.findByRole("textbox", { name: "Search blocks" });
	assert.equal(document.querySelector("[data-test-atlas-pane]"), pane);
	assert.ok(page.screen.getByText("Chat stays open"));
	assert.equal(page.moves.length, moves);
});
