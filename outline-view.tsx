// The Outline brainstorming view: lazy child loading, hoisting, keyboard Move,
// and explicit semantic overlays over the V9 Atlas contract.
import { Button, Text } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { ErrorLine, NotAvailable, type ThingViewProps, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	type FocusEvent,
	type KeyboardEvent,
	useEffect,
	useEffectEvent,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { type Block, BlockEditor, type Held } from "./block-editor.tsx";
import {
	type AtlasKind,
	BLOCK_KINDS,
	type NeighborhoodResult,
	type OutlineChildSummary,
	type OutlineEdgeSummary,
} from "./contract.ts";
import type { FocusMode } from "./focus-route.ts";
import { canCreateInlineTarget, InlineLinkPicker, rankInlineTargets } from "./inline-link-picker.tsx";
import { inlineLinkDraftAt, inlineLinkTargets, parseInlineLinks, stringifyInlineLink } from "./inline-links.ts";
import { InlineText } from "./inline-text.tsx";
import { BlockPicker, useRelations } from "./link-pickers.tsx";
import { messages } from "./messages.ts";
import styles from "./outline-view.module.css";
import { type Page, projectChildren, useOutlineWriting } from "./outline-writing.ts";
import { QuestionStatus } from "./question-status.tsx";
import { blockTitle } from "./view-state.ts";

export const OUTLINE_READ = ["machine"] as const;

type ScreenProps = ThingViewProps<typeof AtlasKind, typeof OUTLINE_READ, FocusMode> & { onSwitch: () => void };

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
type Neighborhood = Static<typeof NeighborhoodResult>;
type RelatedRead = { blockId: string; neighborhood?: Neighborhood; error?: string };
type ReturnPoint = {
	id: string;
	expanded: readonly string[];
	relatedOpen: boolean;
	relatedTarget?: string;
	scroller: Element | null;
	scrollTop: number;
};

function scrollContainer(view: HTMLElement | null): Element | null {
	for (let parent = view?.parentElement; parent; parent = parent.parentElement) {
		if (
			parent.scrollHeight > parent.clientHeight &&
			/^(auto|scroll|overlay)$/.test(getComputedStyle(parent).overflowY)
		) {
			return parent;
		}
	}
	return document.scrollingElement;
}

function flattenRows(
	parentId: string,
	children: ReadonlyMap<string, Child[]>,
	expanded: ReadonlySet<string>,
	path: PathEntry[],
): Row[] {
	const page = children.get(parentId);
	if (!page || !expanded.has(parentId)) return [];
	const rows: Row[] = [];
	for (const child of page) {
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
				...flattenRows(child.block.id, children, expanded, [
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

function Outline({ held, onSwitch, route }: ScreenProps) {
	const read = held.can.read;
	const edit = held.can.edit;
	const machine = held.data.machine || undefined;
	const action = useAction(held);
	const lookup = useAction(held);
	const inlineCreate = useAction(held);
	const relatedRead = useAction(held);
	const { t } = useMessages(messages);
	const rootId = route.value.blockId;
	const [pages, setPages] = useState<Record<string, Page>>({});
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
	const [loading, setLoading] = useState<ReadonlySet<string>>(new Set());
	const [selectedEdgeId, setSelectedEdgeId] = useState<string>();
	const [rootHistory, setRootHistory] = useState<ReturnPoint[]>([]);
	const [returnPoint, setReturnPoint] = useState<ReturnPoint>();
	const [linkPicker, setLinkPicker] = useState<{
		edgeId: string;
		start: number;
		query: string;
		session: symbol;
		offset: number;
		nextOffset?: number;
		results: Block[];
		selected: number;
		loading: boolean;
		error?: string;
		createKind: string;
		createError?: string;
	}>();
	const writing = useOutlineWriting(held, pages, setPages, setExpanded, setSelectedEdgeId, loading, !!linkPicker);
	const viewRef = useRef<HTMLDivElement>(null);
	const treeRef = useRef<HTMLDivElement>(null);
	const rootVisit = useRef(0);
	const [toolsEdge, setToolsEdge] = useState<string>();
	const [waitingForWrite, setWaitingForWrite] = useState(false);
	const [pendingMove, setPendingMove] = useState<{ key: string; outdent: boolean }>();
	const [overlayRow, setOverlayRow] = useState<Row>();
	const [associationRow, setAssociationRow] = useState<Row>();
	const [associationsEdgeId, setAssociationsEdgeId] = useState<string>();
	const [relatedVersion, setRelatedVersion] = useState(0);
	const [related, setRelated] = useState<RelatedRead>();
	const [relatedExpanded, setRelatedExpanded] = useState<boolean>();
	const [editor, setEditor] = useState<{ mode: "edit" | "delete"; block: Block }>();
	const [archived, setArchived] = useState<Block>();
	const [notice, setNotice] = useState<string>();
	const [resolvedTitles, setResolvedTitles] = useState<ReadonlyMap<string, string>>(new Map());
	const dismissedPicker = useRef<{ edgeId: string; start: number; query: string } | undefined>(undefined);

	const loadParent = useEffectEvent(async (parentId: string, append = false, cursor?: Cursor) => {
		if (!read) return undefined;
		const visit = rootVisit.current;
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
			if (result.kind !== "done" || rootVisit.current !== visit) return undefined;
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
			if (rootVisit.current === visit) {
				setLoading((current) => {
					const next = new Set(current);
					next.delete(parentId);
					return next;
				});
			}
		}
	});

	const resetRoot = useEffectEvent((id: string | undefined) => {
		rootVisit.current++;
		const previous = returnPoint?.id === id ? returnPoint : undefined;
		setPages({});
		setLoading(new Set());
		setSelectedEdgeId(undefined);
		setToolsEdge(undefined);
		setAssociationRow(undefined);
		setOverlayRow(undefined);
		setAssociationsEdgeId(undefined);
		setResolvedTitles(new Map());
		setLinkPicker(undefined);
		setRelated(undefined);
		setRelatedExpanded(previous?.relatedOpen);
		const branches = previous?.expanded ?? (id ? [id] : []);
		setExpanded(new Set(branches));
		for (const parentId of branches) void loadParent(parentId);
	});
	useEffect(() => {
		resetRoot(rootId);
	}, [rootId]);

	const loadRelated = useEffectEvent(
		(id: string) => read && relatedRead.overlap((ctx) => read.neighborhood({ blockId: id, depth: 1 }, ctx)),
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: Reload after an explicit outline refresh.
	useEffect(() => {
		if (!rootId) return;
		let current = true;
		void loadRelated(rootId)?.then((result) => {
			if (!current) return;
			if (result.kind === "done") setRelated({ blockId: rootId, neighborhood: result.value });
			else if (result.kind === "failed") setRelated({ blockId: rootId, error: result.error });
		});
		return () => {
			current = false;
		};
	}, [rootId, relatedVersion]);

	const refresh = useEffectEvent(async (skipId?: string) => {
		setRelatedVersion((version) => version + 1);
		const ids = new Set([...(rootId ? [rootId] : []), ...Object.keys(pages)]);
		ids.delete(skipId ?? "");
		await Promise.all([...ids].map((id) => loadParent(id)));
	});

	const ensurePage = useEffectEvent(async (parentId: string) => pages[parentId] ?? loadParent(parentId));
	const children = useMemo(() => projectChildren(pages, writing.entries), [pages, writing.entries]);
	const rows = useMemo(
		() => (rootId ? flattenRows(rootId, children, expanded, [{ blockId: rootId, edgeId: undefined }]) : []),
		[rootId, children, expanded],
	);
	const rootPage = rootId ? pages[rootId] : undefined;
	const relatedOpen = relatedExpanded ?? !rootPage?.children.length;
	const relatedAtRoot = related?.blockId === rootId ? related : undefined;
	useLayoutEffect(() => {
		if (!returnPoint || returnPoint.id !== rootId || !rootPage || !relatedAtRoot) return;
		// Wait for restored branches and Related so a short intermediate page cannot clamp the saved scroll offset.
		if (returnPoint.expanded.some((id) => loading.has(id))) return;
		if (returnPoint.relatedTarget) {
			viewRef.current
				?.querySelector<HTMLElement>(`[data-related-block="${CSS.escape(returnPoint.relatedTarget)}"]`)
				?.focus({ preventScroll: true });
		}
		const scroller = returnPoint.scroller?.isConnected ? returnPoint.scroller : scrollContainer(viewRef.current);
		if (scroller) scroller.scrollTop = returnPoint.scrollTop;
		setReturnPoint(undefined);
	}, [loading, relatedAtRoot, returnPoint, rootId, rootPage]);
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

	// A Tab pressed during an autosave needs the server edge and its new
	// revision. Resolve by the stable editor key, not the provisional edge id.
	const finishMove = useEffectEvent(() => {
		if (!pendingMove) return;
		setPendingMove(undefined);
		const row = rows.find(({ child }) => child.structuralEdge.id === writing.active);
		if (!row) return;
		const id = row.child.structuralEdge.id;
		if ((writing.keys[id] ?? id) === pendingMove.key && !writing.entries.some((e) => e.id === id))
			void moveRow(row, pendingMove.outdent ? "outdent" : "indent");
	});
	useEffect(() => {
		if (writing.failed) setPendingMove(undefined);
		if (writing.dirty || action.pending) return;
		setWaitingForWrite(false);
		if (pendingMove) finishMove();
	}, [pendingMove, writing.dirty, writing.failed, action.pending]);

	const pickerEdgeId = linkPicker?.edgeId;
	const pickerQuery = linkPicker?.query;
	const pickerSession = linkPicker?.session;
	const pickerOffset = linkPicker?.offset;
	const pickerLoading = linkPicker?.loading;
	const inlineSearch = useEffectEvent(async (query: string, offset: number) => {
		if (!read) return;
		const args = { ...(query.trim() ? { query: query.trim() } : {}), limit: 20 };
		return lookup.overlap(async (ctx) => {
			if (read.searchPage) return read.searchPage({ ...args, offset }, ctx);
			return { blocks: await read.search(args, ctx), nextOffset: undefined };
		});
	});
	useEffect(() => {
		if (
			pickerSession === undefined ||
			pickerQuery === undefined ||
			pickerOffset === undefined ||
			!pickerLoading ||
			!read
		)
			return;
		let active = true;
		const load = async () => {
			const result = await inlineSearch(pickerQuery, pickerOffset);
			if (!active || !result) return;
			setLinkPicker((current) => {
				if (current?.session !== pickerSession || current.offset !== pickerOffset) return current;
				if (result.kind === "failed") return { ...current, loading: false, error: result.error };
				const seen = new Set(current.results.map((block) => block.id));
				const added = rankInlineTargets(result.value.blocks, pickerQuery).filter((block) => {
					if (seen.has(block.id)) return false;
					seen.add(block.id);
					return true;
				});
				return {
					...current,
					results: [...current.results, ...added],
					selected: added.length > 0 ? current.results.length : current.selected,
					nextOffset: result.value.nextOffset,
					loading: false,
					error: undefined,
				};
			});
		};
		const timer = setTimeout(() => void load(), pickerOffset === 0 ? 120 : 0);
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [pickerQuery, pickerSession, pickerOffset, pickerLoading, read]);

	useEffect(() => {
		if (pickerEdgeId !== undefined && writing.active !== pickerEdgeId) setLinkPicker(undefined);
	}, [writing.active, pickerEdgeId]);

	if (!read) return <NotAvailable />;

	const openRoot = (id: string, push: boolean, source?: "related") => {
		if (writing.dirty) return;
		const cleaned = id.trim();
		if (!cleaned || cleaned === rootId) return;
		const scroller = scrollContainer(viewRef.current);
		if (push && rootId) {
			const previous: ReturnPoint = {
				id: rootId,
				expanded: [...expanded],
				relatedOpen,
				...(source === "related" ? { relatedTarget: cleaned } : {}),
				scroller,
				scrollTop: scroller?.scrollTop ?? 0,
			};
			setRootHistory((current) => [...current, previous]);
		} else {
			setRootHistory([]);
		}
		setReturnPoint(undefined);
		if (scroller) scroller.scrollTop = 0;
		route.go({ blockId: cleaned });
	};

	const back = () => {
		if (writing.dirty) return;
		const previous = rootHistory.at(-1);
		if (!previous) return;
		setRootHistory((current) => current.slice(0, -1));
		setReturnPoint(previous);
		route.go({ blockId: previous.id });
	};

	const finishBlockWrite = (block: Block) => {
		setEditor(undefined);
		if (editor?.mode !== "delete") {
			void refresh();
			return;
		}
		setNotice(undefined);
		setArchived(block);
		setToolsEdge(undefined);
		setAssociationsEdgeId(undefined);
		setAssociationRow(undefined);
		setOverlayRow(undefined);
		setSelectedEdgeId(undefined);
		setResolvedTitles((current) => {
			const next = new Map(current);
			next.delete(block.id);
			return next;
		});
		const history = rootHistory
			.filter((point) => point.id !== block.id)
			.map((point) => ({ ...point, expanded: point.expanded.filter((id) => id !== block.id) }));
		if (block.id === rootId) {
			const previous = history.pop();
			setRootHistory(history);
			setReturnPoint(previous);
			route.go(previous ? { blockId: previous.id } : {});
			return;
		}
		setRootHistory(history);
		setExpanded((current) => new Set([...current].filter((id) => id !== block.id)));
		setPages((current) =>
			Object.fromEntries(
				Object.entries(current)
					.filter(([id]) => id !== block.id)
					.map(([id, page]) => [
						id,
						{ ...page, children: page.children.filter(({ block: child }) => child.id !== block.id) },
					]),
			),
		);
		void refresh(block.id);
	};

	const undoDelete = async () => {
		if (!edit || !machine || archived?.updatedAt === undefined || writing.dirty) return;
		const expectedUpdatedAt = archived.updatedAt;
		const result = await action.run((ctx) =>
			edit.archiveBlock({ machine, blockId: archived.id, archived: false, expectedUpdatedAt }, ctx),
		);
		if (result.kind !== "done") return;
		setArchived(undefined);
		setNotice(t("restoredBlock"));
		if (rootId) void refresh();
		else openRoot(result.value.id, false);
	};

	const toggle = (row: Row) => {
		if (row.cycle) return;
		const id = row.child.block.id;
		setExpanded((current) => {
			const next = new Set(current);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
		if (!pages[id] && !loading.has(id)) void loadParent(id);
	};

	const startChild = (parentId: string) => {
		if (!edit || !machine) return;
		writing.start({ parentId, placement: { position: "end" } });
		if (!pages[parentId] && !loading.has(parentId)) void loadParent(parentId);
	};

	const previousSibling = (row: Row) => {
		const siblings = children.get(row.parentId) ?? [];
		return siblings[siblings.indexOf(row.child) - 1];
	};

	const startSibling = (row: Row, before = false) => {
		if (!edit || !machine) return;
		const anchor = before ? previousSibling(row) : row.child;
		writing.start({
			parentId: row.parentId,
			placement: anchor ? { afterEdgeId: anchor.structuralEdge.id } : { position: "start" },
		});
	};

	const shiftDraft = (row: Row, outdent: boolean) => {
		const id = row.child.structuralEdge.id;
		if (outdent) {
			if (row.grandparentId && row.parentEdgeId) {
				writing.relocate(id, { parentId: row.grandparentId, placement: { afterEdgeId: row.parentEdgeId } });
			} else setNotice(t("cannotOutdent"));
			return;
		}
		const previous = previousSibling(row);
		if (!previous) {
			setNotice(t("noPreviousSibling"));
			return;
		}
		const parentId = previous.block.id;
		writing.relocate(id, { parentId, placement: { position: "end" } });
		if (!pages[parentId] && !loading.has(parentId) && !writing.entries.some((e) => e.id === parentId))
			void loadParent(parentId);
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
		const index = page.children.findIndex((child) => child.structuralEdge.id === row.child.structuralEdge.id);
		const neighbor = page.children[index + direction];
		if (index < 0 || !neighbor) return;
		// Swap the visible pair with a same-parent move. A full permutation would omit
		// preserved edges for archived blocks (and siblings in unloaded pages).
		const [moving, anchor] = direction < 0 ? [neighbor, row.child] : [row.child, neighbor];
		const result = await action.run((ctx) =>
			edit.moveOutlineChild(
				{
					machine,
					structuralEdgeId: moving.structuralEdge.id,
					toParentId: row.parentId,
					expected: {
						childRevision: moving.childRevision,
						fromParentRevision: page.parentRevision,
						toParentRevision: page.parentRevision,
					},
					placement: { afterEdgeId: anchor.structuralEdge.id },
				},
				ctx,
			),
		);
		if (result.kind === "done") {
			setNotice(t("outlineReordered"));
			await refresh();
		}
	};

	const mergeWithPrevious = async (row: Row, previous: Child) => {
		if (!edit || !machine || action.pending) return;
		const page = pages[row.parentId];
		const targetUpdatedAt = previous.block.updatedAt;
		const sourceUpdatedAt = row.child.block.updatedAt;
		if (!page || targetUpdatedAt === undefined || sourceUpdatedAt === undefined) return;
		const joinOffset = previous.block.body.length;
		const result = await action.run((ctx) =>
			edit.mergeOutlineChild(
				{
					machine,
					parentId: row.parentId,
					targetBlockId: previous.block.id,
					targetStructuralEdgeId: previous.structuralEdge.id,
					sourceBlockId: row.child.block.id,
					sourceStructuralEdgeId: row.child.structuralEdge.id,
					expectedParentRevision: page.parentRevision,
					expectedSourceRevision: row.child.childRevision,
					expectedTargetUpdatedAt: targetUpdatedAt,
					expectedSourceUpdatedAt: sourceUpdatedAt,
				},
				ctx,
			),
		);
		if (result.kind !== "done") return;
		const { target, parentRevision } = result.value;
		const removedEdgeId = row.child.structuralEdge.id;
		const removedBlockId = row.child.block.id;
		setNotice(undefined);
		setPages((current) => {
			const next: Record<string, Page> = {};
			for (const [id, entry] of Object.entries(current)) {
				if (id === removedBlockId) continue;
				const updatedChildren = entry.children
					.filter((item) => item.structuralEdge.id !== removedEdgeId)
					.map((item, position) => ({
						...item,
						block: item.block.id === target.id ? target : item.block,
						...(id === row.parentId ? { structuralEdge: { ...item.structuralEdge, position } } : {}),
					}));
				next[id] = {
					...entry,
					parent: id === target.id ? target : entry.parent,
					children: updatedChildren,
					...(id === row.parentId ? { parentRevision } : {}),
				};
			}
			return next;
		});
		writing.focus(previous.structuralEdge.id, joinOffset);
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

	const updateLinkPicker = (edgeId: string, body: string, caret: number, fromEdit = false) => {
		const draft = inlineLinkDraftAt(body, caret);
		if (!draft) {
			dismissedPicker.current = undefined;
			setLinkPicker(undefined);
			return;
		}
		if (fromEdit) {
			dismissedPicker.current = undefined;
		} else if (
			dismissedPicker.current?.edgeId === edgeId &&
			dismissedPicker.current.start === draft.start &&
			dismissedPicker.current.query === draft.query
		) {
			return;
		}
		setLinkPicker((current) =>
			current?.edgeId === edgeId && current.start === draft.start && current.query === draft.query
				? current
				: {
						edgeId,
						start: draft.start,
						query: draft.query,
						session: Symbol(),
						offset: 0,
						results: [],
						selected: 0,
						loading: true,
						createKind: current?.edgeId === edgeId ? current.createKind : "thought",
					},
		);
	};

	const loadMoreInlineLinks = () => {
		if (!linkPicker || linkPicker.loading || linkPicker.nextOffset === undefined) return;
		const source = linkPicker;
		setLinkPicker((current) =>
			current?.session === source.session && !current.loading && current.nextOffset !== undefined
				? { ...current, offset: current.nextOffset, loading: true, error: undefined }
				: current,
		);
		writing.focus(source.edgeId, source.start + 2 + source.query.length);
	};

	const closeLinkPicker = (returnFocus = false) => {
		const current = linkPicker;
		if (current) {
			dismissedPicker.current = { edgeId: current.edgeId, start: current.start, query: current.query };
		}
		setLinkPicker(undefined);
		if (returnFocus && current) {
			writing.focus(current.edgeId, current.start + 2 + current.query.length);
		}
	};

	const pickInlineLink = (target: Block, source = linkPicker) => {
		if (!source) return;
		const row = rows.find((candidate) => candidate.child.structuralEdge.id === source.edgeId);
		if (!row) return;
		const edgeId = row.child.structuralEdge.id;
		const current = writing.entries.find((entry) => entry.id === edgeId)?.body ?? row.child.block.body;
		const end = source.start + 2 + source.query.length;
		if (current.slice(source.start, source.start + 2) !== "[[") return;
		const label = blockTitle(target, t("untitled"));
		const link = stringifyInlineLink(target.id, label);
		const next = `${current.slice(0, source.start)}${link} ${current.slice(end)}`;
		setResolvedTitles((map) => new Map(map).set(target.id, label));
		writing.change(edgeId, row.child.block, next);
		writing.focus(edgeId, source.start + link.length + 1);
		setLinkPicker(undefined);
	};

	const createInlineTarget = async () => {
		if (!edit || !machine || !linkPicker || inlineCreate.pending || !canCreateInlineTarget(linkPicker)) return;
		const title = linkPicker.query.trim();
		if (!title) return;
		const source = linkPicker;
		setLinkPicker((current) => (current ? { ...current, createError: undefined } : current));
		const result = await inlineCreate.run((ctx) =>
			edit.createBlock(
				{
					machine,
					kind: source.createKind as (typeof BLOCK_KINDS)[number],
					title,
					body: "",
					tags: [],
					space: "general",
					links: [],
				},
				ctx,
			),
		);
		if (result.kind !== "done") {
			setLinkPicker((current) =>
				current && current.edgeId === source.edgeId && current.start === source.start
					? {
							...current,
							createError: result.kind === "failed" && result.error ? result.error : t("createTargetFailed"),
						}
					: current,
			);
			return;
		}
		pickInlineLink(result.value, source);
	};

	const focusRow = (edgeId: string) => {
		setSelectedEdgeId(edgeId);
		const candidates = treeRef.current?.querySelectorAll<HTMLElement>("[data-outline-edge]");
		if (!candidates) return;
		for (const candidate of candidates) {
			if (candidate.getAttribute("data-outline-edge") === edgeId) {
				candidate.focus();
				return;
			}
		}
	};

	const isPendingSplitRow = (edgeId: string) =>
		writing.entries.some((item) => item.split && item.slot.placement.afterEdgeId === edgeId);

	const adjacentEditableRow = (row: Row, delta: -1 | 1): Row | undefined => {
		const startIndex = rows.indexOf(row);
		if (startIndex < 0) return undefined;
		for (let index = startIndex + delta; index >= 0 && index < rows.length; index += delta) {
			const candidate = rows[index]!;
			if (!isPendingSplitRow(candidate.child.structuralEdge.id)) return candidate;
		}
		return undefined;
	};

	const bodyKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>, row: Row, draft: boolean) => {
		if (event.nativeEvent.isComposing) return;
		const node = event.currentTarget;
		const body = node.value;
		const edgeId = row.child.structuralEdge.id;
		if (linkPicker?.edgeId === edgeId) {
			if (event.key === "Escape") {
				event.preventDefault();
				closeLinkPicker(false);
				return;
			}
			if (event.key === "ArrowDown" || event.key === "ArrowUp") {
				event.preventDefault();
				const delta = event.key === "ArrowDown" ? 1 : -1;
				setLinkPicker((current) =>
					current
						? {
								...current,
								selected: current.results.length
									? (current.selected + delta + current.results.length) % current.results.length
									: 0,
							}
						: current,
				);
				return;
			}
			if ((event.key === "Home" || event.key === "End") && linkPicker.results.length > 0) {
				event.preventDefault();
				const isHome = event.key === "Home";
				setLinkPicker((current) =>
					current ? { ...current, selected: isHome ? 0 : current.results.length - 1 } : current,
				);
				return;
			}
			if (event.key === "Enter" && !event.shiftKey) {
				event.preventDefault();
				const target = linkPicker.results[linkPicker.selected];
				if (target) pickInlineLink(target);
				return;
			}
			if (event.key === "Tab") {
				const canTabToControl =
					linkPicker.nextOffset !== undefined || (!!edit && !!machine && canCreateInlineTarget(linkPicker));
				if (event.shiftKey || !canTabToControl) event.preventDefault();
				return;
			}
		}
		if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
			event.preventDefault();
			if (!draft && !writing.dirty && !action.pending) {
				void reorderRow(row, event.key === "ArrowUp" ? -1 : 1);
			}
			return;
		}
		if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
			if (event.key === "ArrowUp" && node.selectionStart === 0 && node.selectionEnd === 0) {
				const previous = adjacentEditableRow(row, -1);
				if (previous) {
					event.preventDefault();
					writing.focus(previous.child.structuralEdge.id);
				}
				return;
			}
			if (event.key === "ArrowDown" && node.selectionStart === body.length && node.selectionEnd === body.length) {
				const next = adjacentEditableRow(row, 1);
				if (next) {
					event.preventDefault();
					writing.focus(next.child.structuralEdge.id, 0);
				}
				return;
			}
			if (event.key === "Backspace" && node.selectionStart === 0 && node.selectionEnd === 0) {
				if (draft) {
					if (body === "") {
						event.preventDefault();
						const previous = adjacentEditableRow(row, -1);
						if (previous) writing.focus(previous.child.structuralEdge.id);
						else writing.blur(edgeId);
					}
					return;
				}
				const previous = previousSibling(row);
				if (!previous || writing.entries.some((entry) => entry.id === previous.structuralEdge.id)) return;
				event.preventDefault();
				if (!rootPage?.canMerge) {
					setNotice(t("mergeUnavailable"));
					return;
				}
				if (writing.dirty || action.pending) {
					setWaitingForWrite(true);
					return;
				}
				if (row.child.block.title.trim()) {
					setNotice(t("mergeBlockedTitled"));
					return;
				}
				if (row.child.hasChildren || (pages[row.child.block.id]?.children.length ?? 0) > 0) {
					setNotice(t("mergeBlockedChildren"));
					return;
				}
				if (row.child.overlays.length > 0) {
					setNotice(t("mergeBlockedLinks"));
					return;
				}
				void mergeWithPrevious(row, previous);
				return;
			}
		}
		if (event.key === "Escape") {
			event.preventDefault();
			const item = node.closest<HTMLElement>("[role='treeitem']");
			const wrapper = item?.parentElement;
			const neighbor = wrapper?.previousElementSibling ?? wrapper?.nextElementSibling;
			const previous = neighbor?.querySelector<HTMLElement>("[data-outline-row]");
			if (draft && !body.trim() && previous) previous.focus();
			else item?.focus();
		} else if (event.key === "Enter" && !event.shiftKey && node.selectionStart === node.selectionEnd) {
			event.preventDefault();
			const offset = node.selectionStart;
			if (offset === 0 || offset === body.length) {
				if (!draft || body.trim()) startSibling(row, offset === 0 && !!body);
				return;
			}
			if (!rootPage?.canSplit) {
				setNotice(t("splitUnavailable"));
				return;
			}
			const prefix = body.slice(0, offset);
			const suffix = body.slice(offset);
			const insideLink = parseInlineLinks(body).some(
				(part) => part.type === "link" && offset > part.start && offset < part.start + part.raw.length,
			);
			if (!prefix.trim() || !suffix.trim() || insideLink || !prefix.isWellFormed() || !suffix.isWellFormed()) {
				setNotice(t("splitBoundary"));
				return;
			}
			setNotice(undefined);
			writing.start({ parentId: row.parentId, placement: { afterEdgeId: edgeId } }, { prefix, suffix });
		} else if (event.key === "Tab") {
			event.preventDefault();
			if (draft && writing.saving !== edgeId && !writing.entries.some((e) => e.id === edgeId && e.split))
				shiftDraft(row, event.shiftKey);
			else if (writing.dirty || action.pending)
				setPendingMove({ key: writing.keys[edgeId] ?? edgeId, outdent: event.shiftKey });
			else void moveRow(row, event.shiftKey ? "outdent" : "indent");
		}
	};

	const rowKeyDown = (event: KeyboardEvent<HTMLDivElement>, row: Row) => {
		if (event.target !== event.currentTarget) return;
		const rowIndex = rows.indexOf(row);
		const rowHasChildren = row.child.hasChildren || (pages[row.child.block.id]?.children.length ?? 0) > 0;
		const rowExpanded = !row.cycle && expanded.has(row.child.block.id);
		if (!event.altKey && !event.ctrlKey && !event.metaKey) {
			if (event.key === "ArrowDown") {
				const next = rows[rowIndex + 1];
				if (next) {
					event.preventDefault();
					focusRow(next.child.structuralEdge.id);
				}
				return;
			}
			if (event.key === "ArrowUp") {
				const previous = rows[rowIndex - 1];
				if (previous) {
					event.preventDefault();
					focusRow(previous.child.structuralEdge.id);
				}
				return;
			}
			if (event.key === "Home" && rows[0]) {
				event.preventDefault();
				focusRow(rows[0].child.structuralEdge.id);
				return;
			}
			if (event.key === "End" && rows.length > 0) {
				event.preventDefault();
				focusRow(rows[rows.length - 1]!.child.structuralEdge.id);
				return;
			}
			if (event.key === "ArrowRight") {
				if (!row.cycle && rowHasChildren) {
					event.preventDefault();
					if (!rowExpanded) toggle(row);
					else if (rows[rowIndex + 1]?.parentId === row.child.block.id) {
						focusRow(rows[rowIndex + 1]!.child.structuralEdge.id);
					}
				}
				return;
			}
			if (event.key === "ArrowLeft") {
				if (rowExpanded) {
					event.preventDefault();
					toggle(row);
				} else if (row.parentEdgeId) {
					event.preventDefault();
					focusRow(row.parentEdgeId);
				}
				return;
			}
		}
		if (!edit || !machine) return;
		if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
			event.preventDefault();
			if (!writing.dirty && !action.pending) {
				void reorderRow(row, event.key === "ArrowUp" ? -1 : 1);
			}
		} else if (event.key === "F2") {
			event.preventDefault();
			writing.focus(row.child.structuralEdge.id);
		} else if (event.key === "Enter") {
			event.preventDefault();
			startSibling(row);
		} else if (event.key === "Tab" && !writing.dirty) {
			event.preventDefault();
			void moveRow(row, event.shiftKey ? "outdent" : "indent");
		}
	};

	const blurWritingSurface = (edgeId: string, event: FocusEvent<HTMLElement>) => {
		if (inlineCreate.pending) return;
		const next = event.relatedTarget;
		if (next instanceof Element && (next.closest("[data-inline-picker]") || next === writing.input.current)) {
			return;
		}
		writing.blur(edgeId);
		setLinkPicker(undefined);
	};

	return (
		<div
			ref={viewRef}
			className={styles.view}
			onClickCapture={(event) => {
				// Do not navigate away, change structure or launch a stale dialog while saving.
				if (!writing.dirty || !(event.target instanceof Element)) return;
				const control = event.target.closest("a,button");
				if (control && !control.closest("[data-writing-control]")) {
					setWaitingForWrite(true);
					event.preventDefault();
					event.stopPropagation();
				}
			}}
		>
			<header className={styles.header}>
				<h1 className={styles.title}>{t("outline")}</h1>
				<button className={styles.viewLink} type="button" onClick={onSwitch}>
					{t("focus")}
				</button>
			</header>

			<section className={styles.rootSearch} aria-label={t("findRoot")}>
				<BlockPicker
					held={held}
					exclude={[]}
					searchLabel={t("outlineSearch")}
					paginate
					onPick={(block) => openRoot(block.id, false)}
				/>
			</section>

			{rootId && !rootPage && rootHistory.length > 0 ? (
				<Button hierarchy="tertiary" onClick={back}>
					{t("back")}
				</Button>
			) : null}
			{rootId && rootPage ? (
				<>
					<section className={styles.root} data-outline-root>
						<div>
							{rootPage.parent.title.trim() ? <h2>{rootPage.parent.title}</h2> : null}
							<p className={styles.meta}>
								{rootPage.parent.kind} · {rootPage.parent.space}
							</p>
						</div>
						<div className={styles.rowActions}>
							{rootHistory.length > 0 ? (
								<Button hierarchy="tertiary" onClick={back}>
									{t("back")}
								</Button>
							) : null}
							<Button
								disabled={!edit || action.pending}
								onClick={() => setEditor({ mode: "edit", block: rootPage.parent })}
							>
								{t("editShort")}
							</Button>
							{edit ? (
								<Button
									hierarchy="tertiary"
									disabled={action.pending}
									onClick={() => setEditor({ mode: "delete", block: rootPage.parent })}
								>
									{t("deleteShort")}
								</Button>
							) : null}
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

			{writing.failed ? (
				<div className={styles.recovery} role="alert" data-writing-control>
					{writing.failed} <ErrorLine text={writing.error} />
					<Button onClick={writing.retry}>{t("retryWriting")}</Button>
					<Button hierarchy="tertiary" onClick={writing.discard}>
						{writing.confirmDiscard ? t("confirmDiscardWriting") : t("discardWriting")}
					</Button>
				</div>
			) : null}
			<ErrorLine text={action.error} />
			{notice ? <Text>{notice}</Text> : null}
			{edit && archived ? (
				<div className={styles.rowActions}>
					<output>{t("archivedBlock", blockTitle(archived, untitled).slice(0, 64))}</output>
					<Button hierarchy="tertiary" disabled={action.pending} onClick={() => void undoDelete()}>
						{t("undoDelete")}
					</Button>
				</div>
			) : null}

			{rootId ? (
				<div ref={treeRef} className={styles.tree} role="tree" aria-label={t("outline")}>
					{rows.map((row) => {
						const edgeId = row.child.structuralEdge.id;
						const block = row.child.block;
						const entry = writing.entries.find((item) => item.id === edgeId);
						const draft = !!entry?.slot;
						// Project the prefix while its atomic write is queued. Keep the full
						// source snapshot untouched for the server comparison and retry.
						const pendingSplit = writing.entries.find(
							(item) => item.split && item.slot.placement.afterEdgeId === edgeId,
						)?.split;
						const body = pendingSplit?.prefix ?? entry?.body ?? block.body;
						const title = blockTitle(block, t("untitled"));
						const active = writing.active === edgeId;
						const editable = !!edit && !!machine && !pendingSplit;
						const hasChildren =
							!draft && !row.cycle && (row.child.hasChildren || !!pages[row.child.block.id]?.children.length);
						const isExpanded = !row.cycle && expanded.has(row.child.block.id);
						const pickerOpen = active && linkPicker?.edgeId === edgeId;
						const pickerId = `inline-picker-${edgeId}`;
						return (
							<div
								key={writing.keys[edgeId] ?? edgeId}
								className={styles.item}
								role="none"
								style={{ marginInlineStart: `${row.depth * 1.5}rem` }}
							>
								<div
									className={styles.row}
									role="treeitem"
									aria-level={row.depth + 1}
									aria-expanded={hasChildren ? isExpanded : undefined}
									aria-selected={selectedEdgeId === edgeId}
									aria-label={title}
									data-outline-row
									data-outline-draft={draft || undefined}
									data-outline-edge={edgeId}
									data-outline-depth={row.depth}
									tabIndex={selectedEdgeId === edgeId || (!selectedEdgeId && rows[0] === row) ? 0 : -1}
									onFocus={() => setSelectedEdgeId(edgeId)}
									onKeyDown={(event) => {
										if (!draft && !pendingSplit) rowKeyDown(event, row);
									}}
									onClick={(event) => {
										if (event.target === event.currentTarget) event.currentTarget.focus();
									}}
								>
									<div className={styles.rowMain}>
										{hasChildren ? (
											<Button
												hierarchy="tertiary"
												aria-label={`${isExpanded ? t("collapse") : t("expand")} ${title}`}
												onClick={() => toggle(row)}
											>
												{isExpanded ? "▾" : "▸"}
											</Button>
										) : (
											<span className={styles.spacer} aria-hidden="true">
												•
											</span>
										)}
										<div className={styles.writing}>
											{block.title.trim() ? (
												<button
													type="button"
													className={styles.titleButton}
													onClick={(event) =>
														event.currentTarget.closest<HTMLElement>("[role='treeitem']")?.focus()
													}
													onDoubleClick={() => openRoot(block.id, true)}
												>
													{block.title}
												</button>
											) : null}
											{active && editable ? (
												<textarea
													ref={writing.input}
													className={styles.bodyInput}
													rows={1}
													aria-label={draft ? t("newBullet") : `${t("editBody")} ${title}`}
													aria-controls={pickerOpen ? pickerId : undefined}
													aria-activedescendant={
														pickerOpen && linkPicker.results.length > 0
															? `${pickerId}-opt-${linkPicker.selected}`
															: undefined
													}
													placeholder={t("bulletPlaceholder")}
													value={body}
													onCompositionStart={() => writing.setComposing(true)}
													onCompositionEnd={() => writing.setComposing(false)}
													onChange={(event) => {
														const value = event.currentTarget.value;
														writing.change(edgeId, block, value);
														updateLinkPicker(edgeId, value, event.currentTarget.selectionStart, true);
													}}
													onSelect={(event) =>
														updateLinkPicker(
															edgeId,
															event.currentTarget.value,
															event.currentTarget.selectionStart,
														)
													}
													onBlur={(event) => blurWritingSurface(edgeId, event)}
													onKeyDown={(event) => bodyKeyDown(event, row, draft)}
												/>
											) : (
												<div className={styles.body}>
													<InlineText
														text={body || (editable ? t("bulletPlaceholder") : "")}
														onEdit={editable ? (offset) => writing.focus(edgeId, offset) : undefined}
														onOpen={(id) => openRoot(id, true)}
														titleFor={(id, cached) => titles.get(id) ?? resolvedTitles.get(id) ?? cached}
													/>
												</div>
											)}
											{pickerOpen ? (
												<InlineLinkPicker
													id={pickerId}
													query={linkPicker.query}
													results={linkPicker.results}
													selected={linkPicker.selected}
													loading={linkPicker.loading}
													nextOffset={linkPicker.nextOffset}
													error={linkPicker.error}
													emptyText={t("noInlineTargets")}
													canCreate={!!edit && !!machine}
													createKind={linkPicker.createKind}
													creating={inlineCreate.pending}
													createError={linkPicker.createError}
													onPick={(target) => pickInlineLink(target)}
													onLoadMore={loadMoreInlineLinks}
													onCreateKindChange={(kind) =>
														setLinkPicker((current) =>
															current ? { ...current, createKind: kind } : current,
														)
													}
													onCreateTarget={() => void createInlineTarget()}
													onClose={() => closeLinkPicker(true)}
													onBlurContainer={(event) => blurWritingSurface(edgeId, event)}
												/>
											) : null}
										</div>
										{block.kind !== "thought" ? <span className={styles.kind}>{block.kind}</span> : null}
										{block.kind === "question" ? <QuestionStatus block={block} /> : null}
										{row.cycle ? <span className={styles.cycle}>{t("cycleBlocked")}</span> : null}
										{!draft && !active ? (
											<button
												type="button"
												className={styles.more}
												aria-label={`${t("bulletTools")} ${title}`}
												aria-expanded={toolsEdge === edgeId}
												onClick={() => setToolsEdge(toolsEdge === edgeId ? undefined : edgeId)}
											>
												•••
											</button>
										) : null}
									</div>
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
									{!draft && !active && toolsEdge === edgeId ? (
										<div className={styles.rowActions}>
											<Button hierarchy="tertiary" onClick={() => openRoot(row.child.block.id, true)}>
												{t("hoist")}
											</Button>
											<Button
												hierarchy="tertiary"
												disabled={!edit || action.pending}
												onClick={() => startChild(row.child.block.id)}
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
												onClick={() => setEditor({ mode: "edit", block: block })}
											>
												{t("editShort")}
											</Button>
											{edit && !row.cycle ? (
												<Button
													hierarchy="tertiary"
													disabled={action.pending}
													onClick={() => setEditor({ mode: "delete", block })}
												>
													{t("deleteShort")}
												</Button>
											) : null}
										</div>
									) : null}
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
								{isExpanded && children.get(row.child.block.id)?.length === 0 ? (
									<p className={styles.empty}>{t("noChildren")}</p>
								) : null}
								{pages[row.parentId]?.nextCursor &&
								row === rows.filter((candidate) => candidate.parentId === row.parentId).at(-1) ? (
									<Button
										hierarchy="tertiary"
										data-writing-control
										onClick={() => void loadParent(row.parentId, true, pages[row.parentId]!.nextCursor!)}
									>
										{t("loadMore")}
									</Button>
								) : null}
							</div>
						);
					})}
				</div>
			) : null}
			{rootId && rootPage && edit && machine ? (
				<button
					type="button"
					className={styles.writeBullet}
					data-writing-control
					onClick={() => startChild(rootId)}
				>
					<span aria-hidden="true">+</span> {t("writeBullet")}
				</button>
			) : null}
			{writing.dirty && !writing.failed ? (
				<output className={styles.meta}>{waitingForWrite ? t("waitForWrite") : t("savingBody")}</output>
			) : null}
			{rootId && loading.has(rootId) ? <Text>{t("loadingNeighborhood")}</Text> : null}
			{rootPage && relatedAtRoot ? (
				<RelatedBlocks
					read={relatedAtRoot}
					open={relatedOpen}
					onToggle={() => setRelatedExpanded(!relatedOpen)}
					onOpen={(id) => openRoot(id, true, "related")}
				/>
			) : null}

			{edit && editor ? (
				<BlockEditor
					held={held}
					mode={editor.mode}
					focus={editor.block}
					defaultSpace={editor.block.space}
					deleteDetail={t("outlineDeleteDescendants")}
					onClose={() => setEditor(undefined)}
					onDone={finishBlockWrite}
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
				<div className={styles.missingTarget}>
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

function semanticConnections(neighborhood: Neighborhood) {
	return [
		...neighborhood.incoming.map((entry) => ({ ...entry, direction: "in" as const })),
		...neighborhood.outgoing.map((entry) => ({ ...entry, direction: "out" as const })),
	].filter((entry) => entry.edge.rel !== "child_of");
}

function RelatedBlocks({
	read: { blockId, neighborhood, error },
	open,
	onToggle,
	onOpen,
}: {
	read: RelatedRead;
	open: boolean;
	onToggle: () => void;
	onOpen: (blockId: string) => void;
}) {
	const { t } = useMessages(messages);
	const listId = useId();
	const neighbors = new Map<string, ReturnType<typeof semanticConnections>>();
	if (neighborhood) {
		for (const entry of semanticConnections(neighborhood)) {
			if (entry.block.id === blockId) continue;
			const connections = neighbors.get(entry.block.id);
			if (connections) connections.push(entry);
			else neighbors.set(entry.block.id, [entry]);
		}
	}
	if (!neighbors.size && !error) return null;
	return (
		<section className={styles.associationPanel} aria-label={t("relatedBlocks")}>
			{neighbors.size > 0 ? (
				<>
					<button
						type="button"
						className={styles.relatedToggle}
						aria-expanded={open}
						aria-controls={listId}
						onClick={onToggle}
					>
						<span aria-hidden="true">{open ? "▾" : "▸"}</span> {t("relatedCount", neighbors.size)}
					</button>
					<ul id={listId} className={styles.relatedList} hidden={!open}>
						{[...neighbors].map(([id, entries]) => (
							<li key={id}>
								<div className={styles.relatedRow}>
									<button
										type="button"
										className={`${styles.inlineLink} ${styles.relatedLink}`}
										data-related-block={id}
										onClick={() => onOpen(id)}
									>
										{blockTitle(entries[0]!.block, t("untitled"))}
									</button>
									<span className={styles.relationBadges}>
										{entries.map(({ edge, direction }) => (
											<span key={edge.id} className={styles.relationBadge}>
												{direction === "in" ? t("incoming") : t("outgoing")} · {edge.rel}
											</span>
										))}
									</span>
								</div>
							</li>
						))}
					</ul>
				</>
			) : null}
			<ErrorLine text={error} />
		</section>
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
	const entries = neighborhood ? semanticConnections(neighborhood) : [];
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
