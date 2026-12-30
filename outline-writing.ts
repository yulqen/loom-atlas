// Unsaved bullets are a projection over the real pages, never Loom blocks. A
// local id can be the anchor or parent of *later* drafts while a write is in flight.
import type { Static } from "@earendil-works/pi-roam/v1";
import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import {
	type Dispatch,
	type SetStateAction,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import type { Block, Held } from "./block-editor.tsx";
import type { BLOCK_KINDS, OutlineChildrenResult, OutlineChildSummary, OutlinePlacement } from "./contract.ts";
import { inlineLinkTargets } from "./inline-links.ts";
import { messages } from "./messages.ts";

export type Page = Static<typeof OutlineChildrenResult>;
type Child = Static<typeof OutlineChildSummary>;
type Slot = { parentId: string; placement: Static<typeof OutlinePlacement> };
type Split = { prefix: string; suffix: string };
type Entry = { id: string; body: string } & (
	| { base: Block; slot?: never; split?: never }
	| { base?: never; slot: Slot; split?: Split }
);

type Setter<T> = Dispatch<SetStateAction<T>>;

function insert(children: Child[], child: Child, placement: Slot["placement"]) {
	const index = placement.afterEdgeId
		? children.findIndex((c) => c.structuralEdge.id === placement.afterEdgeId) + 1
		: placement.position === "start"
			? 0
			: children.length;
	return [...children.slice(0, index), child, ...children.slice(index)];
}

export function projectChildren(pages: Record<string, Page>, entries: Entry[]) {
	const children = new Map(Object.values(pages).map((page) => [page.parent.id, page.children]));
	for (const entry of entries) {
		if (!entry.slot) continue;
		const { parentId, placement } = entry.slot;
		const { id, body } = entry;
		const child: Child = {
			block: { id, body, title: "", kind: "thought", tags: [], space: "" },
			structuralEdge: { id, fromId: id, toId: parentId, rel: "child_of", note: "" },
			childRevision: 0,
			hasChildren: false,
			overlays: [],
		};
		children.set(parentId, insert(children.get(parentId) ?? [], child, placement));
	}
	return children;
}

function replaceBlock(pages: Record<string, Page>, block: Block) {
	const next = { ...pages };
	for (const [id, page] of Object.entries(pages)) {
		next[id] = {
			...page,
			parent: id === block.id ? block : page.parent,
			children: page.children.map((child) => (child.block.id === block.id ? { ...child, block } : child)),
		};
	}
	return next;
}

function addChild(pages: Record<string, Page>, slot: Slot, child: Child, parentRevision: number) {
	const page = pages[slot.parentId];
	if (!page || page.children.some((c) => c.structuralEdge.id === child.structuralEdge.id)) return pages;
	const children = insert(page.children, child, slot.placement).map((item, position) => ({
		...item,
		structuralEdge: { ...item.structuralEdge, position },
	}));
	const last = children.at(-1)!;
	return {
		...pages,
		[slot.parentId]: {
			...page,
			children,
			parentRevision,
			...(page.nextCursor
				? { nextCursor: { afterPosition: children.length - 1, afterEdgeId: last.structuralEdge.id } }
				: {}),
		},
	};
}

// Replace temporary references without losing edits typed after the request began.
function acknowledge(entries: Entry[], sent: Entry, block: Block, edgeId: string): Entry[] {
	const next: Entry[] = [];
	for (const entry of entries) {
		if (entry.id === sent.id) {
			if (entry.body !== sent.body) next.push({ id: edgeId, base: block, body: entry.body });
		} else if (entry.slot) {
			const { parentId, placement } = entry.slot;
			next.push({
				...entry,
				slot: {
					parentId: parentId === sent.id ? block.id : parentId,
					placement: placement.afterEdgeId === sent.id ? { afterEdgeId: edgeId } : placement,
				},
			});
		} else next.push(entry);
	}
	return next;
}

export function useOutlineWriting(
	held: Held,
	pages: Record<string, Page>,
	setPages: Setter<Record<string, Page>>,
	setExpanded: Setter<ReadonlySet<string>>,
	setSelected: Setter<string | undefined>,
	loading: ReadonlySet<string>,
	holdAutosave = false,
) {
	const { t } = useMessages(messages);
	const save = useAction(held);
	const [entries, setEntries] = useState<Entry[]>([]);
	const [active, setActive] = useState<string>();
	const [focusTick, setFocusTick] = useState(0);
	const [failed, setFailed] = useState<string>();
	const [confirmDiscard, setConfirmDiscard] = useState(false);
	const [composing, setComposing] = useState(false);
	const [saving, setSaving] = useState<string>();
	const [keys, setKeys] = useState<Record<string, string>>({});
	const sequence = useRef(0);
	const input = useRef<HTMLTextAreaElement>(null);
	const caret = useRef<number | undefined>(undefined);
	const activeKey = active && (keys[active] ?? active);
	// biome-ignore lint/correctness/useExhaustiveDependencies: focusTick reapplies the caret after inserting a link in the same row.
	useLayoutEffect(() => {
		const node = input.current;
		if (!node || !activeKey) return;
		node.focus();
		const offset = caret.current ?? node.value.length;
		node.setSelectionRange(offset, offset);
	}, [activeKey, focusTick]);

	const focus = (id: string, offset?: number) => {
		caret.current = offset;
		setFocusTick((current) => current + 1);
		setEntries((list) =>
			list.filter(
				(entry) => entry.id === id || entry.base || entry.split || entry.body.trim() || saving === entry.id,
			),
		);
		setActive(id);
		setSelected(id);
	};
	const start = (slot: Slot, split?: Split) => {
		const id = `draft:${++sequence.current}`;
		setEntries((list) => [...list, { id, slot, ...(split ? { split } : {}), body: split?.suffix ?? "" }]);
		setExpanded((current) => new Set(current).add(slot.parentId));
		focus(id, 0);
	};
	const relocate = (id: string, slot: Slot) => {
		setEntries((list) => list.map((entry) => (entry.id === id ? { id, slot, body: entry.body } : entry)));
		setExpanded((current) => new Set(current).add(slot.parentId));
	};
	const change = (id: string, base: Block, body: string) => {
		setConfirmDiscard(false);
		if (failed === t("emptyBody") && body.trim()) setFailed(undefined);
		setEntries((list) =>
			list.some((entry) => entry.id === id)
				? list.map((entry) => (entry.id === id ? { ...entry, body } : entry))
				: [...list, { id, base, body }],
		);
	};
	const blur = (id: string) => {
		setActive((current) => (current === id ? undefined : current));
		setComposing(false);
		setEntries((list) =>
			list.filter((entry) => entry.id !== id || entry.base || entry.split || entry.body.trim() || saving === id),
		);
	};

	// One queue for structural creates and patches. A follower waits for the
	// preceding revision/id; the textareas never wait for the network.
	const first = entries.find((entry) => entry.base || entry.split || entry.body.trim());
	const dirty = !!first || !!saving;
	const persist = useEffectEvent(async () => {
		const { edit, read } = held.can;
		const machine = held.data.machine;
		if (!edit || !machine || !read || !first || saving) return;
		const { id, body, base, slot } = first;
		if (base && body === base.body) {
			setEntries((list) => list.filter((entry) => entry !== first));
			return;
		}
		if (base && !body.trim() && !base.title.trim()) {
			setFailed(t("emptyBody"));
			return;
		}
		setSaving(id);
		try {
			if (base) {
				const previousTargets = new Set(inlineLinkTargets(base.body));
				const addedTargets = inlineLinkTargets(body).filter((target) => !previousTargets.has(target));
				const result = await save.run(async (ctx) => {
					// A previous post-create read may have failed. Never silently
					// adopt someone else's intervening body as our own baseline.
					let original =
						base.updatedAt === undefined || addedTargets.length > 0
							? (await read.blocksByIds({ ids: [base.id] }, ctx))[0]
							: base;
					if (!original || original.updatedAt === undefined) throw new Error(t("bodyChanged"));
					// A retry after a multi-link write may find the desired body already
					// saved. Continue idempotently; a different body is a real conflict.
					if (original.body !== base.body && original.body !== body) throw new Error(t("bodyChanged"));
					if (addedTargets.length > 0) {
						for (const targetId of addedTargets) {
							const expectedUpdatedAt = original.updatedAt;
							if (expectedUpdatedAt === undefined) throw new Error(t("bodyChanged"));
							const associated = await edit.associateInlineLink(
								{
									machine,
									blockId: original.id,
									targetId,
									rel: "mentions",
									direction: "outgoing",
									body,
									expectedUpdatedAt,
								},
								ctx,
							);
							original = associated.block;
						}
						return original;
					}
					if (original.body !== base.body) throw new Error(t("bodyChanged"));
					return edit.updateBlock(
						{
							machine,
							blockId: original.id,
							expectedUpdatedAt: original.updatedAt,
							kind: original.kind as (typeof BLOCK_KINDS)[number],
							title: original.title,
							tags: original.tags,
							body,
						},
						ctx,
					);
				});
				if (result.kind !== "done") {
					setFailed(t("saveFailed"));
					return;
				}
				setPages((current) => replaceBlock(current, result.value));
				setEntries((list) => acknowledge(list, first, result.value, id));
				return;
			}

			const { parentId, placement } = slot;
			const page = pages[parentId];
			if (!page) {
				const result = await save.run((ctx) => read.outlineChildren({ parentId, limit: 200 }, ctx));
				if (result.kind !== "done") {
					setFailed(t("saveFailed"));
					return;
				}
				setPages((current) => ({ ...current, [parentId]: result.value }));
				return;
			}
			const commitSibling = (child: Child, revision: number, original?: Block) => {
				const { block, structuralEdge } = child;
				// A split always submits the exact suffix at Enter. Any later keystrokes
				// are a queued update to the real sibling, not a second creation.
				const sent = first.split ? { ...first, body: first.split.suffix } : first;
				setPages((current) =>
					addChild(original ? replaceBlock(current, original) : current, slot, child, revision),
				);
				setEntries((list) => acknowledge(list, sent, block, structuralEdge.id));
				setKeys((current) => ({ ...current, [structuralEdge.id]: id }));
				setActive((current) => (current === id ? structuralEdge.id : current));
				setSelected((current) => (current === id ? structuralEdge.id : current));
				setExpanded((current) => {
					if (!current.has(id)) return current;
					const next = new Set(current);
					next.delete(id);
					return next.add(block.id);
				});
			};
			if (first.split) {
				// Earlier queued edits/creates have saved the *whole* body. No
				// standalone patch ever writes just the prefix, even on retry.
				const source = page.children.find((item) => item.structuralEdge.id === placement.afterEdgeId);
				if (
					!source ||
					source.block.updatedAt === undefined ||
					source.block.body !== first.split.prefix + first.split.suffix
				) {
					setFailed(t("bodyChanged"));
					return;
				}
				const expectedUpdatedAt = source.block.updatedAt;
				const halves = first.split;
				const suffixTargets = inlineLinkTargets(halves.suffix);
				const result = await save.run((ctx) =>
					edit.splitOutlineChild(
						{
							machine,
							parentId,
							blockId: source.block.id,
							structuralEdgeId: source.structuralEdge.id,
							expectedParentRevision: page.parentRevision,
							expectedChildRevision: source.childRevision,
							expectedUpdatedAt,
							...halves,
							...(suffixTargets.length > 0
								? { suffixLinks: suffixTargets.map((toId) => ({ toId, rel: "mentions" })) }
								: {}),
						},
						ctx,
					),
				);
				if (result.kind !== "done") {
					setFailed(t("splitFailed"));
					return;
				}
				commitSibling(result.value.sibling, result.value.parentRevision, result.value.original);
				return;
			}
			if (page.nextCursor && placement.position === "end") {
				setFailed(t("loadBeforeAppend"));
				return;
			}
			const result = await save.run((ctx) =>
				edit.createOutlineChild(
					{
						machine,
						parentId,
						placement,
						expectedParentRevision: page.parentRevision,
						block: {
							kind: "thought",
							title: "",
							body,
							tags: [],
							links: inlineLinkTargets(body).map((toId) => ({ toId, rel: "mentions" })),
						},
						space: "",
					},
					ctx,
				),
			);
			if (result.kind !== "done" || !result.value.structuralEdge) {
				setFailed(t("saveFailed"));
				return;
			}
			const structuralEdge = result.value.structuralEdge;
			// The write has committed. Read its content version for Edit and Link;
			// never replay the create if this independent read fails.
			const lookup = await save.run((ctx) => read.blocksByIds({ ids: [structuralEdge.fromId] }, ctx));
			const created = lookup.kind === "done" ? lookup.value[0] : undefined;
			const block: Block =
				created?.body === body
					? created
					: {
							id: structuralEdge.fromId,
							title: "",
							body,
							kind: "thought",
							tags: [],
							space: page.parent.space,
						};
			const child = {
				block,
				structuralEdge,
				childRevision: result.value.childRevision ?? 1,
				overlays: [],
				hasChildren: false,
			};
			const revision = result.value.parentRevision ?? page.parentRevision + 1;
			commitSibling(child, revision);
		} finally {
			setSaving(undefined);
		}
	});
	useEffect(() => {
		if (!dirty) {
			setFailed(undefined);
			setConfirmDiscard(false);
		}
	}, [dirty]);
	const waiting = first?.slot && loading.has(first.slot.parentId);
	useEffect(() => {
		if (!first || saving || failed || waiting || ((composing || holdAutosave) && first.id === active && !first.split))
			return;
		const timer = setTimeout(() => void persist(), first.id === active && !first.split ? 400 : 0);
		return () => clearTimeout(timer);
	}, [first, active, saving, failed, composing, holdAutosave, waiting]);
	useEffect(() => {
		if (!dirty) return;
		const protect = (event: BeforeUnloadEvent) => event.preventDefault();
		window.addEventListener("beforeunload", protect);
		return () => window.removeEventListener("beforeunload", protect);
	}, [dirty]);
	return {
		entries,
		active,
		input,
		keys,
		focus,
		start,
		relocate,
		change,
		blur,
		setComposing,
		dirty,
		saving,
		failed,
		error: save.error,
		confirmDiscard,
		discard: () => {
			if (!confirmDiscard) {
				setConfirmDiscard(true);
				return;
			}
			setActive(undefined);
			setSelected(undefined);
			setEntries([]);
			setConfirmDiscard(false);
			setFailed(undefined);
		},
		retry: () => {
			setConfirmDiscard(false);
			setFailed(undefined);
		},
	};
}
