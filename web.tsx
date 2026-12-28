// Loom Atlas's page facet: an Atlas thing opens into Focus, with Machine pickers for Make and Settings.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { BuildIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { AtlasKind, AtlasView } from "./contract.ts";
import { FocusRoute } from "./focus-route.ts";
import { FOCUS_READ, FocusScreen } from "./focus-view.tsx";
import { AtlasMake, AtlasSettings } from "./machine-picker.tsx";
import { messages } from "./messages.ts";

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
		],
		make: { component: AtlasMake },
		settings: { component: AtlasSettings, read: ["machine"] },
	});
	self.contribute(Translations, messages.translations);
});
