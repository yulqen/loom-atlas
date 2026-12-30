// Search/filter and saved-view controls for the Focus explorer. Native selects keep depth and view choice keyboard
// accessible; all Loom reads and saved-view writes remain actions on the held Atlas in FocusScreen.
import { Button, Input, Text } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { Held } from "./block-editor.tsx";
import { BLOCK_KINDS, type SavedView, type SavedViewId, type SavedViewsState } from "./contract.ts";
import styles from "./focus-view.module.css";
import { useRelations } from "./link-pickers.tsx";
import { messages } from "./messages.ts";
import { clearFilters, type ExplorerDraft, parseTags } from "./view-state.ts";

export function FilterControls({
	held,
	draft,
	pending,
	onChange,
	onSearch,
}: {
	readonly held: Held;
	readonly draft: ExplorerDraft;
	readonly pending: boolean;
	readonly onChange: (draft: ExplorerDraft) => void;
	readonly onSearch: () => void;
}) {
	const { t } = useMessages(messages);
	// What Loom holds, read again whenever the person comes back to the filters.
	const [visit, setVisit] = useState(0);
	const [facets, setFacets] = useState<{ spaces: string[]; tags: string[] }>();
	const { relations } = useRelations(held, visit);
	const { overlap, error } = useAction(held);
	const readFacets = held.can.read?.facets;
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new visit reads again
	useEffect(() => {
		if (!readFacets) return;
		let active = true;
		void overlap((ctx) => readFacets({}, ctx)).then((result) => {
			if (active && result.kind === "done") setFacets(result.value);
		});
		return () => {
			active = false;
		};
	}, [overlap, readFacets, visit]);
	return (
		<form
			className={styles.filters}
			aria-label={t("filters")}
			data-atlas-filters
			onFocus={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget)) setVisit((value) => value + 1);
			}}
			onSubmit={(event) => {
				event.preventDefault();
				onSearch();
			}}
		>
			<div className={styles.searchRow}>
				<Input
					className={styles.searchField}
					aria-label={t("search")}
					placeholder={t("searchPlaceholder")}
					value={draft.query}
					onChange={(event) => onChange({ ...draft, query: event.currentTarget.value })}
					enterKeyHint="search"
				/>
				<Button type="submit" pending={pending}>
					{t("searchButton")}
				</Button>
				<Button type="button" hierarchy="tertiary" disabled={pending} onClick={() => onChange(clearFilters(draft))}>
					{t("clearFilters")}
				</Button>
			</div>
			<div className={styles.filterGrid}>
				<FilterSelect
					label={t("space")}
					any={t("anySpace")}
					value={draft.space}
					options={facets?.spaces}
					onChange={(space) => onChange({ ...draft, space })}
				/>
				<FilterSelect
					label={t("kind")}
					any={t("anyKind")}
					value={draft.kind}
					options={BLOCK_KINDS}
					onChange={(kind) => onChange({ ...draft, kind })}
				/>
				{draft.kind.trim() === "question" ? (
					<label className={styles.filterField}>
						<span>{t("questionStatus")}</span>
						<select
							aria-label={t("questionStatus")}
							value={draft.status}
							onChange={(event) =>
								onChange({ ...draft, status: event.currentTarget.value as ExplorerDraft["status"] })
							}
						>
							<option value="">{t("anyStatus")}</option>
							<option value="open">{t("statusOpen")}</option>
							<option value="answered">{t("statusAnswered")}</option>
						</select>
					</label>
				) : null}
				<TagSelect
					selected={parseTags(draft.tagsText)}
					options={facets?.tags}
					onChange={(tags) => onChange({ ...draft, tagsText: tags.join(", ") })}
				/>
				<FilterSelect
					label={t("relation")}
					any={t("anyRelation")}
					value={draft.relation}
					options={relations}
					onChange={(relation) => onChange({ ...draft, relation })}
				/>
				<label className={styles.filterField}>
					<span>{t("depth")}</span>
					<select
						aria-label={t("depth")}
						value={draft.depth}
						disabled={pending}
						onChange={(event) => onChange({ ...draft, depth: event.currentTarget.value === "2" ? 2 : 1 })}
					>
						<option value={1}>{t("depthOne")}</option>
						<option value={2}>{t("depthTwo")}</option>
					</select>
				</label>
			</div>
			<p className={styles.filterHelp}>{t("filterHelp")}</p>
			<ErrorLine text={error} />
		</form>
	);
}

function FilterSelect({
	label,
	any,
	value,
	options = [],
	onChange,
}: {
	readonly label: string;
	readonly any: string;
	readonly value: string;
	readonly options: readonly string[] | undefined;
	readonly onChange: (value: string) => void;
}) {
	return (
		<label className={styles.filterField}>
			<span>{label}</span>
			<select aria-label={label} value={value} onChange={(event) => onChange(event.currentTarget.value)}>
				<option value="">{any}</option>
				{/* A saved view's choice stays listed while Loom's are loading, or once Loom no longer has it. */}
				{value && !options.includes(value) ? <option>{value}</option> : null}
				{options.map((option) => (
					<option key={option}>{option}</option>
				))}
			</select>
		</label>
	);
}

/** Loom has hundreds of tags: a disclosure with its own search, and a checkbox for each. */
function TagSelect({
	selected,
	options = [],
	onChange,
}: {
	readonly selected: readonly string[];
	readonly options: readonly string[] | undefined;
	readonly onChange: (tags: string[]) => void;
}) {
	const { t } = useMessages(messages);
	const [find, setFind] = useState("");
	const needle = find.trim().toLowerCase();
	// Selected tags lead, so they can be seen and unticked.
	const shown = [...selected, ...options.filter((tag) => !selected.includes(tag) && tag.includes(needle))];
	return (
		<div className={styles.filterField}>
			<span>{t("tags")}</span>
			<details
				className={styles.tagSelect}
				onBlur={(event) => {
					if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
				}}
				onKeyDown={(event) => {
					if (event.key !== "Escape") return;
					event.currentTarget.open = false;
					event.currentTarget.querySelector("summary")?.focus();
				}}
			>
				<summary>{selected.length ? selected.join(", ") : t("anyTags")}</summary>
				<div className={styles.tagMenu}>
					<input
						type="search"
						aria-label={t("findTag")}
						placeholder={t("findTag")}
						value={find}
						onChange={(event) => setFind(event.currentTarget.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter") event.preventDefault();
						}}
					/>
					<small>{t("allTagsMatch")}</small>
					<ul>
						{shown.map((tag) => (
							<li key={tag}>
								<label className={styles.tagOption}>
									<input
										type="checkbox"
										checked={selected.includes(tag)}
										disabled={!selected.includes(tag) && selected.length >= 20}
										onChange={(event) =>
											onChange(
												event.currentTarget.checked
													? [...selected, tag]
													: selected.filter((other) => other !== tag),
											)
										}
									/>
									{tag}
								</label>
							</li>
						))}
					</ul>
				</div>
			</details>
		</div>
	);
}

export function SavedViewsPanel({
	state,
	canEdit,
	pending,
	selectedId,
	name,
	notice,
	onSelect,
	onName,
	onNew,
	onSave,
	onDelete,
}: {
	readonly state: Static<typeof SavedViewsState>;
	readonly canEdit: boolean;
	readonly pending: boolean;
	readonly selectedId: SavedViewId | "";
	readonly name: string;
	readonly notice: string | undefined;
	readonly onSelect: (view: Static<typeof SavedView>) => void;
	readonly onName: (name: string) => void;
	readonly onNew: () => void;
	readonly onSave: () => void;
	readonly onDelete: () => void;
}) {
	const { t } = useMessages(messages);
	const [confirmDeleteId, setConfirmDeleteId] = useState<SavedViewId>();
	const confirming = selectedId !== "" && confirmDeleteId === selectedId;
	return (
		<section className={styles.savedViews} aria-label={t("savedViews")} data-atlas-saved-views>
			<div className={styles.savedViewsHeading}>
				<h2>{t("savedViews")}</h2>
				<span className={styles.meta}>{t("sharedViews")}</span>
			</div>
			<div className={styles.savedViewRow}>
				<label className={styles.viewPicker}>
					<span>{t("chooseView")}</span>
					<select
						aria-label={t("chooseView")}
						value={selectedId}
						disabled={pending || state.views.length === 0}
						onChange={(event) => {
							setConfirmDeleteId(undefined);
							const view = state.views.find((candidate) => candidate.id === event.currentTarget.value);
							if (view !== undefined) onSelect(view);
							else onNew();
						}}
					>
						<option value="">{state.views.length === 0 ? t("noSavedViews") : t("chooseViewPlaceholder")}</option>
						{state.views.map((view) => (
							<option key={view.id} value={view.id}>
								{view.name}
							</option>
						))}
					</select>
				</label>
				<Button
					hierarchy="tertiary"
					disabled={pending || selectedId === ""}
					onClick={() => {
						setConfirmDeleteId(undefined);
						const view = state.views.find((candidate) => candidate.id === selectedId);
						if (view !== undefined) onSelect(view);
					}}
				>
					{t("applyView")}
				</Button>
				{canEdit ? (
					<>
						<Input
							aria-label={t("viewName")}
							placeholder={t("viewNamePlaceholder")}
							value={name}
							disabled={pending}
							onChange={(event) => onName(event.currentTarget.value)}
						/>
						<Button disabled={pending || name.trim() === ""} pending={pending} onClick={onSave}>
							{t("saveView")}
						</Button>
						<Button hierarchy="tertiary" disabled={pending} onClick={onNew}>
							{t("newView")}
						</Button>
					</>
				) : null}
			</div>
			{canEdit && selectedId !== "" ? (
				confirming ? (
					<div className={styles.savedViewRow} data-atlas-confirm-delete>
						<Text>{t("confirmDelete")}</Text>
						<Button disabled={pending} onClick={onDelete}>
							{t("confirmDeleteButton")}
						</Button>
						<Button hierarchy="tertiary" disabled={pending} onClick={() => setConfirmDeleteId(undefined)}>
							{t("cancel")}
						</Button>
					</div>
				) : (
					<div>
						<Button hierarchy="tertiary" disabled={pending} onClick={() => setConfirmDeleteId(selectedId)}>
							{t("deleteView")}
						</Button>
					</div>
				)
			) : null}
			{notice !== undefined ? (
				<output className={styles.notice} data-atlas-view-notice>
					{notice}
				</output>
			) : null}
		</section>
	);
}
