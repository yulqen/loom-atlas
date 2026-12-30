// The dialog that adds a link from the focused block, or changes, reverses and removes an existing one.
import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import type { Block, Held } from "./block-editor.tsx";
import styles from "./focus-view.module.css";
import { BlockPicker, RELATION, RelationPicker, useRelations } from "./link-pickers.tsx";
import { messages } from "./messages.ts";
import { blockTitle } from "./view-state.ts";

/** `edge` is absent for a new link; `from` is then the focused block and `to` is still to be picked. */
export type LinkDraft = {
	edge?: { id: string; fromId: string; toId: string; rel: string };
	from: Block;
	to?: Block;
};

export function LinkEditor({
	held,
	draft,
	onClose,
	onDone,
}: {
	held: Held;
	draft: LinkDraft;
	onClose: () => void;
	onDone: () => void;
}) {
	const { t } = useMessages(messages);
	const dialog = useRef<HTMLDialogElement>(null);
	const action = useAction(held);
	const { relations, error: loadError } = useRelations(held);
	const { edge } = draft;
	const [rel, setRel] = useState(edge?.rel ?? "related_to");
	const [custom, setCustom] = useState(false);
	const [other, setOther] = useState(draft.to);
	const [reversed, setReversed] = useState(false);
	const from = reversed ? other : draft.from;
	const to = reversed ? draft.from : other;
	// An existing relationship Atlas could not have typed may be kept, for example when only reversing the link.
	const valid = rel === edge?.rel || RELATION.test(rel);
	const unchanged = !!edge && !reversed && rel === edge.rel;
	const disabled = action.pending || !other || !valid || unchanged;
	useEffect(() => {
		const node = dialog.current!;
		node.showModal();
		return () => node.close();
	}, []);
	const write = async (remove: boolean) => {
		const can = held.can.edit;
		const machine = held.data.machine;
		if (action.pending || (!remove && disabled) || !can || !machine) return;
		const link = !remove && from && to ? { fromId: from.id, toId: to.id, rel } : undefined;
		const old = edge && { id: edge.id, fromId: edge.fromId, toId: edge.toId, rel: edge.rel };
		const result = await action.run((ctx) =>
			can.editLink({ machine, ...(old ? { edge: old } : {}), ...(link ? { link } : {}) }, ctx),
		);
		if (result.kind === "done") onDone();
	};
	const label = edge ? t("editLink") : t("addLink");
	const name = (block: Block | undefined) => (block ? blockTitle(block, t("untitled")).slice(0, 120) : "…");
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
					void write(false);
				}}
			>
				<h2>{label}</h2>
				<fieldset disabled={action.pending}>
					<strong>{name(from)}</strong>
					<RelationPicker
						relations={relations}
						rel={rel}
						custom={custom}
						onChange={(next, isCustom) => {
							setRel(next);
							setCustom(isCustom);
						}}
					/>
					<strong>→ {name(to)}</strong>
					{!relations ? <small>{loadError ? t("relationsUnavailable") : t("loadingRelations")}</small> : null}
					<div className={styles.linkRow}>
						<Button type="button" hierarchy="tertiary" onClick={() => setReversed((value) => !value)}>
							{t("reverseLink")}
						</Button>
						{edge ? (
							<Button type="button" hierarchy="tertiary" onClick={() => void write(true)}>
								{t("removeExistingLink")}
							</Button>
						) : other ? (
							<Button type="button" hierarchy="tertiary" onClick={() => setOther(undefined)}>
								{t("chooseOtherBlock")}
							</Button>
						) : null}
					</div>
					{!edge && !other ? <BlockPicker held={held} exclude={[draft.from.id]} onPick={setOther} /> : null}
				</fieldset>
				<ErrorLine text={custom && rel && !valid ? t("invalidRelation") : action.error} />
				<footer>
					<Button type="button" hierarchy="tertiary" disabled={action.pending} onClick={onClose}>
						{t("cancel")}
					</Button>
					<Button type="submit" disabled={disabled} pending={action.pending}>
						{edge ? t("saveBlock") : t("addLink")}
					</Button>
				</footer>
			</form>
		</dialog>
	);
}
