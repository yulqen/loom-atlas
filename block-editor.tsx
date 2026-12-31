import { Button } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { ErrorLine, type ThingViewProps, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { type AtlasKind, BLOCK_KINDS, type BlockSummary, type CreateBlock } from "./contract.ts";
import { normalizeFilters } from "./filters.ts";
import type { FocusMode } from "./focus-route.ts";
import styles from "./focus-view.module.css";
import { type LinkDraft, LinkEditor } from "./link-editor.tsx";
import { BlockPicker, RELATION, RelationPicker, useRelations } from "./link-pickers.tsx";
import { messages } from "./messages.ts";
import { SpaceSelect, TagSelect, useFacets } from "./value-pickers.tsx";
import { blockTitle, invalidTagOf, parseTags, titleForSave } from "./view-state.ts";

export type Held = ThingViewProps<typeof AtlasKind, readonly ["machine"], FocusMode>["held"];
export type Block = Static<typeof BlockSummary>;
type Link = { target: Block; rel: string; custom?: boolean };
export type EditorMode = "create" | "edit" | "delete";

export function BlockEditor({
	held,
	mode,
	focus,
	defaultSpace,
	deleteDetail,
	onClose,
	onDone,
	onLinked,
}: {
	held: Held;
	mode: EditorMode;
	focus: Block | undefined;
	defaultSpace: string;
	deleteDetail?: string;
	onClose: () => void;
	onDone: (block: Block) => void;
	/** A link of the edited block was added, changed or removed: that is written at once, apart from the block. */
	onLinked: () => void;
}) {
	const { t } = useMessages(messages);
	const dialog = useRef<HTMLDialogElement>(null);
	const action = useAction(held);
	const creating = mode === "create";
	const deleting = mode === "delete";
	// The version a save is checked against. Link changes can move it: Loom restamps a question it opens or closes.
	const [base, setBase] = useState(focus);
	const original = creating ? undefined : base;
	const [linking, setLinking] = useState<LinkDraft>();
	const [linkVersion, setLinkVersion] = useState(0);
	const [draftTitle, setTitle] = useState(() => original?.title ?? "");
	const title = titleForSave(original, draftTitle);
	const [body, setBody] = useState(original?.body ?? "");
	const [kind, setKind] = useState(original?.kind ?? "thought");
	const [space, setSpace] = useState(focus?.space ?? (defaultSpace.trim() || "general"));
	const { facets, error: facetsError } = useFacets(held);
	const [tagsText, setTags] = useState(original?.tags.join(", ") ?? "");
	const [links, setLinks] = useState<Link[]>(() => (creating && focus ? [{ target: focus, rel: "related_to" }] : []));
	const [status, setStatus] = useState(original?.status);
	const refresh = (next: Block) => {
		if (!base) return;
		// Only follow a version whose edited fields are unchanged; anything else must still be refused on save.
		const same =
			next.title === base.title &&
			next.body === base.body &&
			next.kind === base.kind &&
			next.space === base.space &&
			next.tags.join() === base.tags.join();
		if (!same) return;
		if (status === base.status) setStatus(next.status);
		setBase(next);
	};
	const tags = normalizeFilters({ tags: tagsText.split(/[,;]/) }).tags;
	const invalidTag = invalidTagOf(tagsText);
	const error =
		invalidTag !== undefined
			? t("invalidTag", invalidTag)
			: tags.length > 20
				? t("tooManyTags")
				: links.some((link) => !RELATION.test(link.rel))
					? t("invalidRelation")
					: undefined;
	const label = creating ? t("newBlock") : deleting ? t("deleteBlock") : t("editBlock");
	const disabled = action.pending || (!deleting && (!!error || !space.trim() || (!title.trim() && !body.trim())));
	useEffect(() => {
		const node = dialog.current!;
		node.showModal();
		node.querySelector("input")?.focus();
		return () => node.close();
	}, []);
	const save = async () => {
		const edit = held.can.edit;
		const machine = held.data.machine;
		if (disabled || !edit || !machine) return;
		const content = { machine, title, body, tags, kind: kind as Static<typeof CreateBlock>["kind"] };
		const result = await action.run((ctx) => {
			if (creating)
				return edit.createBlock(
					{ ...content, space, links: links.map(({ target, rel }) => ({ toId: target.id, rel })) },
					ctx,
				);
			if (!original || original.updatedAt === undefined) throw new Error("Missing block version");
			const existing = { machine, blockId: original.id, expectedUpdatedAt: original.updatedAt };
			return deleting
				? edit.archiveBlock({ ...existing, archived: true }, ctx)
				: edit.updateBlock(
						{ ...content, ...existing, space, ...(kind === "question" && status ? { status } : {}) },
						ctx,
					);
		});
		if (result.kind === "done") onDone(result.value);
	};
	return (
		<>
			<dialog
				ref={dialog}
				className={styles.editor}
				aria-label={label}
				onCancel={(event) => {
					event.preventDefault();
					if (!action.pending) onClose();
				}}
			>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						void save();
					}}
					onKeyDown={(event) => {
						if (!deleting && (event.ctrlKey || event.metaKey) && event.key === "Enter") {
							event.preventDefault();
							void save();
						}
					}}
				>
					<h2>
						{label}
						{deleting ? "?" : ""}
					</h2>
					{deleting ? (
						<div>
							<strong>{focus?.title || focus?.body.slice(0, 120)}</strong>
							<p>{t("deleteExplanation")}</p>
							{deleteDetail ? <p>{deleteDetail}</p> : null}
						</div>
					) : (
						<fieldset disabled={action.pending}>
							<label>
								{t("blockTitle")}
								<input
									value={draftTitle}
									onChange={(event) => setTitle(event.target.value)}
									placeholder={t("optionalTitle")}
								/>
							</label>
							<div className={styles.filterGrid}>
								<label>
									{t("kind")}
									<select value={kind} onChange={(event) => setKind(event.target.value)}>
										{BLOCK_KINDS.map((k) => (
											<option key={k}>{k}</option>
										))}
									</select>
								</label>
								{!creating && kind === "question" ? (
									<label>
										{t("questionStatus")}
										<select
											value={status ?? "open"}
											onChange={(event) => setStatus(event.target.value as "open" | "answered")}
										>
											<option value="open">{t("statusOpen")}</option>
											<option value="answered">{t("statusAnswered")}</option>
										</select>
									</label>
								) : null}
								<SpaceSelect value={space} options={facets?.spaces} onChange={setSpace} />
								<TagSelect
									selected={parseTags(tagsText)}
									options={facets?.tags}
									allowNew
									onChange={(next) => setTags(next.join(", "))}
								/>
							</div>
							<label>
								{t("content")}
								<textarea rows={7} value={body} onChange={(event) => setBody(event.target.value)} />
							</label>
							{creating ? <Connections held={held} links={links} onChange={setLinks} /> : null}
							{mode === "edit" && original ? (
								<ExistingLinks
									key={linkVersion}
									held={held}
									block={original}
									onEdit={setLinking}
									onLoaded={refresh}
								/>
							) : null}
						</fieldset>
					)}
					<ErrorLine text={deleting ? action.error : (error ?? action.error ?? facetsError)} />
					<footer>
						<Button type="button" hierarchy="tertiary" disabled={action.pending} onClick={onClose}>
							{t("cancel")}
						</Button>
						<Button type="submit" disabled={disabled} pending={action.pending}>
							{creating ? t("createBlock") : deleting ? t("confirmDeleteButton") : t("saveBlock")}
						</Button>
					</footer>
				</form>
			</dialog>
			{linking ? (
				<LinkEditor
					held={held}
					draft={linking}
					onClose={() => setLinking(undefined)}
					onDone={() => {
						setLinking(undefined);
						setLinkVersion((version) => version + 1);
						onLinked();
					}}
				/>
			) : null}
		</>
	);
}

function ExistingLinks({
	held,
	block,
	onEdit,
	onLoaded,
}: {
	held: Held;
	block: Block;
	onEdit: (draft: LinkDraft) => void;
	/** The block as Loom has it now. */
	onLoaded: (block: Block) => void;
}) {
	const { t } = useMessages(messages);
	const [links, setLinks] = useState<Required<LinkDraft>[]>();
	const { overlap, error } = useAction(held);
	const read = held.can.read?.neighborhood;
	const loaded = useEffectEvent(onLoaded);
	const self = useEffectEvent(() => block);
	const id = block.id;
	useEffect(() => {
		if (!read) return;
		let active = true;
		void overlap((ctx) => read({ blockId: id, depth: 1 }, ctx)).then((result) => {
			if (!active || result.kind !== "done") return;
			const { incoming, outgoing } = result.value;
			loaded(result.value.block);
			setLinks([
				...outgoing.map(({ edge, block: to }) => ({ edge, from: self(), to })),
				...incoming.map(({ edge, block: from }) => ({ edge, from, to: self() })),
			]);
		});
		return () => {
			active = false;
		};
	}, [overlap, read, id]);
	const name = (end: Block) => (end.id === block.id ? t("thisBlock") : blockTitle(end, t("untitled")).slice(0, 80));
	return (
		<section className={styles.connections}>
			<strong>{t("links")}</strong>
			<small>{t("linksSaveAtOnce")}</small>
			{!links && !error ? <small>{t("loadingLinks")}</small> : null}
			{links?.length === 0 ? <small>{t("noLinks")}</small> : null}
			{links?.map((link) => (
				<div key={link.edge.id} className={styles.linkRow}>
					<span>
						{name(link.from)} <em>{link.edge.rel}</em> → {name(link.to)}
					</span>
					<Button type="button" hierarchy="tertiary" onClick={() => onEdit(link)}>
						{t("editLink")}
					</Button>
				</div>
			))}
			<ErrorLine text={error} />
			<Button type="button" hierarchy="tertiary" onClick={() => onEdit({ from: block })}>
				{t("addLink")}
			</Button>
		</section>
	);
}

function Connections({ held, links, onChange }: { held: Held; links: Link[]; onChange: (links: Link[]) => void }) {
	const { t } = useMessages(messages);
	const { relations, error: loadError } = useRelations(held);
	const update = (index: number, rel: string, custom: boolean) =>
		onChange(links.map((link, i) => (i === index ? { ...link, rel, custom } : link)));
	return (
		<section className={styles.connections}>
			<strong>{t("linksFromNew")}</strong>
			{links.length > 0 && !relations ? (
				<small>{loadError ? t("relationsUnavailable") : t("loadingRelations")}</small>
			) : null}
			{links.map(({ target, rel, custom }, index) => (
				<div key={target.id} className={styles.linkRow}>
					<RelationPicker
						relations={relations}
						rel={rel}
						custom={!!custom}
						onChange={(next, isCustom) => update(index, next, isCustom)}
					/>
					<span>→ {target.title || target.body.slice(0, 80)}</span>
					<Button
						type="button"
						hierarchy="tertiary"
						onClick={() => onChange(links.filter((link) => link.target.id !== target.id))}
					>
						{t("removeLink")}
					</Button>
				</div>
			))}
			{links.length < 50 ? (
				<BlockPicker
					held={held}
					exclude={links.map((link) => link.target.id)}
					onPick={(target) => onChange([...links, { target, rel: "related_to" }])}
				/>
			) : null}
		</section>
	);
}
