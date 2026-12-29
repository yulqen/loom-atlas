import { Button } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { ErrorLine, type ThingViewProps, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { type AtlasKind, BLOCK_KINDS, type BlockSummary, type CreateBlock } from "./contract.ts";
import { normalizeFilters } from "./filters.ts";
import type { FocusMode } from "./focus-route.ts";
import styles from "./focus-view.module.css";
import type { FOCUS_READ } from "./focus-view.tsx";
import { messages } from "./messages.ts";
import { blockTitle, invalidTagOf, titleForSave } from "./view-state.ts";

export type Held = ThingViewProps<typeof AtlasKind, typeof FOCUS_READ, FocusMode>["held"];
export type Block = Static<typeof BlockSummary>;
type Link = { target: Block; rel: string; custom?: boolean };
const suggestions = ["related_to", "about", "mentions", "supports", "contradicts", "raises_question", "in_frame"];
export type EditorMode = "create" | "edit" | "delete";

export function BlockEditor({
	held,
	mode,
	focus,
	defaultSpace,
	onClose,
	onDone,
}: {
	held: Held;
	mode: EditorMode;
	focus: Block | undefined;
	defaultSpace: string;
	onClose: () => void;
	onDone: (block: Block) => void;
}) {
	const { t } = useMessages(messages);
	const dialog = useRef<HTMLDialogElement>(null);
	const action = useAction(held);
	const creating = mode === "create";
	const deleting = mode === "delete";
	const original = creating ? undefined : focus;
	const [draftTitle, setTitle] = useState(() => (original ? blockTitle(original) : ""));
	const title = titleForSave(original, draftTitle);
	const [body, setBody] = useState(original?.body ?? "");
	const [kind, setKind] = useState(original?.kind ?? "thought");
	const [space, setSpace] = useState(focus?.space ?? (defaultSpace.trim() || "general"));
	const [tagsText, setTags] = useState(original?.tags.join(", ") ?? "");
	const [links, setLinks] = useState<Link[]>(() => (creating && focus ? [{ target: focus, rel: "related_to" }] : []));
	const tags = normalizeFilters({ tags: tagsText.split(/[,;]/) }).tags;
	const invalidTag = invalidTagOf(tagsText);
	const error =
		invalidTag !== undefined
			? t("invalidTag", invalidTag)
			: tags.length > 20
				? t("tooManyTags")
				: links.some((link) => !/^[a-z][a-z0-9_]{0,39}$/.test(link.rel))
					? t("invalidRelation")
					: undefined;
	const label = creating ? t("newBlock") : deleting ? t("deleteBlock") : t("editBlock");
	const disabled = action.pending || (!deleting && (!!error || (!title.trim() && !body.trim())));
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
				: edit.updateBlock({ ...content, ...existing }, ctx);
		});
		if (result.kind === "done") onDone(result.value);
	};
	return (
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
							{creating ? (
								<label>
									{t("space")}
									<input maxLength={200} value={space} onChange={(event) => setSpace(event.target.value)} />
								</label>
							) : null}
							<label>
								{t("tags")}
								<input
									value={tagsText}
									onChange={(event) => setTags(event.target.value)}
									placeholder={t("tagExample")}
								/>
							</label>
						</div>
						<label>
							{t("content")}
							<textarea rows={7} value={body} onChange={(event) => setBody(event.target.value)} />
						</label>
						{creating ? <Connections held={held} links={links} onChange={setLinks} /> : null}
					</fieldset>
				)}
				<ErrorLine text={deleting ? action.error : (error ?? action.error)} />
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
	);
}

function Connections({ held, links, onChange }: { held: Held; links: Link[]; onChange: (links: Link[]) => void }) {
	const { t } = useMessages(messages);
	const [relations, setRelations] = useState<string[]>();
	const { overlap: loadRelations, error: loadError } = useAction(held);
	const readRelations = held.can.read?.relations;
	useEffect(() => {
		if (!readRelations) return;
		let active = true;
		void loadRelations((ctx) => readRelations({}, ctx)).then((result) => {
			if (active && result.kind === "done") setRelations(result.value);
		});
		return () => {
			active = false;
		};
	}, [loadRelations, readRelations]);
	const extras = suggestions.filter((rel) => !relations?.includes(rel));
	const update = (index: number, rel: string, custom: boolean) =>
		onChange(links.map((link, i) => (i === index ? { ...link, rel, custom } : link)));
	const [query, setQuery] = useState("");
	const [results, setResults] = useState<Block[]>();
	const { overlap, error } = useAction(held);
	const search = held.can.read?.search;
	useEffect(() => {
		let active = true;
		if (!query.trim() || !search) return;
		const timer = setTimeout(async () => {
			const result = await overlap((ctx) => search({ query: query.trim(), limit: 12 }, ctx));
			if (active && result.kind === "done") setResults(result.value);
		}, 220);
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [query, search, overlap]);
	const choices = results?.filter((block) => !links.some((link) => link.target.id === block.id));
	return (
		<section className={styles.connections}>
			<strong>{t("linksFromNew")}</strong>
			{links.length > 0 && !relations ? (
				<small>{loadError ? t("relationsUnavailable") : t("loadingRelations")}</small>
			) : null}
			{links.map(({ target, rel, custom }, index) => (
				<div key={target.id} className={styles.linkRow}>
					<div className={styles.relationPicker}>
						<select
							aria-label={t("relation")}
							value={custom ? "" : rel}
							onChange={(event) => update(index, event.target.value, event.target.value === "")}
						>
							{relations?.length ? (
								<optgroup label={t("loomRelations")}>
									{relations.map((name) => (
										<option key={name} value={name}>
											{name}
										</option>
									))}
								</optgroup>
							) : null}
							{extras.length ? (
								<optgroup label={t("suggestedRelations")}>
									{extras.map((name) => (
										<option key={name} value={name}>
											{name}
										</option>
									))}
								</optgroup>
							) : null}
							<option value="">{t("newRelation")}</option>
						</select>
						{custom ? (
							<input
								aria-label={t("customRelation")}
								placeholder={t("customRelation")}
								maxLength={40}
								value={rel}
								onChange={(event) => update(index, event.target.value.toLowerCase(), true)}
							/>
						) : null}
					</div>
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
				<input
					type="search"
					maxLength={200}
					aria-label={t("connectSearch")}
					placeholder={t("connectSearch")}
					value={query}
					onKeyDown={(event) => {
						if (event.key === "Enter") event.preventDefault();
					}}
					onChange={(event) => {
						setResults(undefined);
						setQuery(event.target.value);
					}}
				/>
			) : null}
			{query.trim() ? (
				<div className={styles.choices}>
					{choices?.map((block) => (
						<button
							key={block.id}
							type="button"
							className={styles.resultButton}
							onClick={() => {
								onChange([...links, { target: block, rel: "related_to" }]);
								setQuery("");
								setResults(undefined);
							}}
						>
							<span className={styles.resultTitle}>{block.title || block.body.slice(0, 100)}</span>
							<small>
								{block.kind} · {block.space}
							</small>
						</button>
					))}
					{choices?.length === 0 ? t("noResults") : null}
					{choices === undefined && !error ? t("searching") : null}
					<ErrorLine text={error} />
				</div>
			) : null}
		</section>
	);
}
