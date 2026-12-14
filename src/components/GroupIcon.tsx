import { useApp } from "../store";
import { PALETTE } from "../palette";
import type { Priority } from "../backend/types";
import { Avatar, IconCube, IconPerson, IconTag, PriorityIcon, StatusIcon } from "./Icons";
import { statusFlavor } from "../selectors";

/** The icon a group or column strip carries, by what the view is grouped by. */
export function GroupIcon({
  kind,
  groupKey,
  status,
}: {
  kind: string;
  groupKey: string;
  status: string | null;
}) {
  const snap = useApp((s) => s.snap)!;
  const { store } = snap;
  switch (kind) {
    case "status":
    case "statusType":
      return status ? <StatusIcon status={statusFlavor(store, status)} /> : null;
    case "priority":
      return <PriorityIcon priority={groupKey as Priority} />;
    case "assignee": {
      const member = store.members.find((m) => m.name === groupKey);
      return member ? (
        <Avatar initials={member.initials} rgb={member.rgb} size={16} />
      ) : (
        <IconPerson size={16} color={PALETTE.dim} />
      );
    }
    case "project":
      return <IconCube size={15} color={PALETTE.icon} />;
    case "label": {
      const label = store.labels.find((l) => l.name === groupKey);
      return label ? (
        <i className="chip-dot" style={{ background: `rgb(${label.rgb.join(",")})` }} />
      ) : (
        <IconTag size={15} color={PALETTE.dim} />
      );
    }
    default:
      return <IconPerson size={16} color={PALETTE.dim} />;
  }
}
