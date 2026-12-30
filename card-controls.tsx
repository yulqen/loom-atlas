import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { Block, Held } from "./block-editor.tsx";
import { BLOCK_KINDS } from "./contract.ts";
import styles from "./focus-view.module.css";
import { messages } from "./messages.ts";
import { QuestionStatus } from "./question-status.tsx";
import { BlockTimestamps } from "./timestamps.tsx";
import { titleForSave } from "./view-state.ts";

export const CardEditing = createContext<
	| {
			held: Held;
			show: (mode: "edit" | "delete", block: Block) => void;
			saved: (block: Block) => void;
	  }
	| undefined
>(undefined);

export function CardActions({ block }: { block: Block }) {
	const editing = useContext(CardEditing);
	const { t } = useMessages(messages);
	if (!editing) return null;
	return (
		<div className={styles.cardActions}>
			<button type="button" aria-label={t("editBlock")} onClick={() => editing.show("edit", block)}>
				{t("editShort")}
			</button>
			<button type="button" aria-label={t("deleteBlock")} onClick={() => editing.show("delete", block)}>
				{t("deleteShort")}
			</button>
		</div>
	);
}

export function CardContent({ block, center, onOpen }: { block: Block; center: boolean; onOpen?: () => void }) {
	const editing = useContext(CardEditing);
	const { t } = useMessages(messages);
	const [field, setField] = useState<"title" | "body">();
	if (editing && field)
		return (
			<InlineEditor
				block={block}
				field={field}
				held={editing.held}
				onCancel={() => setField(undefined)}
				onSave={(next) => {
					setField(undefined);
					editing.saved(next);
				}}
			/>
		);
	return (
		<>
			<div className={styles.cardHeading}>
				<span className={styles.nodeKind}>
					{block.kind} <QuestionStatus block={block} />
				</span>
				{onOpen ? (
					<button type="button" onClick={onOpen}>
						{t("focus")}
					</button>
				) : null}
				<CardActions block={block} />
			</div>
			{editing ? (
				<>
					<button
						type="button"
						className={styles.nodeTitle}
						title={t("editTitle")}
						onClick={() => setField("title")}
					>
						{block.title.trim() || t("addTitle")}
					</button>
					<button
						type="button"
						className={styles.nodeBody}
						title={t("editContent")}
						onClick={() => setField("body")}
					>
						{block.body || t("addContent")}
					</button>
				</>
			) : (
				<>
					{block.title.trim() ? (
						<span className={styles.nodeTitle} data-card-title>
							{block.title}
						</span>
					) : null}
					<span className={styles.nodeBody}>{block.body}</span>
				</>
			)}
			<BlockTimestamps block={block} full={center} />
		</>
	);
}

function InlineEditor({
	held,
	block,
	field,
	onCancel,
	onSave,
}: {
	held: Held;
	block: Block;
	field: "title" | "body";
	onCancel: () => void;
	onSave: (block: Block) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [original] = useState(block);
	const [draftTitle, setTitle] = useState(() => original.title);
	const title = titleForSave(original, draftTitle);
	const [body, setBody] = useState(original.body);
	const form = useRef<HTMLFormElement>(null);
	useEffect(() => {
		form.current?.querySelector<HTMLElement>(field === "title" ? "input" : "textarea")?.focus();
	}, [field]);
	const kind = BLOCK_KINDS.find((k) => k === original.kind);
	const disabled =
		action.pending || (!title.trim() && !body.trim()) || (title === original.title && body === original.body);
	const save = async () => {
		const machine = held.data.machine;
		const edit = held.can.edit;
		const expectedUpdatedAt = original.updatedAt;
		if (disabled || !edit || !machine || !kind || expectedUpdatedAt === undefined) return;
		const result = await action.run((ctx) =>
			edit.updateBlock(
				{ machine, blockId: original.id, expectedUpdatedAt, title, body, kind, tags: original.tags },
				ctx,
			),
		);
		if (result.kind === "done") onSave(result.value);
	};
	return (
		<form
			ref={form}
			className={styles.inlineEditor}
			onSubmit={(event) => {
				event.preventDefault();
				void save();
			}}
			onKeyDown={(event) => {
				if (event.key === "Escape" && !action.pending) {
					event.preventDefault();
					onCancel();
				}
				if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
					event.preventDefault();
					void save();
				}
			}}
		>
			<input
				aria-label={t("blockTitle")}
				placeholder={t("blockTitle")}
				value={draftTitle}
				disabled={action.pending}
				onChange={(e) => setTitle(e.target.value)}
			/>
			<textarea
				aria-label={t("content")}
				placeholder={t("content")}
				value={body}
				disabled={action.pending}
				onChange={(e) => setBody(e.target.value)}
			/>
			<ErrorLine text={action.error} />
			<div className={styles.cardActions}>
				<button type="button" disabled={action.pending} onClick={onCancel}>
					{t("cancel")}
				</button>
				<button type="submit" disabled={disabled || !kind || original.updatedAt === undefined}>
					{t("saveBlock")}
				</button>
			</div>
		</form>
	);
}
