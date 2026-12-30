// The Focus explorer: search and filter Loom blocks, recenter their typed neighborhood, and apply shared saved views.
// Desktop draws directed SVG curves; narrow screens use the same filtered data as structured lists. All Loom calls
// and saved-view mutations go through the held Atlas thing.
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
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import {
	type KeyboardEvent as ReactKeyboardEvent,
	type PointerEvent as ReactPointerEvent,
	useEffect,
	useEffectEvent,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { type Block, BlockEditor, type EditorMode } from "./block-editor.tsx";
import { CardActions, CardContent, CardEditing } from "./card-controls.tsx";
import { curveBetween, MAX_CARD_W, MIN_CARD_W, moveRect, type Rect, resizeRect } from "./card-geometry.ts";
import type {
	AtlasFilters,
	AtlasKind,
	BlockSummary,
	HealthResult,
	NeighborhoodResult,
	NeighborSummary,
	SavedView,
	SavedViewId,
	SavedViewInput,
} from "./contract.ts";
import { AtlasOutlineView } from "./contract.ts";
import { FilterControls, SavedViewsPanel } from "./explorer-controls.tsx";
import { filterNeighborhood } from "./filters.ts";
import { type LayoutNode, layoutFocus } from "./focus-layout.ts";
import type { FocusMode } from "./focus-route.ts";
import styles from "./focus-view.module.css";
import { type LinkDraft, LinkEditor } from "./link-editor.tsx";
import { messages } from "./messages.ts";
import { QuestionStatus } from "./question-status.tsx";
import { BlockTimestamps } from "./timestamps.tsx";
import {
	blockTitle,
	cardsOfRects,
	draftFromView,
	EMPTY_EXPLORER,
	type ExplorerDraft,
	filtersOfDraft,
	invalidTagOf,
	rectsOfCards,
	searchOfDraft,
} from "./view-state.ts";

export const FOCUS_READ = ["machine", "savedViews"] as const;

type ScreenProps = ThingViewProps<typeof AtlasKind, typeof FOCUS_READ, FocusMode>;
export function FocusScreen(props: ScreenProps) {
	return <Explorer key={props.held.data.machine} {...props} />;
}
function Explorer({ held, workspace, thing, route }: ScreenProps) {
	const links = useLinks();
	const outlineHref = links.href({ kind: "thing", workspace, thing }, { kind: "view", view: AtlasOutlineView });
	const read = held.can.read;
	const edit = held.can.edit;
	const action = useAction(held);
	const machines = useMachines(workspace);
	const { t } = useMessages(messages);
	const [draft, setDraft] = useState<ExplorerDraft>({ ...EMPTY_EXPLORER });
	const [results, setResults] = useState<Static<typeof BlockSummary>[] | null>(null);
	const [neighborhood, setNeighborhood] = useState<Static<typeof NeighborhoodResult> | null>(null);
	const [health, setHealth] = useState<Static<typeof HealthResult> | null>(null);
	const [rects, setRects] = useState<Readonly<Record<string, Rect>>>({});
	const [reloadKey, setReloadKey] = useState(0);
	const [selectedViewId, setSelectedViewId] = useState<SavedViewId | "">("");
	const [draftRevision, setDraftRevision] = useState(() => held.data.savedViews.revision);
	const [viewName, setViewName] = useState("");
	const [notice, setNotice] = useState<string>();
	const blockId = route.value.blockId;
	const [maximised, setMaximised] = useState(false);
	const view = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (blockId === undefined) setMaximised(false);
	}, [blockId]);
	const toggleCanvas = () => {
		setMaximised((value) => !value);
		requestAnimationFrame(() => view.current?.scrollIntoView({ block: "start" }));
	};
	const [editor, setEditor] = useState<{ mode: EditorMode; block: Block | undefined }>();

	const [linking, setLinking] = useState<LinkDraft>();
	const [archived, setArchived] = useState<Static<typeof BlockSummary>>();
	const [feedback, setFeedback] = useState<string>();
	const request = useRef(0);
	const searchRequest = useRef(0);

	const focus = neighborhood?.block.id === blockId ? neighborhood?.block : undefined;
	useEffect(() => {
		if (!feedback) return;
		const timer = setTimeout(() => setFeedback(undefined), 3500);
		return () => clearTimeout(timer);
	}, [feedback]);
	const depth = draft.depth;
	const filters = useMemo(() => filtersOfDraft(draft), [draft]);
	const invalidTag = invalidTagOf(draft.tagsText);
	const tagError = invalidTag === undefined ? undefined : t("invalidTag", invalidTag);
	const machineName =
		machines.kind === "ready" ? machines.rows.find((row) => row.machine === held.data.machine)?.name : undefined;

	const loadNeighborhood = useEffectEvent((id: string | undefined, requestedDepth: 1 | 2, requestedReload: number) => {
		const seq = ++request.current;
		if (id === undefined || read === undefined) {
			setNeighborhood(null);
			return;
		}
		setNeighborhood(null);
		void action
			.overlap((ctx) => read.neighborhood({ blockId: id, depth: requestedDepth }, ctx))
			.then((result) => {
				if (seq === request.current && requestedReload === reloadKey && result.kind === "done")
					setNeighborhood(result.value);
			});
	});
	// The block id, depth and explicit saved-view reload start a load. Action and read are read by the effect event,
	// so a pending call cannot restart it. Filter edits reuse the fetched neighborhood.
	useEffect(() => {
		loadNeighborhood(blockId, depth, reloadKey);
		return () => {
			request.current++;
		};
	}, [blockId, depth, reloadKey]);

	if (read === undefined) return <NotAvailable />;

	const runSearch = async (explorer: ExplorerDraft) => {
		const seq = ++searchRequest.current;
		if (invalidTagOf(explorer.tagsText) !== undefined) return;
		const result = await action.overlap((ctx) => read.search(searchOfDraft(explorer), ctx));
		if (seq === searchRequest.current && result.kind === "done") setResults(result.value);
	};
	const search = async () => {
		if (tagError !== undefined) {
			searchRequest.current++;
			return;
		}
		if (blockId !== undefined) {
			route.go({});
			setRects({});
		}
		setNotice(undefined);
		await runSearch(draft);
	};
	const check = async () => {
		const result = await action.run((ctx) => read.health({}, ctx));
		if (result.kind === "done") setHealth(result.value);
	};
	const open = (id: string) => {
		searchRequest.current++;
		setRects({});
		setNotice(undefined);
		route.go({ blockId: id });
	};
	const inlineSaved = (next: Block) => {
		const replace = (block: Block) => (block.id === next.id ? next : block);
		const neighbor = (item: Static<typeof NeighborSummary>) => ({ ...item, block: replace(item.block) });
		setNeighborhood(
			(current) =>
				current && {
					...current,
					block: replace(current.block),
					incoming: current.incoming.map(neighbor),
					outgoing: current.outgoing.map(neighbor),
					secondHop: current.secondHop.map(replace),
					openQuestions: current.openQuestions.map(replace),
				},
		);
		setFeedback(t("blockSaved"));
		void runSearch(draft);
	};
	const finishWrite = (block: Block) => {
		setEditor(undefined);
		setResults(null);
		if (editor?.mode === "delete") {
			setFeedback(undefined);
			setArchived(block);
			if (block.id === blockId) {
				setRects({});
				route.go({});
			} else if (blockId) setReloadKey((key) => key + 1);
		} else if (editor?.mode === "edit") {
			if (blockId) setReloadKey((key) => key + 1);
			setFeedback(t("blockSaved"));
		} else {
			open(block.id);
			setFeedback(t("blockCreated"));
		}
		void runSearch(draft);
	};
	const linkSaved = () => {
		setLinking(undefined);
		setReloadKey((key) => key + 1);
		setFeedback(t("linkSaved"));
		// Loom opens and closes questions as `answers` links come and go.
		if (results !== null) void runSearch(draft);
	};
	const undo = async () => {
		const machine = held.data.machine;
		if (!edit || !machine || archived?.updatedAt === undefined) return;
		const expectedUpdatedAt = archived.updatedAt;
		const result = await action.run((ctx) =>
			edit.archiveBlock({ machine, blockId: archived.id, archived: false, expectedUpdatedAt }, ctx),
		);
		if (result.kind === "done") {
			setArchived(undefined);
			if (blockId) setReloadKey((key) => key + 1);
			else open(result.value.id);
			setFeedback(t("restoredBlock"));
			void runSearch(draft);
		}
	};
	const applyView = (view: Static<typeof SavedView>) => {
		searchRequest.current++;
		const nextDraft = draftFromView(view);
		setDraft(nextDraft);
		setRects(rectsOfCards(view.cards));
		setSelectedViewId(view.id);
		setDraftRevision(held.data.savedViews.revision);
		setViewName(view.name);
		setResults(null);
		setNotice(t("viewApplied"));
		route.go(view.blockId === undefined ? {} : { blockId: view.blockId });
		setReloadKey((key) => key + 1);
		if (view.blockId === undefined) void runSearch(nextDraft);
	};
	const saveCurrent = async () => {
		if (edit === undefined || tagError !== undefined) return;
		const view: Static<typeof SavedViewInput> = {
			...(selectedViewId === "" ? {} : { id: selectedViewId }),
			name: viewName,
			...(blockId === undefined ? {} : { blockId }),
			filters,
			depth: draft.depth,
			expanded: draft.expanded,
			cards: cardsOfRects(rects),
		};
		const result = await action.run((ctx) => edit.saveView({ view, expectedRevision: draftRevision }, ctx));
		if (result.kind === "done") {
			setSelectedViewId(result.value.view.id);
			setDraftRevision(result.value.revision);
			setViewName(result.value.view.name);
			setNotice(t("viewSaved"));
		}
	};
	const deleteCurrent = async () => {
		if (edit === undefined || selectedViewId === "") return;
		const result = await action.run((ctx) =>
			edit.deleteView({ id: selectedViewId, expectedRevision: draftRevision }, ctx),
		);
		if (result.kind === "done") {
			setSelectedViewId("");
			setDraftRevision(result.value.revision);
			setViewName("");
			setNotice(t("viewDeleted"));
		}
	};
	const updateRect = (id: string, rect: LayoutNode) => {
		setRects((current) => ({ ...current, [id]: { x: rect.x, y: rect.y, w: rect.w, h: rect.h } }));
	};

	return (
		<div
			ref={view}
			className={styles.view}
			data-atlas-focus
			data-maximised={maximised && blockId !== undefined ? "" : undefined}
		>
			<header className={styles.header}>
				<div>
					<h1 className={styles.title}>{t("atlasTitle")}</h1>
					<p className={styles.subtitle}>{machineName ?? held.data.machine}</p>
				</div>
				<div className={styles.viewSwitcher}>
					<a className={styles.viewLink} href={outlineHref}>
						{t("outline")}
					</a>
					<Button hierarchy="tertiary" pending={action.pending} onClick={() => void check()}>
						{health === null ? t("checkConnection") : t("connected")}
					</Button>
				</div>
			</header>

			<SavedViewsPanel
				state={held.data.savedViews}
				canEdit={edit !== undefined}
				pending={action.pending}
				selectedId={selectedViewId}
				name={viewName}
				notice={notice}
				onSelect={applyView}
				onName={setViewName}
				onNew={() => {
					setSelectedViewId("");
					setDraftRevision(held.data.savedViews.revision);
					setViewName("");
					setNotice(undefined);
				}}
				onSave={() => void saveCurrent()}
				onDelete={() => void deleteCurrent()}
			/>
			<FilterControls
				held={held}
				draft={draft}
				pending={action.pending}
				onChange={setDraft}
				onSearch={() => void search()}
			/>

			{edit && (!maximised || feedback || archived) ? (
				<div className={styles.blockActions}>
					{!maximised ? (
						<Button
							onClick={() => setEditor({ mode: "create", block: focus })}
							disabled={blockId !== undefined && !focus && action.pending}
						>
							{t("newBlock")}
						</Button>
					) : null}
					{feedback ? <output>{feedback}</output> : null}
					{archived ? (
						<div className={styles.blockActions}>
							<output>{t("archivedBlock", blockTitle(archived, t("untitled")).slice(0, 64))}</output>
							<Button hierarchy="tertiary" disabled={action.pending} onClick={() => void undo()}>
								{t("undoDelete")}
							</Button>
						</div>
					) : null}
				</div>
			) : null}
			{edit && editor ? (
				<BlockEditor
					held={held}
					mode={editor.mode}
					focus={editor.block}
					defaultSpace={draft.space}
					onClose={() => setEditor(undefined)}
					onDone={finishWrite}
					onLinked={linkSaved}
				/>
			) : null}
			{edit && linking ? (
				<LinkEditor held={held} draft={linking} onClose={() => setLinking(undefined)} onDone={linkSaved} />
			) : null}
			<CardEditing.Provider
				value={edit ? { held, show: (mode, block) => setEditor({ mode, block }), saved: inlineSaved } : undefined}
			>
				{blockId === undefined ? (
					<section className={styles.searchSection} aria-label={t("search")}>
						<p className={styles.intro}>{t("findBlock")}</p>
						{results !== null && results.length === 0 ? <Text>{t("noResults")}</Text> : null}
						{results !== null && results.length > 0 ? (
							<ul className={styles.results} data-atlas-results>
								{results.map((block) => (
									<li key={block.id}>
										<button type="button" className={styles.resultButton} onClick={() => open(block.id)}>
											<span className={styles.resultTitle}>{blockTitle(block, t("untitled"))}</span>
											<span className={styles.meta}>
												{block.kind} <QuestionStatus block={block} /> · {block.space}{" "}
												{block.tags.map((tag) => `#${tag}`).join(" ")}
											</span>
											<span className={styles.resultBody}>{block.body}</span>
											<BlockTimestamps block={block} />
										</button>
										<CardActions block={block} />
									</li>
								))}
							</ul>
						) : null}
					</section>
				) : (
					<>
						<div className={styles.canvasBar}>
							{!maximised ? (
								<Button
									hierarchy="tertiary"
									onClick={() => {
										setRects({});
										route.go({});
									}}
								>
									{t("backToSearch")}
								</Button>
							) : null}
							<Button hierarchy="tertiary" onClick={toggleCanvas}>
								{maximised ? t("restoreCanvas") : t("maximiseCanvas")}
							</Button>
							{edit && focus ? (
								<Button hierarchy="tertiary" onClick={() => setLinking({ from: focus })}>
									{t("addLink")}
								</Button>
							) : null}
						</div>
						{neighborhood === null && action.pending ? <Text>{t("loadingNeighborhood")}</Text> : null}
						{neighborhood !== null ? (
							<Neighborhood
								key={`${blockId}:${reloadKey}`}
								neighborhood={neighborhood}
								filters={filters}
								depth={depth}
								expanded={draft.expanded}
								onExpanded={(expanded) => setDraft((current) => ({ ...current, expanded }))}
								initialRects={rects}
								onRectCommit={updateRect}
								onOpen={open}
								onClearFilters={() =>
									setDraft((current) => ({ ...current, space: "", kind: "", tagsText: "", relation: "" }))
								}
								onCreate={edit ? () => setEditor({ mode: "create", block: focus }) : undefined}
								onEditLink={edit ? setLinking : undefined}
							/>
						) : null}
					</>
				)}
			</CardEditing.Provider>
			<ErrorLine text={tagError ?? action.error} />
		</div>
	);
}

function Neighborhood({
	neighborhood,
	filters,
	depth,
	expanded,
	onExpanded,
	initialRects,
	onRectCommit,
	onOpen,
	onClearFilters,
	onCreate,
	onEditLink,
}: {
	readonly neighborhood: Static<typeof NeighborhoodResult>;
	readonly filters: Static<typeof AtlasFilters>;
	readonly depth: 1 | 2;
	readonly expanded: boolean;
	readonly onExpanded: (expanded: boolean) => void;
	readonly initialRects: Readonly<Record<string, Rect>>;
	readonly onRectCommit: (id: string, rect: LayoutNode) => void;
	readonly onOpen: (id: string) => void;
	readonly onClearFilters: () => void;
	/** Present for editors: a click on empty canvas starts a new block. */
	readonly onCreate: (() => void) | undefined;
	readonly onEditLink: ((draft: LinkDraft) => void) | undefined;
}) {
	const { t } = useMessages(messages);
	// A drag that starts on a card and ends on empty canvas also clicks the SVG, so the press must start there too.
	const pressedCanvas = useRef(false);
	// Pointer frames stay inside the graph. The screen receives only committed geometry for the next saved view.
	const [rects, setRects] = useState<Readonly<Record<string, Rect>>>(initialRects);
	const updateRect = (id: string, rect: LayoutNode) => {
		setRects((current) => ({ ...current, [id]: { x: rect.x, y: rect.y, w: rect.w, h: rect.h } }));
	};
	const filtered = useMemo(() => filterNeighborhood(neighborhood, filters), [neighborhood, filters]);
	const layout = useMemo(() => layoutFocus(filtered, expanded), [filtered, expanded]);
	const positioned = useMemo(() => {
		const at = (node: LayoutNode): LayoutNode => {
			const rect = rects[node.block.id];
			return rect === undefined ? node : { ...node, ...rect };
		};
		return {
			...layout,
			center: at(layout.center),
			incoming: layout.incoming.map(at),
			outgoing: layout.outgoing.map(at),
		};
	}, [layout, rects]);
	const edges = useMemo(
		() => [
			...positioned.incoming.map((node, index) => ({
				...curveBetween(node, positioned.center),
				neighbor: filtered.incoming[index]!,
			})),
			...positioned.outgoing.map((node, index) => ({
				...curveBetween(positioned.center, node),
				neighbor: filtered.outgoing[index]!,
			})),
		],
		[filtered, positioned],
	);
	const editLink =
		onEditLink &&
		(({ edge, direction, block }: Static<typeof NeighborSummary>) => {
			const [from, to] = direction === "in" ? [block, neighborhood.block] : [neighborhood.block, block];
			onEditLink({ edge, from, to });
		});
	const arrow = `loom-arrow-${useId().replaceAll(":", "")}`;
	const hidden = layout.hiddenIncoming + layout.hiddenOutgoing;
	const filteredOut =
		neighborhood.incoming.length + neighborhood.outgoing.length - filtered.incoming.length - filtered.outgoing.length;
	return (
		<section className={styles.neighborhood} data-atlas-neighborhood={neighborhood.block.id}>
			<div className={styles.focusHeading}>
				<h2>{blockTitle(neighborhood.block, t("untitled"))}</h2>
				<p className={styles.meta}>
					{neighborhood.block.kind} <QuestionStatus block={neighborhood.block} /> · {neighborhood.block.space}{" "}
					{neighborhood.block.tags.map((tag) => `#${tag}`).join(" ")}
				</p>
			</div>
			{filteredOut > 0 ? (
				<div className={styles.hiddenLinks}>
					<output>{t("filteredOut", filteredOut)}</output>
					<Button hierarchy="tertiary" onClick={onClearFilters}>
						{t("showFiltered")}
					</Button>
				</div>
			) : null}
			{hidden > 0 || expanded ? (
				<div className={styles.hiddenLinks}>
					{hidden > 0 ? <output>{t("notShown", hidden)}</output> : null}
					<Button hierarchy="tertiary" onClick={() => onExpanded(!expanded)}>
						{expanded ? t("showLess") : t("showMore")}
					</Button>
				</div>
			) : null}
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: a pointer shortcut; keyboard users have the New block button */}
			<svg
				data-atlas-graph
				className={styles.graph}
				viewBox={`0 0 ${layout.width} ${layout.height}`}
				aria-label={`${t("graphLabel")}: ${blockTitle(neighborhood.block, t("untitled"))}`}
				data-creatable={onCreate ? "" : undefined}
				onPointerDown={(event) => {
					pressedCanvas.current = event.button === 0 && event.target === event.currentTarget;
				}}
				onClick={(event) => {
					if (pressedCanvas.current && event.target === event.currentTarget) onCreate?.();
					pressedCanvas.current = false;
				}}
			>
				<title>
					{t("graphLabel")}: {blockTitle(neighborhood.block, t("untitled"))}
				</title>
				<defs>
					<marker id={arrow} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
						<path d="M 0 0 L 8 4 L 0 8 z" className={styles.arrow} />
					</marker>
				</defs>
				{edges.map(({ neighbor, d, labelX, labelY }) => (
					<g key={neighbor.edge.id} data-atlas-edge={neighbor.edge.id}>
						<path d={d} className={styles.edge} markerEnd={`url(#${arrow})`} />
						{editLink ? (
							// biome-ignore lint/a11y/useSemanticElements: an SVG label can't be a button element
							<text
								x={labelX}
								y={labelY}
								textAnchor="middle"
								className={`${styles.edgeLabel} ${styles.editableEdge}`}
								role="button"
								tabIndex={0}
								aria-label={`${t("editLink")}: ${neighbor.edge.rel}`}
								onClick={() => editLink(neighbor)}
								onKeyDown={(event) => {
									if (event.key !== "Enter" && event.key !== " ") return;
									event.preventDefault();
									editLink(neighbor);
								}}
							>
								{neighbor.edge.rel}
							</text>
						) : (
							<text x={labelX} y={labelY} textAnchor="middle" className={styles.edgeLabel}>
								{neighbor.edge.rel}
							</text>
						)}
					</g>
				))}
				<BlockNode
					node={positioned.center}
					center
					onOpen={onOpen}
					onRect={updateRect}
					onRectCommit={onRectCommit}
				/>
				{positioned.incoming.map((node) => (
					<BlockNode
						key={node.block.id}
						node={node}
						onOpen={onOpen}
						onRect={updateRect}
						onRectCommit={onRectCommit}
					/>
				))}
				{positioned.outgoing.map((node) => (
					<BlockNode
						key={node.block.id}
						node={node}
						onOpen={onOpen}
						onRect={updateRect}
						onRectCommit={onRectCommit}
					/>
				))}
			</svg>

			<article className={`${styles.node} ${styles.mobileFocus}`} data-atlas-mobile-center>
				<CardContent block={neighborhood.block} center />
			</article>

			<div className={styles.lists} data-atlas-lists>
				<NeighborList
					title={t("incoming")}
					neighbors={filtered.incoming}
					empty={t("noIncoming")}
					onOpen={onOpen}
					onEditLink={editLink}
				/>
				<NeighborList
					title={t("outgoing")}
					neighbors={filtered.outgoing}
					empty={t("noOutgoing")}
					onOpen={onOpen}
					onEditLink={editLink}
				/>
			</div>

			{filtered.openQuestions.length > 0 ? (
				<section className={styles.questions}>
					<h3>{t("openQuestions")}</h3>
					<ul className={styles.linkList}>
						{filtered.openQuestions.map((block) => (
							<li key={block.id}>
								<button type="button" className={styles.resultButton} onClick={() => onOpen(block.id)}>
									<span className={styles.resultTitle}>{blockTitle(block, t("untitled"))}</span>
									<span className={styles.meta}>
										<QuestionStatus block={block} />
									</span>
									<span className={styles.resultBody}>{block.body}</span>
									<BlockTimestamps block={block} />
								</button>
								<CardActions block={block} />
							</li>
						))}
					</ul>
				</section>
			) : null}

			{depth === 2 ? (
				<section className={styles.questions} data-atlas-second-hop>
					<h3>{t("secondHop")}</h3>
					{filtered.secondHop.length === 0 ? <p className={styles.meta}>{t("noSecondHop")}</p> : null}
					<ul className={styles.linkList}>
						{filtered.secondHop.map((block) => {
							const relations = filtered.secondEdges
								.filter((edge) => edge.fromId === block.id || edge.toId === block.id)
								.map((edge) => edge.rel);
							return (
								<li key={block.id}>
									<button
										type="button"
										className={styles.resultButton}
										data-atlas-second-hop-block={block.id}
										onClick={() => onOpen(block.id)}
									>
										<span className={styles.resultTitle}>{blockTitle(block, t("untitled"))}</span>
										<span className={styles.meta}>
											{relations.length === 0 ? block.kind : relations.join(", ")}{" "}
											<QuestionStatus block={block} />
										</span>
										<span className={styles.resultBody}>{block.body}</span>
										<BlockTimestamps block={block} />
									</button>
									<CardActions block={block} />
								</li>
							);
						})}
					</ul>
				</section>
			) : null}
		</section>
	);
}

type Drag = {
	readonly pointerId: number;
	readonly scale: number;
	readonly kind: "move" | "resize";
	readonly x: number;
	readonly y: number;
	readonly rect: LayoutNode;
};

function BlockNode({
	node,
	center = false,
	onOpen,
	onRect,
	onRectCommit,
}: {
	readonly node: LayoutNode;
	readonly center?: boolean;
	readonly onOpen: (id: string) => void;
	readonly onRect: (id: string, rect: LayoutNode) => void;
	readonly onRectCommit: (id: string, rect: LayoutNode) => void;
}) {
	const { t } = useMessages(messages);
	const drag = useRef<Drag | undefined>(undefined);
	const suppressClick = useRef(false);
	const start = (event: ReactPointerEvent<HTMLElement>, kind: Drag["kind"]) => {
		if (event.button !== 0) return;
		if (kind === "resize") {
			event.preventDefault();
			event.stopPropagation();
		}
		event.currentTarget.setPointerCapture(event.pointerId);
		// Pointer deltas are screen pixels; saved geometry uses SVG viewBox units at both sizes.
		const scale = event.currentTarget.closest("svg")?.getScreenCTM()?.a || 1;
		drag.current = { scale, pointerId: event.pointerId, kind, x: event.clientX, y: event.clientY, rect: node };
		suppressClick.current = kind === "resize";
	};
	const move = (event: ReactPointerEvent<HTMLElement>) => {
		const current = drag.current;
		if (current === undefined || current.pointerId !== event.pointerId) return;
		const dx = (event.clientX - current.x) / current.scale;
		const dy = (event.clientY - current.y) / current.scale;
		if (Math.abs(dx) + Math.abs(dy) > 3) {
			suppressClick.current = true;
			event.preventDefault();
		}
		onRect(
			node.block.id,
			current.kind === "move" ? moveRect(current.rect, dx, dy) : resizeRect(current.rect, dx, dy),
		);
	};
	const end = (event: ReactPointerEvent<HTMLElement>) => {
		if (drag.current?.pointerId !== event.pointerId) return;
		onRectCommit(node.block.id, node);
		drag.current = undefined;
		if (event.currentTarget.hasPointerCapture(event.pointerId)) {
			event.currentTarget.releasePointerCapture(event.pointerId);
		}
		if (suppressClick.current) {
			setTimeout(() => {
				suppressClick.current = false;
			}, 0);
		}
	};
	const keyboardMove = (event: ReactKeyboardEvent<HTMLElement>) => {
		if (!event.altKey) return;
		const delta = arrowDelta(event.key, event.shiftKey ? 50 : 10);
		if (delta === undefined) return;
		event.preventDefault();
		const next = moveRect(node, delta.x, delta.y);
		onRect(node.block.id, next);
		onRectCommit(node.block.id, next);
	};
	const keyboardResize = (event: ReactKeyboardEvent<HTMLElement>) => {
		const delta = arrowDelta(event.key, event.shiftKey ? 50 : 10);
		if (delta === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		const next = resizeRect(node, delta.x, delta.y);
		onRect(node.block.id, next);
		onRectCommit(node.block.id, next);
	};
	return (
		<foreignObject x={node.x} y={node.y} width={node.w} height={node.h} className={styles.nodeObject}>
			<div className={styles.nodeFrame}>
				<article
					className={`${styles.node} ${center ? styles.centerNode : ""}`}
					data-atlas-center={center ? node.block.id : undefined}
					data-atlas-block={center ? undefined : node.block.id}
					data-kind={node.block.kind}
					onPointerDown={(event) => {
						if (!(event.target as Element).closest("button,form")) start(event, "move");
					}}
					onPointerMove={move}
					onPointerUp={end}
					onPointerCancel={end}
					onKeyDown={(event) => {
						if (!(event.target as Element).closest("form")) keyboardMove(event);
					}}
					onClick={(event) => {
						if (!center && !suppressClick.current && !(event.target as Element).closest("button,form"))
							onOpen(node.block.id);
					}}
					title={t("cardInstructions")}
				>
					<CardContent
						block={node.block}
						center={center}
						{...(center ? {} : { onOpen: () => onOpen(node.block.id) })}
					/>
				</article>
				<hr
					aria-label={t("resizeCard")}
					title={t("resizeInstructions")}
					aria-valuemin={MIN_CARD_W}
					aria-valuemax={MAX_CARD_W}
					aria-valuenow={Math.round(node.w)}
					aria-orientation="horizontal"
					tabIndex={0}
					className={styles.resizeHandle}
					data-resize-handle=""
					onPointerDown={(event) => start(event, "resize")}
					onPointerMove={move}
					onPointerUp={end}
					onPointerCancel={end}
					onKeyDown={keyboardResize}
					onClick={(event) => {
						event.preventDefault();
						event.stopPropagation();
					}}
				/>
			</div>
		</foreignObject>
	);
}

function arrowDelta(key: string, step: number): { x: number; y: number } | undefined {
	switch (key) {
		case "ArrowLeft":
			return { x: -step, y: 0 };
		case "ArrowRight":
			return { x: step, y: 0 };
		case "ArrowUp":
			return { x: 0, y: -step };
		case "ArrowDown":
			return { x: 0, y: step };
		default:
			return undefined;
	}
}

function NeighborList({
	title,
	neighbors,
	empty,
	onOpen,
	onEditLink,
}: {
	readonly title: string;
	readonly neighbors: readonly Static<typeof NeighborSummary>[];
	readonly empty: string;
	readonly onOpen: (id: string) => void;
	readonly onEditLink: ((neighbor: Static<typeof NeighborSummary>) => void) | undefined;
}) {
	const { t } = useMessages(messages);
	return (
		<section>
			<h3>{title}</h3>
			{neighbors.length === 0 ? <p className={styles.meta}>{empty}</p> : null}
			<ul className={styles.linkList}>
				{neighbors.map((neighbor) => (
					<li key={neighbor.edge.id}>
						<button
							type="button"
							className={styles.resultButton}
							data-atlas-block={neighbor.block.id}
							onClick={() => onOpen(neighbor.block.id)}
						>
							<span className={styles.resultTitle}>{blockTitle(neighbor.block, t("untitled"))}</span>
							<span className={styles.meta}>
								{neighbor.edge.rel} · {neighbor.block.kind} <QuestionStatus block={neighbor.block} />
							</span>
							<span className={styles.resultBody}>{neighbor.block.body}</span>
							<BlockTimestamps block={neighbor.block} />
						</button>
						<CardActions block={neighbor.block} />
						{onEditLink ? (
							<Button hierarchy="tertiary" onClick={() => onEditLink(neighbor)}>
								{t("editLink")}
							</Button>
						) : null}
					</li>
				))}
			</ul>
		</section>
	);
}
