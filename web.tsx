// Loom Atlas's page facet: Focus and Outline views, with Machine pickers for Make and Settings.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	BuildIcon,
	ErrorLine,
	NotAvailable,
	type ThingViewProps,
	thingPage,
	useThing,
} from "@earendil-works/pi-roam/v1/web";
import { AtlasKind, AtlasOutlineView, AtlasView } from "./contract.ts";
import { type AtlasMode, type FocusMode, FocusRoute } from "./focus-route.ts";
import { FOCUS_READ, FocusScreen } from "./focus-view.tsx";
import { AtlasMake, AtlasSettings } from "./machine-picker.tsx";
import { messages } from "./messages.ts";
import { OUTLINE_READ, OutlineScreen } from "./outline-view.tsx";

// Navigate the host's piece, not a new page. Both Opens with choices keep
// their own default and existing direct addresses remain valid.
function atlasScreen(initial: "focus" | "outline") {
	return function AtlasScreen(props: ThingViewProps<typeof AtlasKind, typeof OUTLINE_READ, AtlasMode>) {
		const { route } = props;
		const mode = route.value.mode ?? initial;
		const focus = useThing(AtlasKind, props.workspace, mode === "focus" ? props.thing : undefined, FOCUS_READ);
		const local = {
			...route,
			go: (value: FocusMode) => route.go({ ...value, mode }),
			replace: (value: FocusMode) => route.replace({ ...value, mode }),
		};
		const onSwitch = () => route.go({ ...route.value, mode: mode === "focus" ? "outline" : "focus" });
		if (mode === "outline") return <OutlineScreen {...props} route={local} onSwitch={onSwitch} />;
		if (focus.kind === "loading") return null;
		if (focus.kind === "failed") return <ErrorLine text={focus.error} />;
		if (focus.kind !== "ready") return <NotAvailable />;
		return (
			<FocusScreen {...props} key={props.held.data.machine} held={focus.held} route={local} onSwitch={onSwitch} />
		);
	};
}

export default defineFacet((_host, self) => {
	thingPage(self, AtlasKind, {
		title: messages.message("kindTitle"),
		icon: BuildIcon,
		views: [
			{
				id: AtlasView,
				title: messages.message("focus"),
				area: "main",
				component: atlasScreen("focus"),
				route: FocusRoute,
				read: OUTLINE_READ,
				keepMounted: true,
			},
			{
				id: AtlasOutlineView,
				title: messages.message("outline"),
				area: "main",
				component: atlasScreen("outline"),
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
