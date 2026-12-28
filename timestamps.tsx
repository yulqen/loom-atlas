// Loom's timestamps on a block card. Compact cards show Updated; the focused card shows all three. Missing fields are
// omitted for compatibility with older Loom responses.
import type { Static } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { BlockSummary } from "./contract.ts";
import styles from "./focus-view.module.css";
import { messages } from "./messages.ts";
import { formatTimestamp } from "./timestamp.ts";

export function BlockTimestamps({
	block,
	full = false,
}: {
	readonly block: Static<typeof BlockSummary>;
	readonly full?: boolean;
}) {
	const { t } = useMessages(messages);
	if (block.createdAt === undefined && block.updatedAt === undefined && block.lastTouchedAt === undefined) return null;
	return (
		<div className={styles.timestamps} data-atlas-timestamps>
			{full ? <Timestamp field="created" label={t("created")} value={block.createdAt} /> : null}
			<Timestamp field="updated" label={t("updated")} value={block.updatedAt} />
			{full ? <Timestamp field="lastTouched" label={t("lastTouched")} value={block.lastTouchedAt} /> : null}
		</div>
	);
}

function Timestamp({
	field,
	label,
	value,
}: {
	readonly field: "created" | "updated" | "lastTouched";
	readonly label: string;
	readonly value: number | undefined;
}) {
	if (value === undefined) return null;
	const date = new Date(value);
	return (
		<div className={styles.timestamp}>
			<span>{label} </span>
			<time data-timestamp={field} dateTime={date.toISOString()}>
				{formatTimestamp(value)}
			</time>
		</div>
	);
}
