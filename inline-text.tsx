import { useMemo } from "react";
import { parseInlineLinks } from "./inline-links.ts";
import styles from "./outline-view.module.css";

export function InlineText({
	text,
	onOpen,
	titleFor,
}: {
	text: string;
	onOpen: (blockId: string) => void;
	titleFor: (blockId: string, cachedLabel: string) => string;
}) {
	const segments = useMemo(() => parseInlineLinks(text), [text]);
	return (
		<>
			{segments.map((segment) =>
				segment.type === "text" ? (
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
