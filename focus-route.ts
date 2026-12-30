// Both registered entry views accept the old empty / single-block address.
// A pane switch adds a mode segment outside the alphabet of Loom block IDs.
import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

export type FocusMode = { readonly blockId?: string };
export type AtlasMode = FocusMode & { readonly mode?: "focus" | "outline" };

export const FocusRoute: RouteShape<AtlasMode> = {
	parse: (segments) => {
		const marker = segments[0];
		const mode = marker === "~outline" ? "outline" : marker === "~focus" ? "focus" : undefined;
		const rest = mode ? segments.slice(1) : segments;
		if (rest.length > 1) return undefined;
		return { value: { ...(mode ? { mode } : {}), ...(rest.length ? { blockId: rest[0] } : {}) }, inner: [] };
	},
	format: ({ mode, blockId }) => [...(mode ? [`~${mode}`] : []), ...(blockId === undefined ? [] : [blockId])],
};
