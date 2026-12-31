// The relationship and block pickers shared by the block and link dialogs.
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { Block, Held } from "./block-editor.tsx";
import { BLOCK_KINDS } from "./contract.ts";
import styles from "./focus-view.module.css";
import { messages } from "./messages.ts";
import { QuestionStatus } from "./question-status.tsx";

const suggestions = [
	"related_to",
	"about",
	"mentions",
	"supports",
	"contradicts",
	"raises_question",
	"answers",
	"in_frame",
];
export const RELATION = /^[a-z][a-z0-9_]{0,39}$/;

/** The relationships in Loom, loaded when a dialog opens. */
export function useRelations(held: Held, version = 0) {
	const [relations, setRelations] = useState<string[]>();
	const { overlap, error } = useAction(held);
	const read = held.can.read?.relations;
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new version reads again
	useEffect(() => {
		if (!read) return;
		let active = true;
		void overlap((ctx) => read({}, ctx)).then((result) => {
			if (active && result.kind === "done") setRelations(result.value);
		});
		return () => {
			active = false;
		};
	}, [overlap, read, version]);
	return { relations, error };
}

export function RelationPicker({
	relations,
	rel,
	custom,
	onChange,
}: {
	relations: string[] | undefined;
	rel: string;
	custom: boolean;
	onChange: (rel: string, custom: boolean) => void;
}) {
	const { t } = useMessages(messages);
	const extras = suggestions.filter((name) => !relations?.includes(name));
	// A link's own relationship stays listed while Loom's are loading.
	if (!custom && rel && !relations?.includes(rel) && !extras.includes(rel)) extras.unshift(rel);
	return (
		<div className={styles.relationPicker}>
			<select
				aria-label={t("relation")}
				value={custom ? "" : rel}
				onChange={(event) => onChange(event.target.value, event.target.value === "")}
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
					onChange={(event) => onChange(event.target.value.toLowerCase(), true)}
				/>
			) : null}
		</div>
	);
}

export function BlockPicker({
	held,
	exclude,
	onPick,
	searchLabel,
}: {
	held: Held;
	exclude: readonly string[];
	onPick: (block: Block) => void;
	searchLabel?: string;
}) {
	const { t } = useMessages(messages);
	const [query, setQuery] = useState("");
	const [kind, setKind] = useState("");
	// Nothing is listed until the person turns to the picker; then recent blocks show before any typing.
	const [open, setOpen] = useState(false);
	const [results, setResults] = useState<Block[]>();
	const { overlap, error } = useAction(held);
	const search = held.can.read?.search;
	useEffect(() => {
		let active = true;
		if (!open || !search) return;
		const timer = setTimeout(async () => {
			const args = { ...(query.trim() ? { query: query.trim() } : {}), ...(kind ? { kind } : {}), limit: 50 };
			const result = await overlap((ctx) => search(args, ctx));
			if (active && result.kind === "done") setResults(result.value);
		}, 220);
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [open, query, kind, search, overlap]);
	const choices = results?.filter((block) => !exclude.includes(block.id));
	const close = () => {
		setOpen(false);
		setQuery("");
		setResults(undefined);
	};
	return (
		<>
			<div className={styles.pickerRow}>
				<input
					type="search"
					maxLength={200}
					aria-label={searchLabel ?? t("connectSearch")}
					placeholder={searchLabel ?? t("connectSearch")}
					value={query}
					onFocus={() => setOpen(true)}
					onKeyDown={(event) => {
						if (event.key === "Enter") event.preventDefault();
					}}
					onChange={(event) => {
						setOpen(true);
						setResults(undefined);
						setQuery(event.target.value);
					}}
				/>
				<select
					aria-label={t("kind")}
					value={kind}
					onChange={(event) => {
						setOpen(true);
						setResults(undefined);
						setKind(event.target.value);
					}}
				>
					<option value="">{t("anyKind")}</option>
					{BLOCK_KINDS.map((name) => (
						<option key={name}>{name}</option>
					))}
				</select>
			</div>
			{open ? (
				<div className={styles.choices}>
					{choices?.map((block) => (
						<button
							key={block.id}
							type="button"
							className={styles.resultButton}
							onClick={() => {
								onPick(block);
								close();
							}}
						>
							<span className={styles.resultTitle}>{block.title || block.body.slice(0, 100)}</span>
							<small>
								{block.kind} <QuestionStatus block={block} /> · {block.space}
							</small>
						</button>
					))}
					{choices?.length === 0 ? t("noResults") : null}
					{choices === undefined && !error ? t("searching") : null}
					<ErrorLine text={error} />
				</div>
			) : null}
		</>
	);
}
