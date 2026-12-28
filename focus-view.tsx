// The Focus view: search for a block, then recenter its typed neighborhood. Desktop draws directed SVG curves;
// narrow screens use the same data as structured lists. All Loom calls go through the held Atlas thing.
import { Button, Input, Text } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { ErrorLine, NotAvailable, type ThingViewProps, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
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
import { curveBetween, MAX_CARD_W, MIN_CARD_W, moveRect, resizeRect } from "./card-geometry.ts";
import type { AtlasKind, BlockSummary, HealthResult, NeighborhoodResult, NeighborSummary } from "./contract.ts";
import { type LayoutNode, layoutFocus } from "./focus-layout.ts";
import type { FocusMode } from "./focus-route.ts";
import styles from "./focus-view.module.css";
import { messages } from "./messages.ts";
import { BlockTimestamps } from "./timestamps.tsx";

export const FOCUS_READ = ["machine"] as const;

export function FocusScreen({
	held,
	workspace,
	route,
}: ThingViewProps<typeof AtlasKind, typeof FOCUS_READ, FocusMode>) {
	const read = held.can.read;
	const action = useAction(held);
	const machines = useMachines(workspace);
	const { t } = useMessages(messages);
	const [query, setQuery] = useState("");
	const [results, setResults] = useState<Static<typeof BlockSummary>[] | null>(null);
	const [neighborhood, setNeighborhood] = useState<Static<typeof NeighborhoodResult> | null>(null);
	const [health, setHealth] = useState<Static<typeof HealthResult> | null>(null);
	const [expanded, setExpanded] = useState(false);
	const request = useRef(0);
	const blockId = route.value.blockId;
	const machineName =
		machines.kind === "ready" ? machines.rows.find((row) => row.machine === held.data.machine)?.name : undefined;

	const loadNeighborhood = useEffectEvent((id: string | undefined) => {
		const seq = ++request.current;
		setExpanded(false);
		if (id === undefined || read === undefined) {
			setNeighborhood(null);
			return;
		}
		setNeighborhood(null);
		void action
			.overlap((ctx) => read.neighborhood({ blockId: id, depth: 1 }, ctx))
			.then((result) => {
				if (seq === request.current && result.kind === "done") setNeighborhood(result.value);
			});
	});
	// The block id alone starts a load. Action and read are read by the effect event, so a pending call cannot restart it.
	useEffect(() => {
		loadNeighborhood(blockId);
		return () => {
			request.current++;
		};
	}, [blockId]);

	if (read === undefined) return <NotAvailable />;

	const search = async () => {
		const trimmed = query.trim();
		const result = await action.run((ctx) =>
			read.search({ ...(trimmed === "" ? {} : { query: trimmed }), limit: 20 }, ctx),
		);
		if (result.kind === "done") setResults(result.value);
	};
	const check = async () => {
		const result = await action.run((ctx) => read.health({}, ctx));
		if (result.kind === "done") setHealth(result.value);
	};
	const open = (id: string) => route.go({ blockId: id });

	return (
		<div className={styles.view} data-atlas-focus>
			<header className={styles.header}>
				<div>
					<h1 className={styles.title}>{t("atlasTitle")}</h1>
					<p className={styles.subtitle}>{machineName ?? held.data.machine}</p>
				</div>
				<Button hierarchy="tertiary" pending={action.pending} onClick={() => void check()}>
					{health === null ? t("checkConnection") : t("connected")}
				</Button>
			</header>

			{blockId === undefined ? (
				<section className={styles.searchSection} aria-label={t("search")}>
					<p className={styles.intro}>{t("findBlock")}</p>
					<div className={styles.searchRow}>
						<Input
							className={styles.searchField}
							aria-label={t("search")}
							placeholder={t("searchPlaceholder")}
							value={query}
							onChange={(event) => setQuery(event.currentTarget.value)}
							onKeyDown={(event) => {
								if (event.key === "Enter") void search();
							}}
						/>
						<Button pending={action.pending} onClick={() => void search()}>
							{t("searchButton")}
						</Button>
					</div>
					{results !== null && results.length === 0 ? <Text>{t("noResults")}</Text> : null}
					{results !== null && results.length > 0 ? (
						<ul className={styles.results} data-atlas-results>
							{results.map((block) => (
								<li key={block.id}>
									<button type="button" className={styles.resultButton} onClick={() => open(block.id)}>
										<span className={styles.resultTitle}>{blockTitle(block, t("untitled"))}</span>
										<span className={styles.meta}>
											{block.kind} · {block.space}
										</span>
										<span className={styles.resultBody}>{block.body}</span>
										<BlockTimestamps block={block} />
									</button>
								</li>
							))}
						</ul>
					) : null}
				</section>
			) : (
				<>
					<div>
						<Button hierarchy="tertiary" onClick={() => route.go({})}>
							{t("backToSearch")}
						</Button>
					</div>
					{neighborhood === null && action.pending ? <Text>{t("loadingNeighborhood")}</Text> : null}
					{neighborhood !== null ? (
						<Neighborhood
							neighborhood={neighborhood}
							expanded={expanded}
							onExpanded={setExpanded}
							onOpen={open}
						/>
					) : null}
				</>
			)}
			<ErrorLine text={action.error} />
		</div>
	);
}

function Neighborhood({
	neighborhood,
	expanded,
	onExpanded,
	onOpen,
}: {
	readonly neighborhood: Static<typeof NeighborhoodResult>;
	readonly expanded: boolean;
	readonly onExpanded: (expanded: boolean) => void;
	readonly onOpen: (id: string) => void;
}) {
	const { t } = useMessages(messages);
	const layout = useMemo(() => layoutFocus(neighborhood, expanded), [neighborhood, expanded]);
	const [rects, setRects] = useState<Readonly<Record<string, LayoutNode>>>({});
	const positioned = useMemo(() => {
		const at = (node: LayoutNode) => rects[node.block.id] ?? node;
		return {
			...layout,
			center: at(layout.center),
			incoming: layout.incoming.map(at),
			outgoing: layout.outgoing.map(at),
		};
	}, [layout, rects]);
	const updateRect = (id: string, rect: LayoutNode) => setRects((current) => ({ ...current, [id]: rect }));
	const edges = useMemo(
		() => [
			...positioned.incoming.map((node, index) => ({
				...curveBetween(node, positioned.center),
				id: neighborhood.incoming[index]!.edge.id,
				rel: neighborhood.incoming[index]!.edge.rel,
			})),
			...positioned.outgoing.map((node, index) => ({
				...curveBetween(positioned.center, node),
				id: neighborhood.outgoing[index]!.edge.id,
				rel: neighborhood.outgoing[index]!.edge.rel,
			})),
		],
		[neighborhood, positioned],
	);
	const arrow = `loom-arrow-${useId().replaceAll(":", "")}`;
	const hidden = layout.hiddenIncoming + layout.hiddenOutgoing;
	return (
		<section className={styles.neighborhood} data-atlas-neighborhood={neighborhood.block.id}>
			<div className={styles.focusHeading}>
				<h2>{blockTitle(neighborhood.block, t("untitled"))}</h2>
				<p className={styles.meta}>
					{neighborhood.block.kind} · {neighborhood.block.space}
				</p>
			</div>
			<svg
				data-atlas-graph
				className={styles.graph}
				viewBox={`0 0 ${layout.width} ${layout.height}`}
				role="img"
				aria-label={`${t("graphLabel")}: ${blockTitle(neighborhood.block, t("untitled"))}`}
			>
				<defs>
					<marker id={arrow} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
						<path d="M 0 0 L 8 4 L 0 8 z" className={styles.arrow} />
					</marker>
				</defs>
				{edges.map((edge) => (
					<g key={edge.id} data-atlas-edge={edge.id}>
						<path d={edge.d} className={styles.edge} markerEnd={`url(#${arrow})`} />
						<text x={edge.labelX} y={edge.labelY} textAnchor="middle" className={styles.edgeLabel}>
							{edge.rel}
						</text>
					</g>
				))}
				<BlockNode node={positioned.center} center onOpen={onOpen} onRect={updateRect} />
				{positioned.incoming.map((node) => (
					<BlockNode key={node.block.id} node={node} onOpen={onOpen} onRect={updateRect} />
				))}
				{positioned.outgoing.map((node) => (
					<BlockNode key={node.block.id} node={node} onOpen={onOpen} onRect={updateRect} />
				))}
			</svg>

			<article className={`${styles.node} ${styles.mobileFocus}`} data-atlas-mobile-center>
				<span className={styles.nodeKind}>{neighborhood.block.kind}</span>
				<span className={styles.nodeTitle}>{blockTitle(neighborhood.block, t("untitled"))}</span>
				<span className={styles.nodeBody}>{neighborhood.block.body}</span>
				<BlockTimestamps block={neighborhood.block} full />
			</article>

			{hidden > 0 || expanded ? (
				<Button hierarchy="tertiary" onClick={() => onExpanded(!expanded)}>
					{expanded ? t("showLess") : `${t("showMore")} (${hidden})`}
				</Button>
			) : null}

			<div className={styles.lists} data-atlas-lists>
				<NeighborList
					title={t("incoming")}
					neighbors={neighborhood.incoming}
					empty={t("noIncoming")}
					onOpen={onOpen}
				/>
				<NeighborList
					title={t("outgoing")}
					neighbors={neighborhood.outgoing}
					empty={t("noOutgoing")}
					onOpen={onOpen}
				/>
			</div>

			{neighborhood.openQuestions.length > 0 ? (
				<section className={styles.questions}>
					<h3>{t("openQuestions")}</h3>
					<ul className={styles.linkList}>
						{neighborhood.openQuestions.map((block) => (
							<li key={block.id}>
								<button type="button" className={styles.resultButton} onClick={() => onOpen(block.id)}>
									<span className={styles.resultTitle}>{blockTitle(block, t("untitled"))}</span>
									<span className={styles.resultBody}>{block.body}</span>
									<BlockTimestamps block={block} />
								</button>
							</li>
						))}
					</ul>
				</section>
			) : null}
		</section>
	);
}

type Drag = {
	readonly pointerId: number;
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
}: {
	readonly node: LayoutNode;
	readonly center?: boolean;
	readonly onOpen: (id: string) => void;
	readonly onRect: (id: string, rect: LayoutNode) => void;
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
		drag.current = { pointerId: event.pointerId, kind, x: event.clientX, y: event.clientY, rect: node };
		suppressClick.current = kind === "resize";
	};
	const move = (event: ReactPointerEvent<HTMLElement>) => {
		const current = drag.current;
		if (current === undefined || current.pointerId !== event.pointerId) return;
		const dx = event.clientX - current.x;
		const dy = event.clientY - current.y;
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
		onRect(node.block.id, moveRect(node, delta.x, delta.y));
	};
	const keyboardResize = (event: ReactKeyboardEvent<HTMLElement>) => {
		const delta = arrowDelta(event.key, event.shiftKey ? 50 : 10);
		if (delta === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		onRect(node.block.id, resizeRect(node, delta.x, delta.y));
	};
	const body = (
		<>
			<span className={styles.nodeKind}>{node.block.kind}</span>
			<span className={styles.nodeTitle}>{blockTitle(node.block, t("untitled"))}</span>
			<span className={styles.nodeBody}>{node.block.body}</span>
			<BlockTimestamps block={node.block} full={center} />
		</>
	);
	const interaction = {
		onPointerMove: move,
		onPointerUp: end,
		onPointerCancel: end,
		onKeyDown: keyboardMove,
		title: t("cardInstructions"),
	};
	return (
		<foreignObject x={node.x} y={node.y} width={node.w} height={node.h} className={styles.nodeObject}>
			<div className={styles.nodeFrame}>
				{center ? (
					<article
						className={`${styles.node} ${styles.centerNode}`}
						data-atlas-center={node.block.id}
						onPointerDown={(event) => start(event, "move")}
						{...interaction}
					>
						{body}
					</article>
				) : (
					<button
						type="button"
						className={styles.node}
						data-atlas-block={node.block.id}
						data-kind={node.block.kind}
						onPointerDown={(event) => start(event, "move")}
						onClick={(event) => {
							if (suppressClick.current) {
								event.preventDefault();
								return;
							}
							onOpen(node.block.id);
						}}
						{...interaction}
					>
						{body}
					</button>
				)}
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
}: {
	readonly title: string;
	readonly neighbors: readonly Static<typeof NeighborSummary>[];
	readonly empty: string;
	readonly onOpen: (id: string) => void;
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
								{neighbor.edge.rel} · {neighbor.block.kind}
							</span>
							<span className={styles.resultBody}>{neighbor.block.body}</span>
							<BlockTimestamps block={neighbor.block} />
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}

function blockTitle(block: Static<typeof BlockSummary>, untitled: string): string {
	const title = block.title.trim();
	if (title !== "") return title;
	const firstLine = block.body.trim().split("\n", 1)[0]?.trim();
	return firstLine === "" || firstLine === undefined ? untitled : firstLine;
}
