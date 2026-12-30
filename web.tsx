// Loom Atlas's page facet: Focus and Outline views, with Machine pickers for Make and Settings.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { BuildIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { AtlasKind, AtlasOutlineView, AtlasView } from "./contract.ts";
import { FocusRoute } from "./focus-route.ts";
import { FOCUS_READ, FocusScreen } from "./focus-view.tsx";
import { AtlasMake, AtlasSettings } from "./machine-picker.tsx";
import { messages } from "./messages.ts";
import { OUTLINE_READ, OutlineScreen } from "./outline-view.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, AtlasKind, {
		title: messages.message("kindTitle"),
		icon: BuildIcon,
		views: [
			{
				id: AtlasView,
				title: messages.message("focus"),
				area: "page",
				component: FocusScreen,
				route: FocusRoute,
				read: FOCUS_READ,
				keepMounted: true,
			},
			{
				id: AtlasOutlineView,
				title: messages.message("outline"),
				area: "page",
				component: OutlineScreen,
				route: FocusRoute,
				read: OUTLINE_READ,
				keepMounted: true,
			},
		],
		make: { component: AtlasMake },
		settings: { component: AtlasSettings, read: ["machine"] },
	});
	self.contribute(Translations, messages.translations);
});
