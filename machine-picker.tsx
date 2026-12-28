// The Atlas Machine picker: creation and Settings both use the machines the signed-in person may use at this place.
import { Fieldset, Radio, SelectionControlAndLabel, Stack, Text } from "@earendil-works/elanor-react";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
	ErrorLine,
	type MakeProps,
	type ThingSettingsProps,
	useAction,
	useMakeState,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type MachinesHold, useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useState } from "react";
import type { AtlasInput, AtlasKind } from "./contract.ts";
import { messages } from "./messages.ts";

export function AtlasMake({ workspace, onState }: MakeProps<AtlasInput>) {
	const machines = useMachines(workspace);
	const [machine, setMachine] = useState<MachineId>();
	const { t } = useMessages(messages);
	useMakeState(onState, () => {
		if (machines.kind === "loading") return { kind: "waiting" };
		if (machines.kind === "failed") return { kind: "missing", line: machines.error };
		if (machines.kind === "unavailable") {
			return { kind: "missing", line: machines.why ?? t("noMachines") };
		}
		return machine === undefined
			? { kind: "missing", line: t("chooseMachine") }
			: { kind: "ready", input: { machine } };
	}, [machines, machine, t]);
	return <MachineChoices machines={machines} value={machine} onChange={setMachine} />;
}

export function AtlasSettings({ held, workspace, readOnly }: ThingSettingsProps<typeof AtlasKind, ["machine"]>) {
	const machines = useMachines(workspace);
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	return (
		<Stack gap="small">
			<MachineChoices
				machines={machines}
				value={held.data.machine === "" ? undefined : held.data.machine}
				disabled={edit === undefined || action.pending}
				onChange={(machine) => {
					if (edit !== undefined) void action.run((ctx) => edit.configure({ machine }, ctx));
				}}
			/>
			<ErrorLine text={action.error} />
		</Stack>
	);
}

function MachineChoices({
	machines,
	value,
	onChange,
	disabled = false,
}: {
	readonly machines: MachinesHold;
	readonly value: MachineId | undefined;
	readonly onChange: (machine: MachineId) => void;
	readonly disabled?: boolean;
}) {
	const { t } = useMessages(messages);
	if (machines.kind === "loading") return <Text>{t("loadingMachines")}</Text>;
	if (machines.kind === "failed") return <ErrorLine text={machines.error} />;
	if (machines.kind === "unavailable") return <ErrorLine text={machines.why} />;
	const rows = machines.rows.filter((row) => row.access === "use");
	if (rows.length === 0) return <Text>{t("noMachines")}</Text>;
	return (
		<Fieldset.Root
			disabled={disabled}
			render={<Radio.Group aria-label={t("machine")} value={value} onValueChange={onChange} />}
		>
			<Stack gap="xSmall">
				{rows.map((row) => (
					<SelectionControlAndLabel
						key={row.machine}
						control={
							<Radio.Root data-atlas-machine={row.machine} value={row.machine}>
								<Radio.Indicator />
							</Radio.Root>
						}
					>
						{row.name}
						{row.status === "unavailable" ? ` (${t("offline")})` : ""}
					</SelectionControlAndLabel>
				))}
			</Stack>
		</Fieldset.Root>
	);
}
