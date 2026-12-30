// The open or answered pill on question blocks; nothing for other blocks.
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import styles from "./focus-view.module.css";
import { messages } from "./messages.ts";

export function QuestionStatus({ block }: { block: { readonly status?: "open" | "answered" | undefined } }) {
	const { t } = useMessages(messages);
	if (block.status === undefined) return null;
	return (
		<span className={styles.status} data-status={block.status}>
			{block.status === "open" ? t("statusOpen") : t("statusAnswered")}
		</span>
	);
}
