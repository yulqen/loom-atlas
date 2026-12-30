import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Block } from "./block-editor.tsx";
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
	results,
	selected,
	loading,
	error,
	emptyText,
	onPick,
	onClose,
}: {
	results: readonly InlinePickerResult[];
	selected: number;
	loading: boolean;
	error?: string;
	emptyText: string;
	onPick: (block: Block) => void;
	onClose: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.inlinePicker} data-inline-picker data-writing-control>
			<div className={styles.inlinePickerHeader}>
				<span>{t("linkExistingBlock")}</span>
				<button
					type="button"
					aria-label={t("closeLinkPicker")}
					onMouseDown={(event) => event.preventDefault()}
					onClick={onClose}
				>
					×
				</button>
			</div>
			{error ? <p className={styles.meta}>{error}</p> : null}
			{!error && results.length === 0 ? <p className={styles.meta}>{loading ? t("searching") : emptyText}</p> : null}
			<div role="listbox" aria-label={t("inlineLinkTargets")}>
				{results.map((block, index) => (
					<button
						type="button"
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
		</div>
	);
}
