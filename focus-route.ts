// The Focus view's address: no segment for search, or one Loom block id for its neighborhood.
import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

export type FocusMode = { readonly blockId?: string };

export const FocusRoute: RouteShape<FocusMode> = {
	parse: (segments) => {
		if (segments.length === 0) return { value: {}, inner: [] };
		return segments.length === 1 ? { value: { blockId: segments[0] }, inner: [] } : undefined;
	},
	format: (mode) => (mode.blockId === undefined ? [] : [mode.blockId]),
};
