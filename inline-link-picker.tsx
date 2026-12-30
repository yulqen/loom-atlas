import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type FocusEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import type { Block } from "./block-editor.tsx";
import { BLOCK_KINDS } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./outline-view.module.css";
import { blockTitle } from "./view-state.ts";

export type InlinePickerResult = Block;

export function rankInlineTargets(blocks: readonly Block[], query: string): Block[] {
	const needle = query.trim().toLocaleLowerCase();
	return blocks
		.map((block, index) => {
			const title = block.title.trim().toLocaleLowerCase();
			const score = !needle || title === needle ? 0 : title.startsWith(needle) ? 1 : title.includes(needle) ? 2 : 3;
			return { block, index, score };
		})
		.sort((a, b) => a.score - b.score || a.index - b.index)
		.map(({ block }) => block);
}

export function InlineLinkPicker({
	id,
	query,
	results,
	selected,
	loading,
	error,
	emptyText,
	canCreate,
	createKind,
	creating,
	createError,
	onPick,
	onCreateKindChange,
	onCreateTarget,
	onClose,
	onBlurContainer,
}: {
	id: string;
	query: string;
	results: readonly InlinePickerResult[];
	selected: number;
	loading: boolean;
	error?: string;
	emptyText: string;
	canCreate: boolean;
	createKind: string;
	creating: boolean;
	createError?: string;
	onPick: (block: Block) => void;
	onCreateKindChange: (kind: string) => void;
	onCreateTarget: () => void;
	onClose: () => void;
	onBlurContainer: (event: FocusEvent<HTMLElement>) => void;
}) {
	const { t } = useMessages(messages);
	const listboxRef = useRef<HTMLDivElement>(null);
	const [showCreate, setShowCreate] = useState(false);
	const trimmed = query.trim();
	const exactMatch =
		trimmed !== "" && results.some((block) => block.title.trim().toLocaleLowerCase() === trimmed.toLocaleLowerCase());
	const canOfferCreate = canCreate && !loading && !error && trimmed !== "";
	const createVisible = canOfferCreate && (results.length === 0 || showCreate);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset create toggle whenever the search query changes.
	useEffect(() => {
		setShowCreate(false);
	}, [trimmed]);

	const selectedOptionId = results.length > 0 ? `${id}-opt-${selected}` : undefined;
	useEffect(() => {
		if (!selectedOptionId) return;
		const option = listboxRef.current?.querySelector<HTMLElement>(`[id="${selectedOptionId}"]`);
		option?.scrollIntoView?.({ block: "nearest" });
	}, [selectedOptionId]);

	const handleControlKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			onClose();
		}
	};

	return (
		<div className={styles.inlinePicker} data-inline-picker data-writing-control>
			<div className={styles.inlinePickerHeader}>
				<span>{t("linkExistingBlock")}</span>
				<button
					type="button"
					tabIndex={-1}
					aria-label={t("closeLinkPicker")}
					onMouseDown={(event) => event.preventDefault()}
					onClick={onClose}
				>
					×
				</button>
			</div>
			{error ? <p className={styles.meta}>{error}</p> : null}
			{!error && results.length === 0 ? <p className={styles.meta}>{loading ? t("searching") : emptyText}</p> : null}
			<div ref={listboxRef} id={id} role="listbox" aria-label={t("inlineLinkTargets")}>
				{results.map((block, index) => (
					<button
						type="button"
						id={`${id}-opt-${index}`}
						role="option"
						aria-selected={selected === index}
						key={block.id}
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => onPick(block)}
					>
						<strong>{blockTitle(block, t("untitled"))}</strong>
						<small>
							{block.kind} · {block.space}
						</small>
					</button>
				))}
			</div>
			{canOfferCreate && results.length > 0 && !exactMatch && !showCreate ? (
				<button
					type="button"
					className={styles.inlinePickerCreateToggle}
					onBlur={onBlurContainer}
					onKeyDown={handleControlKeyDown}
					onClick={() => setShowCreate(true)}
				>
					{t("createTargetOption", trimmed)}
				</button>
			) : null}
			{createVisible ? (
				<div className={styles.inlinePickerCreate} data-inline-picker-create>
					<label>
						<span>{t("newTargetKind")}</span>
						<select
							aria-label={t("newTargetKind")}
							value={createKind}
							disabled={creating}
							onBlur={onBlurContainer}
							onChange={(event) => onCreateKindChange(event.target.value)}
							onKeyDown={(event) => {
								handleControlKeyDown(event);
								if (event.key === "Enter") {
									event.preventDefault();
									onCreateTarget();
								}
							}}
						>
							{BLOCK_KINDS.map((kind) => (
								<option key={kind}>{kind}</option>
							))}
						</select>
					</label>
					<div className={styles.inlinePickerActions}>
						<button
							type="button"
							className={styles.inlinePickerPrimary}
							disabled={creating}
							onBlur={onBlurContainer}
							onKeyDown={handleControlKeyDown}
							onClick={onCreateTarget}
						>
							{creating ? t("creatingTarget") : t("createTarget")}
						</button>
						<button
							type="button"
							className={styles.inlinePickerSecondary}
							disabled={creating}
							onBlur={onBlurContainer}
							onKeyDown={handleControlKeyDown}
							onClick={onClose}
						>
							{t("cancel")}
						</button>
					</div>
					{createError ? (
						<p className={styles.inlinePickerError} role="alert">
							{createError}
						</p>
					) : null}
				</div>
			) : null}
		</div>
	);
}
