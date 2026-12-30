// Pickers over the spaces and tags Loom holds, for the filters and the block dialog.
import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { Held } from "./block-editor.tsx";
import { normalizeTag } from "./filters.ts";
import styles from "./focus-view.module.css";
import { messages } from "./messages.ts";
import { parseTags } from "./view-state.ts";

/** Loom's spaces and tags; a new `version` reads them again. */
export function useFacets(held: Held, version = 0) {
	const [facets, setFacets] = useState<{ spaces: string[]; tags: string[] }>();
	const { overlap, error } = useAction(held);
	const read = held.can.read?.facets;
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new version reads again
	useEffect(() => {
		if (!read) return;
		let active = true;
		void overlap((ctx) => read({}, ctx)).then((result) => {
			if (active && result.kind === "done") setFacets(result.value);
		});
		return () => {
			active = false;
		};
	}, [overlap, read, version]);
	return { facets, error };
}

export function SpaceSelect({
	value,
	options = [],
	onChange,
}: {
	readonly value: string;
	readonly options: readonly string[] | undefined;
	readonly onChange: (space: string) => void;
}) {
	const { t } = useMessages(messages);
	const [custom, setCustom] = useState(false);
	return (
		<div className={styles.filterField}>
			<span>{t("space")}</span>
			<select
				aria-label={t("space")}
				value={custom ? "" : value}
				onChange={(event) => {
					setCustom(event.target.value === "");
					onChange(event.target.value);
				}}
			>
				{value && !custom && !options.includes(value) ? <option>{value}</option> : null}
				{options.map((space) => (
					<option key={space}>{space}</option>
				))}
				<option value="">{t("newSpace")}</option>
			</select>
			{custom ? (
				<input
					aria-label={t("newSpaceName")}
					placeholder={t("newSpaceName")}
					maxLength={200}
					value={value}
					onChange={(event) => onChange(event.target.value)}
				/>
			) : null}
		</div>
	);
}

/** Loom has hundreds of tags: a disclosure with its own search, and a checkbox for each. */
export function TagSelect({
	selected,
	options = [],
	help,
	allowNew = false,
	onChange,
}: {
	readonly selected: readonly string[];
	readonly options: readonly string[] | undefined;
	readonly help?: string;
	/** Offers to add what was typed when Loom has no such tag yet. */
	readonly allowNew?: boolean;
	readonly onChange: (tags: string[]) => void;
}) {
	const { t } = useMessages(messages);
	const [find, setFind] = useState("");
	const needle = find.trim().toLowerCase();
	const typed = parseTags(find)
		.map(normalizeTag)
		.filter((tag) => tag !== "" && !selected.includes(tag));
	const fresh = allowNew && typed.length > 0 && !typed.every((tag) => options.includes(tag));
	const add = () => {
		if (!allowNew || typed.length === 0) return;
		onChange([...new Set([...selected, ...typed])]);
		setFind("");
	};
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
					if (event.key !== "Escape" || !event.currentTarget.open) return;
					event.preventDefault();
					event.currentTarget.open = false;
					event.currentTarget.querySelector("summary")?.focus();
				}}
			>
				<summary>{selected.length ? selected.join(", ") : t(allowNew ? "noTags" : "anyTags")}</summary>
				<div className={styles.tagMenu}>
					<input
						type="search"
						aria-label={t("findTag")}
						placeholder={t("findTag")}
						value={find}
						onChange={(event) => setFind(event.currentTarget.value)}
						onKeyDown={(event) => {
							if (event.key !== "Enter" || event.ctrlKey || event.metaKey) return;
							event.preventDefault();
							add();
						}}
					/>
					{fresh ? (
						<button type="button" className={styles.addTag} onClick={add}>
							{t("addTag", typed.join(", "))}
						</button>
					) : null}
					{help ? <small>{help}</small> : null}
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
