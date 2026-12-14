import { PALETTE } from "../palette";
import { IconCube } from "./Icons";

/** A screen whose feature is out of scope, saying so plainly and offering the
 *  nearest real thing when there is one. */
export function NotInHoopoe({
  title,
  reason,
  action,
}: {
  title: string;
  reason: string;
  action?: { label: string; run: () => void };
}) {
  return (
    <div className="not-in-hoopoe">
      <span className="not-in-hoopoe-icon">
        <IconCube size={20} color={PALETTE.icon} />
      </span>
      <h2>{title}</h2>
      <p>{reason}</p>
      {action ? (
        <button className="btn-ghost" onClick={action.run}>
          {action.label}
        </button>
      ) : null}
    </div>
  );
}
