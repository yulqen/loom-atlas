import { useMemo } from "react";
import { parseDisplayLinks } from "./inline-links.ts";
import styles from "./outline-view.module.css";

export function InlineText({
	text,
	onOpen,
	onEdit,
	titleFor,
}: {
	text: string;
	onOpen: (blockId: string) => void;
	onEdit?: ((offset: number) => void) | undefined;
	titleFor: (blockId: string, cachedLabel: string) => string;
}) {
	const segments = useMemo(() => parseDisplayLinks(text), [text]);
	return (
		<>
			{segments.map((segment) =>
				segment.type === "web" ? (
					<a
						key={segment.start}
						className={`${styles.inlineLink} ${styles.webLink}`}
						data-writing-control
						href={segment.href}
						target="_blank"
						rel="noopener noreferrer"
					>
						{segment.text}
					</a>
				) : segment.type === "text" && onEdit ? (
					<button
						type="button"
						data-writing-control
						className={styles.editText}
						key={segment.start}
						onClick={(event) => {
							const caret = document.caretPositionFromPoint?.(event.clientX, event.clientY);
							const offset =
								caret && event.currentTarget.contains(caret.offsetNode) ? caret.offset : segment.text.length;
							onEdit(segment.start + offset);
						}}
					>
						{segment.text}
					</button>
				) : segment.type === "text" ? (
					<span key={segment.start}>{segment.text}</span>
				) : (
					<button
						key={segment.start}
						type="button"
						className={styles.inlineLink}
						data-inline-block={segment.blockId}
						title={segment.blockId}
						onClick={() => onOpen(segment.blockId)}
					>
						{titleFor(segment.blockId, segment.label)}
					</button>
				),
			)}
		</>
	);
}
