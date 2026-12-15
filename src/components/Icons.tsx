import type { Priority, Status } from "../backend/types";
import { PALETTE } from "../palette";
import { flavorOf } from "../selectors";
import { useApp } from "../store";

interface IconProps {
  size?: number;
  color?: string;
  className?: string;
}

const Svg = ({
  size = 16,
  color = "currentColor",
  className,
  children,
}: IconProps & { children: React.ReactNode }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <g stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </g>
  </svg>
);

/* ---------- status ---------- */

export const StatusIcon = ({ status, size = 16 }: { status: Status | string; size?: number }) => {
  const stroke = 1.4;
  // A status may be a built-in id, a stored name, or a renamed or custom state;
  // each draws as the built-in it stands for, read from its workflow group.
  const states = useApp((s) => s.snap?.store.workflow_states);
  switch (flavorOf(states, status)) {
    case "Backlog":
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle
            cx="8"
            cy="8"
            r="6"
            stroke={PALETTE.icon}
            strokeWidth={stroke}
            strokeDasharray="2.2 2.2"
          />
        </svg>
      );
    case "Todo":
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="6" stroke={PALETTE.icon} strokeWidth={stroke} />
        </svg>
      );
    case "InProgress":
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="6" stroke={PALETTE.warn} strokeWidth={stroke} />
          <path d="M8 2a6 6 0 0 1 0 12Z" fill={PALETTE.warn} />
        </svg>
      );
    case "InReview":
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="6" stroke={PALETTE.info} strokeWidth={stroke} />
          <path d="M8 2a6 6 0 0 1 0 12Z" fill={PALETTE.info} />
          <circle cx="8" cy="8" r="1.6" fill={PALETTE.ink} />
        </svg>
      );
    case "Done":
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="7" fill={PALETTE.accent} />
          <path
            d="M5 8.3l2.1 2.1L11 6.4"
            stroke={PALETTE.white}
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "Canceled":
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="6" stroke={PALETTE.faint} strokeWidth={stroke} />
          <path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" stroke={PALETTE.faint} strokeWidth={stroke} strokeLinecap="round" />
        </svg>
      );
    case "Duplicate":
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="6" stroke={PALETTE.faint} strokeWidth={stroke} />
          <path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" stroke={PALETTE.faint} strokeWidth={stroke} strokeLinecap="round" />
        </svg>
      );
  }
};

/* ---------- priority ---------- */

export const PriorityIcon = ({ priority, size = 16 }: { priority: Priority; size?: number }) => {
  if (priority === "Urgent") {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="1.5" y="1.5" width="13" height="13" rx="3" fill={PALETTE.urgent} />
        <path d="M8 4.4v4.2" stroke={PALETTE.ink} strokeWidth={1.8} strokeLinecap="round" />
        <circle cx="8" cy="11.2" r="1" fill={PALETTE.ink} />
      </svg>
    );
  }
  const bars =
    priority === "High" ? 3 : priority === "Medium" ? 2 : priority === "Low" ? 1 : 0;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      {[0, 1, 2].map((i) => {
        const h = 3 + i * 3;
        const on = i < bars;
        return (
          <rect
            key={i}
            x={3 + i * 3.6}
            y={12.5 - h}
            width="2.4"
            height={h}
            rx="0.8"
            fill={on ? PALETTE.icon : PALETTE.track}
          />
        );
      })}
    </svg>
  );
};

/* ---------- sidebar and chrome ---------- */

export const IconInbox = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 9.5h3l1 2h3l1-2h3" />
    <path d="M3.6 3.5h8.8l1.1 6v3H2.5v-3z" />
  </Svg>
);

export const IconIssues = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="5.5" />
    <circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none" />
    <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2" />
  </Svg>
);

export const IconReviews = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="4.5" cy="4" r="1.8" />
    <circle cx="4.5" cy="12" r="1.8" />
    <circle cx="11.5" cy="6" r="1.8" />
    <path d="M4.5 5.8v4.4M11.5 7.8c0 2-3 2-7 2" />
  </Svg>
);

export const IconDocuments = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 2h5l3 3v9H4z" />
    <path d="M9 2v3h3" />
  </Svg>
);

export const IconAgent = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14 2L7 9M14 2l-4.5 12-2.5-5-5-2.5z" />
  </Svg>
);

export const IconHome = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 7.5L8 2.8l5.5 4.7v6H2.5z" />
    <path d="M6.2 13.5v-4h3.6v4" />
  </Svg>
);

export const IconProjects = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 1.8l5.5 3v6.4L8 14.2l-5.5-3V4.8z" />
    <path d="M2.5 4.8L8 7.8l5.5-3M8 7.8v6.4" />
  </Svg>
);

/** A flag on a pole: an initiative, the outcome a group of projects serves. */
export const IconInitiatives = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 14.2V2" />
    <path d="M3.5 2.6h8.8l-2 3 2 3H3.5" />
  </Svg>
);

export const IconViews = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 2.2l5.8 3L8 8.2 2.2 5.2z" />
    <path d="M2.2 8.2L8 11.2l5.8-3M2.2 11.2L8 14.2l5.8-3" />
  </Svg>
);

export const IconAutomations = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none" />
    <ellipse cx="8" cy="8" rx="6" ry="2.6" />
    <ellipse cx="8" cy="8" rx="6" ry="2.6" transform="rotate(60 8 8)" />
    <ellipse cx="8" cy="8" rx="6" ry="2.6" transform="rotate(120 8 8)" />
  </Svg>
);

export const IconMore = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="3.5" cy="8" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="8" cy="8" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="12.5" cy="8" r="0.9" fill="currentColor" stroke="none" />
  </Svg>
);

export const IconSearch = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.4 10.4L14 14" />
  </Svg>
);

export const IconCompose = (p: IconProps) => (
  <Svg {...p}>
    <path d="M10.6 2.6l2.8 2.8-7 7-3.4.6.6-3.4z" />
    <path d="M9.2 4l2.8 2.8" />
  </Svg>
);

export const IconChevronDown = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 6.2L8 10l4-3.8" />
  </Svg>
);

export const IconChevronRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6.2 4L10 8l-3.8 4" />
  </Svg>
);

export const IconStar = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 2.2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.4 4.4 13.3l.7-4-2.9-2.8 4-.6z" />
  </Svg>
);

export const IconStarFilled = ({ size = 16, color = PALETTE.warn }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M8 2.2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.4 4.4 13.3l.7-4-2.9-2.8 4-.6z"
      fill={color}
      stroke={color}
      strokeWidth="1"
      strokeLinejoin="round"
    />
  </svg>
);

export const IconGear = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="2.2" />
    <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1" />
  </Svg>
);

export const IconBell = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 11.5V7.5a4 4 0 0 1 8 0v4l1.2 1.3H2.8z" />
    <path d="M6.6 13.6a1.5 1.5 0 0 0 2.8 0" />
  </Svg>
);

export const IconPlus = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 3v10M3 8h10" />
  </Svg>
);

export const IconFilter = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 3.5h11M4.5 8h7M6.5 12.5h3" />
  </Svg>
);

export const IconGroup = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 4.5h6M10.5 4.5h3M2.5 8h3M7.5 8h6M2.5 11.5h6M10.5 11.5h3" />
  </Svg>
);

export const IconDisplay = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.2" y="3" width="11.6" height="10" rx="2" />
    <path d="M6.2 3v10" />
  </Svg>
);

export const IconSidebar = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.2" y="3" width="11.6" height="10" rx="2" />
    <path d="M6 3v10" />
  </Svg>
);

export const IconArrowLeft = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9.5 3.5L5 8l4.5 4.5" />
  </Svg>
);

export const IconArrowRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6.5 3.5L11 8l-4.5 4.5" />
  </Svg>
);

export const IconPerson = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="8" cy="5.4" r="2.6" />
    <path d="M3 13.6c.6-2.6 2.6-4 5-4s4.4 1.4 5 4" />
  </Svg>
);

export const IconBranch = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="4.5" cy="4" r="1.6" />
    <circle cx="4.5" cy="12" r="1.6" />
    <circle cx="11.5" cy="6" r="1.6" />
    <path d="M4.5 5.6v4.8M11.5 7.6c0 2-3 2-7 2" />
  </Svg>
);

export const IconCheck = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 8.4l3 3 6-6.6" />
  </Svg>
);

export const IconLink = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6.6 9.4a2.6 2.6 0 0 0 3.7 0l2.3-2.3a2.6 2.6 0 0 0-3.7-3.7l-1 1" />
    <path d="M9.4 6.6a2.6 2.6 0 0 0-3.7 0L3.4 8.9a2.6 2.6 0 0 0 3.7 3.7l1-1" />
  </Svg>
);

/** A circle with a bar through it: this issue is blocked by another. */
export const IconBlocked = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="6" />
    <path d="M3.8 12.2l8.4-8.4" />
  </Svg>
);

export const IconCopy = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.8" />
    <path d="M10.5 5.5V4.3a1.8 1.8 0 0 0-1.8-1.8H4.3a1.8 1.8 0 0 0-1.8 1.8v4.4a1.8 1.8 0 0 0 1.8 1.8h1.2" />
  </Svg>
);

export const IconPaperclip = (p: IconProps) => (
  <Svg {...p}>
    <path d="M13 7.5l-5.3 5.3a3.2 3.2 0 0 1-4.5-4.5l5.6-5.6a2.2 2.2 0 0 1 3.1 3.1L7.4 8.3a1.1 1.1 0 0 1-1.6-1.6l4.5-4.5" />
  </Svg>
);

export const IconSend = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 13V3.5M4 7.5L8 3.5l4 4" />
  </Svg>
);

export const IconCube = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 1.8l5.5 3v6.4L8 14.2l-5.5-3V4.8z" />
    <path d="M2.5 4.8L8 7.8l5.5-3M8 7.8v6.4" />
  </Svg>
);

export const IconTarget = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="5.5" />
    <circle cx="8" cy="8" r="2" />
  </Svg>
);

export const IconList = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.6M2.5 8h.6M2.5 12h.6" />
  </Svg>
);

export const IconBoard = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.2" y="2.8" width="3.4" height="10.4" rx="1" />
    <rect x="6.3" y="2.8" width="3.4" height="6.6" rx="1" />
    <rect x="10.4" y="2.8" width="3.4" height="8.4" rx="1" />
  </Svg>
);

export const IconSliders = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 4.5h6M10.5 4.5h3M2.5 8h3M7.5 8h6M2.5 11.5h6M10.5 11.5h3" />
    <circle cx="9.5" cy="4.5" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="6.5" cy="8" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="9.5" cy="11.5" r="1.3" fill="currentColor" stroke="none" />
  </Svg>
);

export const IconClose = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 4l8 8M12 4l-8 8" />
  </Svg>
);

/** A bin: deletes the thing it sits on. */
export const IconTrash = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.8 4.2h10.4M6.2 4.2V2.6h3.6v1.6M4.2 4.2l.7 9.2h6.2l.7-9.2M6.8 6.6v4.6M9.2 6.6v4.6" />
  </Svg>
);

export const IconCalendar = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.5" y="3.5" width="11" height="10" rx="2" />
    <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
  </Svg>
);

export const IconHash = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 2.5L4.5 13.5M11.5 2.5L10 13.5M2.5 5.5h11M2 10.5h11" />
  </Svg>
);

export const IconTag = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 7.6V3a.5.5 0 0 1 .5-.5h4.6l6 6a1 1 0 0 1 0 1.4l-4.2 4.2a1 1 0 0 1-1.4 0z" />
    <circle cx="5.2" cy="5.2" r="0.9" fill="currentColor" stroke="none" />
  </Svg>
);

export const IconHelp = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="6" />
    <path d="M6.4 6.3a1.7 1.7 0 1 1 2.4 1.5c-.5.3-.8.6-.8 1.2" />
    <circle cx="8" cy="11.2" r="0.8" fill="currentColor" stroke="none" />
  </Svg>
);

export const IconSort = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 3v10M2.8 10.4L5 12.8l2.2-2.4M10.5 13V3M8.3 5.6L10.5 3.2l2.2 2.4" />
  </Svg>
);

/* ---------- composed pieces ---------- */

export const Avatar = ({
  initials,
  rgb,
  size = 16,
}: {
  initials: string;
  rgb: [number, number, number];
  size?: number;
}) => (
  <span
    className="avatar"
    style={{
      width: size,
      height: size,
      fontSize: Math.round(size * 0.55),
      background: `linear-gradient(135deg, rgb(${rgb[0]},${rgb[1]},${rgb[2]}), rgb(${Math.round(
        rgb[0] * 0.72,
      )},${Math.round(rgb[1] * 0.72)},${Math.round(rgb[2] * 0.72)}))`,
    }}
  >
    {initials}
  </span>
);

export const ProgressRing = ({
  done,
  total,
  size = 14,
}: {
  done: number;
  total: number;
  size?: number;
}) => {
  const r = 5.5;
  const c = 2 * Math.PI * r;
  const ratio = total === 0 ? 0 : done / total;
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true">
      <circle cx="7" cy="7" r={r} fill="none" stroke={PALETTE.track} strokeWidth="1.6" />
      <circle
        cx="7"
        cy="7"
        r={r}
        fill="none"
        stroke={ratio >= 1 ? PALETTE.accent : PALETTE.icon}
        strokeWidth="1.6"
        strokeDasharray={`${c * ratio} ${c}`}
        transform="rotate(-90 7 7)"
        strokeLinecap="round"
      />
    </svg>
  );
};

/** Chips give their leading icon a fixed 16px box so every chip lines up. */
export const ChipIcon = ({ children }: { children: React.ReactNode }) => (
  <span className="chip-icon">{children}</span>
);

/* ---------- inbox kinds ---------- */

export const IconComment = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 3.5h10v7H7.2L4 13.2V10.5H3z" />
  </Svg>
);

export const IconAt = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="2.4" />
    <path d="M10.4 8v1.1a1.6 1.6 0 0 0 3.2 0V8a5.6 5.6 0 1 0-2.2 4.4" />
  </Svg>
);

export const IconStatusChange = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 5.5h7" />
    <path d="M7.6 3.1L10 5.5 7.6 7.9" />
    <path d="M13 10.5H6" />
    <path d="M8.4 8.1L6 10.5l2.4 2.4" />
  </Svg>
);

export const IconReview = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 3.5h6l3 3v6h-9z" />
    <path d="M6 9.4l1.5 1.5 2.8-2.8" />
  </Svg>
);
