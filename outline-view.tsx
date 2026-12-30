// The Outline brainstorming view: lazy child loading, hoisting, keyboard Move,
// and explicit semantic overlays over the V9 Atlas contract.
import { Button, Text } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	NotAvailable,
	type ThingViewProps,
	useAction,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, useEffect, useEffectEvent, useMemo, useState } from "react";
import { type Block, BlockEditor, type Held } from "./block-editor.tsx";
import {
	type AtlasKind,
	AtlasView,
	BLOCK_KINDS,
	type NeighborhoodResult,
	type OutlineChildrenResult,
	type OutlineChildSummary,
	type OutlineEdgeSummary,
} from "./contract.ts";
import type { FocusMode } from "./focus-route.ts";
import { inlineLinkTargets, stringifyInlineLink } from "./inline-links.ts";
import { InlineText } from "./inline-text.tsx";
import { BlockPicker, useRelations } from "./link-pickers.tsx";
import { messages } from "./messages.ts";
import styles from "./outline-view.module.css";
import { QuestionStatus } from "./question-status.tsx";
import { blockTitle } from "./view-state.ts";

export const OUTLINE_READ = ["machine"] as const;

type ScreenProps = ThingViewProps<typeof AtlasKind, typeof OUTLINE_READ, FocusMode>;
type Page = Static<typeof OutlineChildrenResult>;
type Child = Static<typeof OutlineChildSummary>;
type Edge = Static<typeof OutlineEdgeSummary>;
type Cursor = { afterPosition: number; afterEdgeId: string };

type Row = {
	child: Child;
	parentId: string;
	depth: number;
	cycle: boolean;
	grandparentId: string | undefined;
	parentEdgeId: string | undefined;
};

type PathEntry = { blockId: string; edgeId: string | undefined };
type Creator = { parentId: string; afterEdgeId?: string; kind: string; title: string; body: string };

function flattenRows(
	parentId: string,
	pages: Readonly<Record<string, Page>>,
	expanded: ReadonlySet<string>,
	path: PathEntry[],
): Row[] {
	const page = pages[parentId];
	if (!page || !expanded.has(parentId)) return [];
	const rows: Row[] = [];
	for (const child of page.children) {
		const cycle = path.some((entry) => entry.blockId === child.block.id);
		const current = path[path.length - 1]!;
		rows.push({
			child,
			parentId,
			depth: path.length - 1,
			cycle,
			grandparentId: path.length > 1 ? path[path.length - 2]!.blockId : undefined,
			parentEdgeId: current.edgeId,
		});
		if (!cycle && expanded.has(child.block.id)) {
			rows.push(
				...flattenRows(child.block.id, pages, expanded, [
					...path,
					{ blockId: child.block.id, edgeId: child.structuralEdge.id },
				]),
			);
		}
	}
	return rows;
}

export function OutlineScreen(props: ScreenProps) {
	return <Outline key={props.held.data.machine} {...props} />;
}

function Outline({ held, workspace, thing, route }: ScreenProps) {
	const links = useLinks();
	const focusHref = links.href({ kind: "thing", workspace, thing }, { kind: "view", view: AtlasView });
	const read = held.can.read;
	const edit = held.can.edit;
	const machine = held.data.machine || undefined;
	const action = useAction(held);
	const lookup = useAction(held);
	const { t } = useMessages(messages);
	const rootId = route.value.blockId;
	const [rootInput, setRootInput] = useState(rootId ?? "");
	const [pages, setPages] = useState<Record<string, Page>>({});
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
	const [loading, setLoading] = useState<ReadonlySet<string>>(new Set());
	const [selectedEdgeId, setSelectedEdgeId] = useState<string>();
	const [breadcrumbs, setBreadcrumbs] = useState<{ id: string; title: string }[]>([]);
	const [creator, setCreator] = useState<Creator>();
	const [overlayRow, setOverlayRow] = useState<Row>();
	const [associationRow, setAssociationRow] = useState<Row>();
	const [associationsEdgeId, setAssociationsEdgeId] = useState<string>();
	const [editing, setEditing] = useState<Block>();
	const [notice, setNotice] = useState<string>();
	const [quickText, setQuickText] = useState("");
	const [quickPicker, setQuickPicker] = useState(false);
	const [quickQuery, setQuickQuery] = useState("");
	const [quickResults, setQuickResults] = useState<Block[]>();
	const [quickKind, setQuickKind] = useState<string>("thought");
	const [resolvedTitles, setResolvedTitles] = useState<ReadonlyMap<string, string>>(new Map());

	const loadParent = useEffectEvent(async (parentId: string, append = false, cursor?: Cursor) => {
		if (!read) return undefined;
		setLoading((current) => new Set(current).add(parentId));
		try {
			const result = await action.overlap((ctx) =>
				read.outlineChildren(
					{
						parentId,
						limit: 200,
						...(cursor ? { afterPosition: cursor.afterPosition, afterEdgeId: cursor.afterEdgeId } : {}),
					},
					ctx,
				),
			);
			if (result.kind !== "done") return undefined;
			setPages((current) => {
				const previous = append ? current[parentId] : undefined;
				const children = previous ? [...previous.children, ...result.value.children] : result.value.children;
				const unique = children.filter(
					(child, index) =>
						children.findIndex((candidate) => candidate.structuralEdge.id === child.structuralEdge.id) === index,
				);
				return { ...current, [parentId]: { ...result.value, children: unique } };
			});
			return result.value;
		} finally {
			setLoading((current) => {
				const next = new Set(current);
				next.delete(parentId);
				return next;
			});
		}
	});

	useEffect(() => {
		setRootInput(rootId ?? "");
		setPages({});
		setSelectedEdgeId(undefined);
		setCreator(undefined);
		setOverlayRow(undefined);
		setAssociationsEdgeId(undefined);
		setResolvedTitles(new Map());
		setExpanded(new Set(rootId ? [rootId] : []));
		if (rootId) void loadParent(rootId);
	}, [rootId]);

	const refresh = useEffectEvent(async () => {
		const ids = new Set([...(rootId ? [rootId] : []), ...Object.keys(pages)]);
		await Promise.all([...ids].map((id) => loadParent(id)));
	});

	const ensurePage = useEffectEvent(async (parentId: string) => pages[parentId] ?? loadParent(parentId));
	const rows = useMemo(
		() => (rootId ? flattenRows(rootId, pages, expanded, [{ blockId: rootId, edgeId: undefined }]) : []),
		[rootId, pages, expanded],
	);
	const rootPage = rootId ? pages[rootId] : undefined;
	const untitled = t("untitled");
	const titles = useMemo(() => {
		const result = new Map<string, string>();
		for (const page of Object.values(pages)) {
			result.set(page.parent.id, blockTitle(page.parent, untitled));
			for (const child of page.children) result.set(child.block.id, blockTitle(child.block, untitled));
		}
		return result;
	}, [pages, untitled]);
	const inlineTargetIds = useMemo(() => {
		const ids = new Set<string>();
		for (const page of Object.values(pages)) {
			for (const id of inlineLinkTargets(page.parent.body)) if (!titles.has(id)) ids.add(id);
			for (const child of page.children) {
				for (const id of inlineLinkTargets(child.block.body)) if (!titles.has(id)) ids.add(id);
			}
		}
		return [...ids];
	}, [pages, titles]);

	const resolveTitles = useEffectEvent(async (ids: string[]) => {
		if (!read || ids.length === 0) return;
		const result = await lookup.overlap((ctx) => read.blocksByIds({ ids: ids.slice(0, 200) }, ctx));
		if (result.kind !== "done") return;
		setResolvedTitles((current) => {
			const next = new Map(current);
			for (const block of result.value) next.set(block.id, blockTitle(block, untitled));
			return next;
		});
	});
	// Resolve target titles even after a link target leaves the loaded pages.
	useEffect(() => {
		void resolveTitles(inlineTargetIds);
	}, [inlineTargetIds]);

	if (!read) return <NotAvailable />;

	const openRoot = (id: string, push: boolean) => {
		const cleaned = id.trim();
		if (!cleaned) return;
		if (push && rootId) {
			const title = rootPage ? blockTitle(rootPage.parent, t("untitled")) : rootId;
			setBreadcrumbs((current) => [...current, { id: rootId, title }]);
		} else {
			setBreadcrumbs([]);
		}
		route.go({ blockId: cleaned });
	};

	const back = () => {
		const previous = breadcrumbs[breadcrumbs.length - 1];
		if (!previous) return;
		setBreadcrumbs((current) => current.slice(0, -1));
		route.go({ blockId: previous.id });
	};

	const toggle = (row: Row) => {
		const id = row.child.block.id;
		setExpanded((current) => {
			const next = new Set(current);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
		if (!pages[id]) void loadParent(id);
	};

	const startCreate = (parentId: string, afterEdgeId?: string) => {
		setCreator({ parentId, ...(afterEdgeId ? { afterEdgeId } : {}), kind: "thought", title: "", body: "" });
	};

	const submitCreate = async () => {
		if (!edit || !machine || !creator || action.pending) return;
		const page = await ensurePage(creator.parentId);
		if (!page) return;
		const result = await action.run((ctx) =>
			edit.createOutlineChild(
				{
					machine,
					parentId: creator.parentId,
					expectedParentRevision: page.parentRevision,
					placement: creator.afterEdgeId ? { afterEdgeId: creator.afterEdgeId } : { position: "end" },
					block: {
						kind: creator.kind as (typeof BLOCK_KINDS)[number],
						title: creator.title,
						body: creator.body,
						tags: [],
					},
					space: "",
				},
				ctx,
			),
		);
		if (result.kind !== "done") return;
		setSelectedEdgeId(result.value.structuralEdge?.id);
		setCreator(undefined);
		setExpanded((current) => new Set(current).add(creator.parentId));
		setNotice(t("outlineCreated"));
		await refresh();
	};

	const moveRow = async (row: Row, direction: "indent" | "outdent") => {
		if (!edit || !machine || action.pending) return;
		const page = pages[row.parentId];
		if (!page) return;
		if (direction === "indent") {
			const index = page.children.findIndex((child) => child.structuralEdge.id === row.child.structuralEdge.id);
			if (index <= 0) {
				setNotice(t("noPreviousSibling"));
				return;
			}
			const newParentId = page.children[index - 1]!.block.id;
			const target = await ensurePage(newParentId);
			if (!target) return;
			const result = await action.run((ctx) =>
				edit.moveOutlineChild(
					{
						machine,
						structuralEdgeId: row.child.structuralEdge.id,
						toParentId: newParentId,
						expected: {
							childRevision: row.child.childRevision,
							fromParentRevision: page.parentRevision,
							toParentRevision: target.parentRevision,
						},
						placement: { position: "end" },
					},
					ctx,
				),
			);
			if (result.kind === "done") {
				setExpanded((current) => new Set(current).add(newParentId));
				setNotice(t("outlineMoved"));
				await refresh();
			}
			return;
		}

		if (!row.grandparentId) {
			const result = await action.run((ctx) =>
				edit.removeOutlineChild(
					{
						machine,
						structuralEdgeId: row.child.structuralEdge.id,
						expectedChildRevision: row.child.childRevision,
						expectedParentRevision: page.parentRevision,
					},
					ctx,
				),
			);
			if (result.kind === "done") {
				setSelectedEdgeId(undefined);
				setNotice(t("outlineMoved"));
				await refresh();
			}
			return;
		}
		const target = await ensurePage(row.grandparentId);
		if (!target || !row.parentEdgeId) {
			setNotice(t("cannotOutdent"));
			return;
		}
		const result = await action.run((ctx) =>
			edit.moveOutlineChild(
				{
					machine,
					structuralEdgeId: row.child.structuralEdge.id,
					toParentId: row.grandparentId!,
					expected: {
						childRevision: row.child.childRevision,
						fromParentRevision: page.parentRevision,
						toParentRevision: target.parentRevision,
					},
					placement: { afterEdgeId: row.parentEdgeId },
				},
				ctx,
			),
		);
		if (result.kind === "done") {
			setNotice(t("outlineMoved"));
			await refresh();
		}
	};

	const reorderRow = async (row: Row, direction: -1 | 1) => {
		if (!edit || !machine || action.pending) return;
		const page = pages[row.parentId];
		if (!page) return;
		const ids = page.children.map((child) => child.structuralEdge.id);
		const index = ids.indexOf(row.child.structuralEdge.id);
		const other = index + direction;
		if (index < 0 || other < 0 || other >= ids.length) return;
		[ids[index], ids[other]] = [ids[other]!, ids[index]!];
		const result = await action.run((ctx) =>
			edit.reorderOutlineChildren(
				{
					machine,
					parentId: row.parentId,
					expectedParentRevision: page.parentRevision,
					orderedStructuralEdgeIds: ids,
				},
				ctx,
			),
		);
		if (result.kind === "done") {
			setNotice(t("outlineReordered"));
			await refresh();
		}
	};

	const removeOverlay = async (overlay: Edge) => {
		if (!edit || !machine || action.pending) return;
		const result = await action.run((ctx) =>
			edit.editLink(
				{
					machine,
					edge: { id: overlay.id, fromId: overlay.fromId, toId: overlay.toId, rel: overlay.rel },
				},
				ctx,
			),
		);
		if (result.kind === "done") {
			setNotice(t("overlayRemoved"));
			await refresh();
		}
	};

	const searchQuickLinks = async () => {
		if (!read || action.pending) return;
		const result = await action.overlap((ctx) => read.search({ query: quickQuery.trim(), limit: 20 }, ctx));
		if (result.kind === "done") setQuickResults(result.value);
	};

	const pickQuickLink = (block: Block) => {
		const link = stringifyInlineLink(block.id, blockTitle(block, t("untitled")));
		setQuickText((current) => `${current.slice(0, -2)}${link} `);
		setQuickPicker(false);
		setQuickResults(undefined);
		setQuickQuery("");
	};

	const createQuickTarget = async () => {
		if (!edit || !machine || action.pending || !quickQuery.trim()) return;
		const result = await action.run((ctx) =>
			edit.createBlock(
				{
					machine,
					kind: quickKind as (typeof BLOCK_KINDS)[number],
					title: quickQuery.trim(),
					body: "",
					tags: [],
					space: "general",
					links: [],
				},
				ctx,
			),
		);
		if (result.kind === "done") pickQuickLink(result.value);
	};

	const submitQuickCapture = async () => {
		if (!edit || !machine || action.pending || !quickText.trim()) return;
		const targets = inlineLinkTargets(quickText);
		const result = await action.run((ctx) =>
			edit.createBlock(
				{
					machine,
					kind: "thought",
					title: "",
					body: quickText,
					tags: [],
					space: "general",
					links: targets.map((toId) => ({ toId, rel: "mentions" })),
				},
				ctx,
			),
		);
		if (result.kind !== "done") return;
		setQuickText("");
		setQuickPicker(false);
		setNotice(t("quickCreated"));
		route.go({ blockId: result.value.id });
	};

	const rowKeyDown = (event: KeyboardEvent<HTMLDivElement>, row: Row) => {
		if (event.target !== event.currentTarget) return;
		if (event.key === "Enter") {
			event.preventDefault();
			startCreate(row.parentId, row.child.structuralEdge.id);
		} else if (event.key === "Tab") {
			event.preventDefault();
			void moveRow(row, event.shiftKey ? "outdent" : "indent");
		}
	};

	return (
		<div className={styles.view}>
			<header className={styles.header}>
				<div>
					<h1 className={styles.title}>{t("outline")}</h1>
					<p className={styles.intro}>{t("outlineIntro")}</p>
				</div>
				<div className={styles.viewSwitcher}>
					<a className={styles.viewLink} href={focusHref}>
						{t("focus")}
					</a>
					{breadcrumbs.length > 0 ? (
						<Button hierarchy="tertiary" onClick={back}>
							{t("back")}
						</Button>
					) : null}
				</div>
			</header>

			<section className={styles.toolbar} aria-label={t("findRoot")}>
				<form
					className={styles.searchRow}
					onSubmit={(event) => {
						event.preventDefault();
						openRoot(rootInput, false);
					}}
				>
					<label className={styles.searchField}>
						<span>{t("rootBlockId")}</span>
						<input value={rootInput} onChange={(event) => setRootInput(event.target.value)} placeholder="blk_…" />
					</label>
					<Button type="submit">{t("openOutline")}</Button>
				</form>
				<BlockPicker held={held} exclude={[]} onPick={(block) => openRoot(block.id, false)} />
			</section>

			<form
				className={`${styles.creator} ${styles.quickCapture}`}
				onSubmit={(event) => {
					event.preventDefault();
					void submitQuickCapture();
				}}
			>
				<label>
					<span>{t("quickCapture")}</span>
					<textarea
						value={quickText}
						onChange={(event) => {
							const value = event.target.value;
							setQuickText(value);
							setQuickPicker(value.endsWith("[["));
						}}
						placeholder={t("quickPlaceholder")}
					/>
				</label>
				<p className={styles.meta}>{t("quickHelp")}</p>
				{quickPicker ? (
					<div className={styles.quickPicker} data-quick-picker>
						<div className={styles.searchRow}>
							<label className={styles.searchField}>
								<span>{t("quickLinkSearch")}</span>
								<input
									type="search"
									value={quickQuery}
									onChange={(event) => setQuickQuery(event.target.value)}
									onKeyDown={(event) => {
										if (event.key === "Enter") {
											event.preventDefault();
											void searchQuickLinks();
										}
									}}
								/>
							</label>
							<Button type="button" pending={action.pending} onClick={() => void searchQuickLinks()}>
								{t("searchButton")}
							</Button>
						</div>
						{quickResults?.map((block) => (
							<button type="button" key={block.id} onClick={() => pickQuickLink(block)}>
								{blockTitle(block, t("untitled"))} {block.kind} · {block.space}
							</button>
						))}
						{quickResults?.length === 0 && quickQuery.trim() ? (
							<div className={styles.quickCreate}>
								<p className={styles.meta}>{t("noTargetFound")}</p>
								<label>
									<span>{t("newTargetKind")}</span>
									<select
										aria-label={t("newTargetKind")}
										value={quickKind}
										onChange={(event) => setQuickKind(event.target.value)}
									>
										{BLOCK_KINDS.map((kind) => (
											<option key={kind}>{kind}</option>
										))}
									</select>
								</label>
								<Button pending={action.pending} onClick={() => void createQuickTarget()}>
									{t("createTarget")}
								</Button>
								<Button
									hierarchy="tertiary"
									onClick={() => {
										setQuickPicker(false);
										setQuickResults(undefined);
									}}
								>
									{t("cancel")}
								</Button>
							</div>
						) : null}
					</div>
				) : null}
				<footer>
					<Button
						type="submit"
						disabled={!edit || !machine || action.pending || !quickText.trim()}
						pending={action.pending}
					>
						{t("createRootGeneral")}
					</Button>
				</footer>
			</form>

			{breadcrumbs.length > 0 ? (
				<nav className={styles.breadcrumbs} aria-label={t("back")}>
					{breadcrumbs.map((crumb) => (
						<span key={crumb.id}>{crumb.title}</span>
					))}
					<span>{rootPage ? blockTitle(rootPage.parent, t("untitled")) : rootId}</span>
				</nav>
			) : null}

			{rootId && rootPage ? (
				<>
					<section className={styles.root} data-outline-root>
						<div>
							<h2>{blockTitle(rootPage.parent, t("untitled"))}</h2>
							<p className={styles.meta}>
								{rootPage.parent.kind} · {rootPage.parent.space} · {t("revision")} {rootPage.parentRevision}
							</p>
						</div>
						<div className={styles.rowActions}>
							<Button disabled={!edit || action.pending} onClick={() => setEditing(rootPage.parent)}>
								{t("editShort")}
							</Button>
							<Button disabled={!edit || action.pending} onClick={() => startCreate(rootId)}>
								{t("addChild")}
							</Button>
						</div>
					</section>
					{rootPage.parent.body ? (
						<div className={styles.body}>
							<InlineText
								text={rootPage.parent.body}
								onOpen={(id) => openRoot(id, true)}
								titleFor={(id, cached) => titles.get(id) ?? resolvedTitles.get(id) ?? cached}
							/>
						</div>
					) : null}
				</>
			) : null}

			{creator ? (
				<form
					className={styles.creator}
					onSubmit={(event) => {
						event.preventDefault();
						void submitCreate();
					}}
				>
					<h3>{creator.afterEdgeId ? t("addSibling") : t("addChild")}</h3>
					<div className={styles.formGrid}>
						<label>
							<span>{t("newBlockTitle")}</span>
							<input
								value={creator.title}
								onChange={(event) => setCreator({ ...creator, title: event.target.value })}
							/>
						</label>
						<label>
							<span>{t("newBlockKind")}</span>
							<select
								value={creator.kind}
								onChange={(event) => setCreator({ ...creator, kind: event.target.value })}
							>
								{BLOCK_KINDS.map((kind) => (
									<option key={kind}>{kind}</option>
								))}
							</select>
						</label>
					</div>
					<label>
						<span>{t("newBlockContent")}</span>
						<textarea
							value={creator.body}
							onChange={(event) => setCreator({ ...creator, body: event.target.value })}
						/>
					</label>
					<footer>
						<Button type="button" hierarchy="tertiary" onClick={() => setCreator(undefined)}>
							{t("cancel")}
						</Button>
						<Button
							type="submit"
							disabled={action.pending || (!creator.title.trim() && !creator.body.trim())}
							pending={action.pending}
						>
							{creator.afterEdgeId ? t("createSibling") : t("createChild")}
						</Button>
					</footer>
				</form>
			) : null}

			<p className={styles.keyboardHelp}>{t("keyboardHelp")}</p>
			<ErrorLine text={action.error} />
			{notice ? <Text>{notice}</Text> : null}

			{rootId ? (
				<div className={styles.tree} role="tree" aria-label={t("outline")}>
					{rows.map((row) => {
						const edgeId = row.child.structuralEdge.id;
						const title = blockTitle(row.child.block, t("untitled"));
						const isExpanded = expanded.has(row.child.block.id);
						return (
							<div
								key={edgeId}
								className={styles.item}
								role="none"
								style={{ marginInlineStart: `${row.depth * 1.5}rem` }}
							>
								<div
									className={styles.row}
									role="treeitem"
									aria-level={row.depth + 1}
									aria-selected={selectedEdgeId === edgeId}
									aria-label={title}
									data-outline-row
									data-outline-edge={edgeId}
									data-outline-depth={row.depth}
									tabIndex={selectedEdgeId === edgeId || (!selectedEdgeId && rows[0] === row) ? 0 : -1}
									onFocus={() => setSelectedEdgeId(edgeId)}
									onKeyDown={(event) => rowKeyDown(event, row)}
									onClick={(event) => {
										if (event.target === event.currentTarget) event.currentTarget.focus();
									}}
								>
									<div className={styles.rowMain}>
										{row.child.hasChildren || pages[row.child.block.id] ? (
											<Button
												hierarchy="tertiary"
												aria-label={`${isExpanded ? t("collapse") : t("expand")} ${title}`}
												onClick={() => toggle(row)}
											>
												{isExpanded ? "▾" : "▸"}
											</Button>
										) : (
											<span className={styles.spacer} />
										)}
										<button
											type="button"
											className={styles.titleButton}
											onClick={(event) => {
												setSelectedEdgeId(edgeId);
												event.currentTarget.closest<HTMLElement>("[role='treeitem']")?.focus();
											}}
											onDoubleClick={() => openRoot(row.child.block.id, true)}
										>
											{title}
										</button>
										<span className={styles.kind}>{row.child.block.kind}</span>
										{row.child.block.kind === "question" ? <QuestionStatus block={row.child.block} /> : null}
										{row.cycle ? <span className={styles.cycle}>{t("cycleBlocked")}</span> : null}
									</div>
									{row.child.block.body ? (
										<div className={styles.body}>
											<InlineText
												text={row.child.block.body}
												onOpen={(id) => openRoot(id, true)}
												titleFor={(id, cached) => titles.get(id) ?? resolvedTitles.get(id) ?? cached}
											/>
										</div>
									) : null}
									{row.child.overlays.length > 0 ? (
										<div className={styles.overlays}>
											{row.child.overlays.map((overlay) => (
												<span className={styles.overlay} key={overlay.id}>
													{overlay.rel}
													<button
														type="button"
														aria-label={`${t("removeOverlay")} ${overlay.rel}`}
														onClick={() => void removeOverlay(overlay)}
													>
														×
													</button>
												</span>
											))}
										</div>
									) : null}
									<div className={styles.rowActions}>
										<Button hierarchy="tertiary" onClick={() => openRoot(row.child.block.id, true)}>
											{t("hoist")}
										</Button>
										<Button
											hierarchy="tertiary"
											disabled={!edit || action.pending}
											onClick={() => startCreate(row.child.block.id)}
										>
											{t("addChild")}
										</Button>
										<Button
											hierarchy="tertiary"
											disabled={!edit || action.pending}
											onClick={() => void moveRow(row, "indent")}
										>
											{t("indent")}
										</Button>
										<Button
											hierarchy="tertiary"
											disabled={!edit || action.pending}
											onClick={() => void moveRow(row, "outdent")}
										>
											{t("outdent")}
										</Button>
										<Button
											hierarchy="tertiary"
											aria-label={`${t("moveUp")} ${title}`}
											disabled={!edit || action.pending}
											onClick={() => void reorderRow(row, -1)}
										>
											↑
										</Button>
										<Button
											hierarchy="tertiary"
											aria-label={`${t("moveDown")} ${title}`}
											disabled={!edit || action.pending}
											onClick={() => void reorderRow(row, 1)}
										>
											↓
										</Button>
										<Button
											hierarchy="tertiary"
											onClick={() =>
												setAssociationsEdgeId((current) => (current === edgeId ? undefined : edgeId))
											}
										>
											{t("associations")}
										</Button>
										<Button
											hierarchy="tertiary"
											disabled={!edit || action.pending}
											onClick={() => setAssociationRow(row)}
										>
											{t("linkDistant")}
										</Button>
										<Button
											hierarchy="tertiary"
											disabled={!edit || action.pending}
											onClick={() => setOverlayRow(row)}
										>
											{t("addOverlay")}
										</Button>
										<Button
											hierarchy="tertiary"
											disabled={!edit || action.pending}
											onClick={() => setEditing(row.child.block)}
										>
											{t("editShort")}
										</Button>
									</div>
								</div>
								{associationsEdgeId === edgeId ? (
									<AssociationsPanel
										held={held}
										block={row.child.block}
										onOpen={(id) => openRoot(id, true)}
										onChanged={refresh}
									/>
								) : null}
								{associationRow?.child.structuralEdge.id === edgeId ? (
									<AssociationEditor
										held={held}
										row={row}
										onClose={() => setAssociationRow(undefined)}
										onDone={refresh}
									/>
								) : null}
								{overlayRow?.child.structuralEdge.id === edgeId ? (
									<OverlayEditor
										held={held}
										row={row}
										onClose={() => setOverlayRow(undefined)}
										onDone={refresh}
									/>
								) : null}
								{isExpanded && pages[row.child.block.id]?.children.length === 0 ? (
									<p className={styles.empty}>{t("noChildren")}</p>
								) : null}
								{pages[row.parentId]?.nextCursor &&
								row === rows.filter((candidate) => candidate.parentId === row.parentId).at(-1) ? (
									<Button
										hierarchy="tertiary"
										onClick={() => void loadParent(row.parentId, true, pages[row.parentId]!.nextCursor!)}
									>
										{t("loadMore")}
									</Button>
								) : null}
							</div>
						);
					})}
				</div>
			) : (
				<p className={styles.empty}>{t("findBlock")}</p>
			)}
			{rootId && loading.has(rootId) ? <Text>{t("loadingNeighborhood")}</Text> : null}

			{editing ? (
				<BlockEditor
					held={held}
					mode="edit"
					focus={editing}
					defaultSpace={editing.space}
					onClose={() => setEditing(undefined)}
					onDone={() => {
						setEditing(undefined);
						void refresh();
					}}
					onLinked={() => void refresh()}
				/>
			) : null}
		</div>
	);
}

function OverlayEditor({
	held,
	row,
	onClose,
	onDone,
}: {
	held: Held;
	row: Row;
	onClose: () => void;
	onDone: () => Promise<void>;
}) {
	const edit = held.can.edit;
	const machine = held.data.machine || undefined;
	const action = useAction(held);
	const { t } = useMessages(messages);
	const { relations, error: relationsError } = useRelations(held);
	const [rel, setRel] = useState("related_to");
	const [direction, setDirection] = useState<"child_to_parent" | "parent_to_child">("child_to_parent");
	useEffect(() => {
		if (relations && relations.length > 0 && !relations.includes(rel)) setRel(relations[0]!);
	}, [relations, rel]);
	const save = async () => {
		if (!edit || !machine || action.pending) return;
		const fromId = direction === "child_to_parent" ? row.child.block.id : row.parentId;
		const toId = direction === "child_to_parent" ? row.parentId : row.child.block.id;
		const result = await action.run((ctx) => edit.editLink({ machine, link: { fromId, toId, rel } }, ctx));
		if (result.kind === "done") {
			await onDone();
			onClose();
		}
	};
	return (
		<div className={styles.overlayEditor}>
			<label>
				<span>{t("overlayRelationship")}</span>
				<select
					aria-label={t("overlayRelationship")}
					value={rel}
					disabled={!relations}
					onChange={(event) => setRel(event.target.value)}
				>
					{relations?.map((relation) => (
						<option key={relation}>{relation}</option>
					))}
				</select>
			</label>
			<label>
				<span>{t("overlayDirection")}</span>
				<select value={direction} onChange={(event) => setDirection(event.target.value as typeof direction)}>
					<option value="child_to_parent">{t("childToParent")}</option>
					<option value="parent_to_child">{t("parentToChild")}</option>
				</select>
			</label>
			<Button
				disabled={!edit || !machine || !rel || action.pending}
				pending={action.pending}
				onClick={() => void save()}
			>
				{t("saveOverlay")}
			</Button>
			<Button hierarchy="tertiary" onClick={onClose}>
				{t("cancel")}
			</Button>
			<ErrorLine text={action.error ?? relationsError} />
		</div>
	);
}

function AssociationEditor({
	held,
	row,
	onClose,
	onDone,
}: {
	held: Held;
	row: Row;
	onClose: () => void;
	onDone: () => Promise<void>;
}) {
	const edit = held.can.edit;
	const machine = held.data.machine || undefined;
	const action = useAction(held);
	const { t } = useMessages(messages);
	const { relations, error: relationsError } = useRelations(held);
	const [target, setTarget] = useState<Block>();
	const [targetQuery, setTargetQuery] = useState("");
	const [targetResults, setTargetResults] = useState<Block[]>();
	const [targetKind, setTargetKind] = useState<string>("thought");
	const [rel, setRel] = useState("mentions");
	const [direction, setDirection] = useState<"outgoing" | "incoming">("outgoing");
	useEffect(() => {
		if (relations && relations.length > 0 && !relations.includes(rel)) {
			setRel(relations.includes("mentions") ? "mentions" : relations[0]!);
		}
	}, [relations, rel]);
	const updatedAt = row.child.block.updatedAt;
	const searchTargets = async () => {
		const read = held.can.read;
		if (!read || action.pending) return;
		const result = await action.overlap((ctx) => read.search({ query: targetQuery.trim(), limit: 20 }, ctx));
		if (result.kind === "done") setTargetResults(result.value);
	};
	const createTarget = async () => {
		if (!edit || !machine || action.pending || !targetQuery.trim()) return;
		const result = await action.run((ctx) =>
			edit.createBlock(
				{
					machine,
					kind: targetKind as (typeof BLOCK_KINDS)[number],
					title: targetQuery.trim(),
					body: "",
					tags: [],
					space: "general",
					links: [],
				},
				ctx,
			),
		);
		if (result.kind === "done") {
			setTarget(result.value);
			setTargetResults(undefined);
		}
	};
	const save = async () => {
		if (!edit || !machine || !target || !rel || updatedAt === undefined || action.pending) return;
		const link = stringifyInlineLink(target.id, blockTitle(target, t("untitled")));
		const current = row.child.block.body;
		const body = `${current}${current.length > 0 && !/\s$/.test(current) ? " " : ""}${link}`;
		const result = await action.run((ctx) =>
			edit.associateInlineLink(
				{
					machine,
					blockId: row.child.block.id,
					targetId: target.id,
					rel,
					direction,
					body,
					expectedUpdatedAt: updatedAt,
				},
				ctx,
			),
		);
		if (result.kind === "done") {
			await onDone();
			onClose();
		}
	};
	return (
		<div className={styles.overlayEditor}>
			<div className={styles.searchRow} data-association-search>
				<label className={styles.searchField}>
					<span>{t("associationTargetSearch")}</span>
					<input
						type="search"
						value={targetQuery}
						onChange={(event) => setTargetQuery(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter") {
								event.preventDefault();
								void searchTargets();
							}
						}}
					/>
				</label>
				<Button type="button" pending={action.pending} onClick={() => void searchTargets()}>
					{t("searchButton")}
				</Button>
			</div>
			{targetResults?.map((block) => (
				<button type="button" key={block.id} onClick={() => setTarget(block)}>
					{blockTitle(block, t("untitled"))} {block.kind} · {block.space}
				</button>
			))}
			{targetResults?.length === 0 && targetQuery.trim() ? (
				<div className={styles.quickCreate}>
					<p className={styles.meta}>{t("noTargetFound")}</p>
					<label>
						<span>{t("newTargetKind")}</span>
						<select
							aria-label={t("newTargetKind")}
							value={targetKind}
							onChange={(event) => setTargetKind(event.target.value)}
						>
							{BLOCK_KINDS.map((kind) => (
								<option key={kind}>{kind}</option>
							))}
						</select>
					</label>
					<Button pending={action.pending} onClick={() => void createTarget()}>
						{t("createTarget")}
					</Button>
					<Button
						hierarchy="tertiary"
						onClick={() => {
							setTargetResults(undefined);
						}}
					>
						{t("cancel")}
					</Button>
				</div>
			) : null}
			{target ? (
				<p className={styles.meta}>
					{t("selectedTarget")} {blockTitle(target, t("untitled"))}
				</p>
			) : null}
			<label>
				<span>{t("overlayRelationship")}</span>
				<select
					aria-label={t("overlayRelationship")}
					value={rel}
					disabled={!relations}
					onChange={(event) => setRel(event.target.value)}
				>
					{relations?.map((relation) => (
						<option key={relation}>{relation}</option>
					))}
				</select>
			</label>
			<label>
				<span>{t("associationDirection")}</span>
				<select value={direction} onChange={(event) => setDirection(event.target.value as typeof direction)}>
					<option value="outgoing">{t("outgoingAssociation")}</option>
					<option value="incoming">{t("incomingAssociation")}</option>
				</select>
			</label>
			<Button
				disabled={!edit || !machine || !target || !rel || updatedAt === undefined || action.pending}
				pending={action.pending}
				onClick={() => void save()}
			>
				{t("saveInlineLink")}
			</Button>
			<Button hierarchy="tertiary" onClick={onClose}>
				{t("cancel")}
			</Button>
			<ErrorLine text={action.error ?? relationsError} />
		</div>
	);
}

function AssociationsPanel({
	held,
	block,
	onOpen,
	onChanged,
}: {
	held: Held;
	block: Block;
	onOpen: (blockId: string) => void;
	onChanged: () => Promise<void>;
}) {
	const read = held.can.read;
	const edit = held.can.edit;
	const machine = held.data.machine || undefined;
	const inspector = useAction(held);
	const { t } = useMessages(messages);
	const [neighborhood, setNeighborhood] = useState<Static<typeof NeighborhoodResult>>();
	const load = useEffectEvent(async (blockId: string) => {
		if (!read) return;
		const result = await inspector.overlap((ctx) => read.neighborhood({ blockId, depth: 1 }, ctx));
		if (result.kind === "done") setNeighborhood(result.value);
	});
	useEffect(() => {
		setNeighborhood(undefined);
		void load(block.id);
	}, [block.id]);
	const entries = neighborhood
		? [
				...neighborhood.incoming.map((entry) => ({ ...entry, direction: "in" as const })),
				...neighborhood.outgoing.map((entry) => ({ ...entry, direction: "out" as const })),
			].filter((entry) => entry.edge.rel !== "child_of")
		: [];
	const remove = async (edge: Static<typeof OutlineEdgeSummary>) => {
		if (!edit || !machine || inspector.pending) return;
		const result = await inspector.run((ctx) =>
			edit.editLink({ machine, edge: { id: edge.id, fromId: edge.fromId, toId: edge.toId, rel: edge.rel } }, ctx),
		);
		if (result.kind !== "done") return;
		setNeighborhood((current) =>
			current
				? {
						...current,
						incoming: current.incoming.filter((entry) => entry.edge.id !== edge.id),
						outgoing: current.outgoing.filter((entry) => entry.edge.id !== edge.id),
					}
				: current,
		);
		await onChanged();
	};
	return (
		<div className={styles.associationPanel} data-association-panel={block.id}>
			<strong>{t("associations")}</strong>
			{!neighborhood && !inspector.error ? <small>{t("loadingAssociations")}</small> : null}
			{neighborhood && entries.length === 0 ? <small>{t("noAssociations")}</small> : null}
			<ul className={styles.associationList}>
				{entries.map((entry) => (
					<li key={entry.edge.id}>
						<span>{entry.direction === "in" ? t("incoming") : t("outgoing")}</span> <em>{entry.edge.rel}</em>{" "}
						<button type="button" className={styles.inlineLink} onClick={() => onOpen(entry.block.id)}>
							{blockTitle(entry.block, t("untitled"))}
						</button>
						{entry.edge.note ? <small> · {entry.edge.note}</small> : null}
						<Button
							hierarchy="tertiary"
							aria-label={`${t("removeAssociation")} ${entry.edge.rel}`}
							disabled={!edit || !machine || inspector.pending}
							onClick={() => void remove(entry.edge)}
						>
							{t("remove")}
						</Button>
					</li>
				))}
			</ul>
			<ErrorLine text={inspector.error} />
		</div>
	);
}
