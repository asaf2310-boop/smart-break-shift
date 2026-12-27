import { Link } from "react-router-dom";
import { Moon, Palmtree, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge, DateTile, Time } from "./ui";

/* Parts shared by the employee screens. */

const NO_SHIFT = {
  off: { text: "יום חופשי", tone: "mint", badge: ["ok", "חופש"] },
  vacation: { text: "חופשה מאושרת", tone: "blue", badge: ["info", "חופשה"], icon: Palmtree },
  unpublished: { text: "הסידור טרם פורסם", badge: ["muted", "טרם פורסם"] },
};

/** One day of my schedule: a shift, a day off, a vacation or a week that is not published yet. */
export function DayRow({ dateStr, status, title, active = false, past = false, tone, icons = false, to }) {
  const { shift } = status;
  const rest = shift ? null : NO_SHIFT[status.key];
  const Icon = shift ? icons && (shift.type === "evening" ? Moon : Sun) : rest.icon;
  const body = (
    <>
      <DateTile date={dateStr} active={active} tone={shift ? tone : rest.tone} />
      <span className="wf-row__text">
        <strong>{title}</strong>
        <small>
          {Icon && <Icon aria-hidden />}
          {shift ? shift.label : rest.text}
        </small>
      </span>
      {shift ? (
        <Time className="wf-row__time">
          {shift.start} – {shift.end}
        </Time>
      ) : (
        <Badge tone={rest.badge[0]} live>
          {rest.badge[1]}
        </Badge>
      )}
    </>
  );
  const className = cn("wf-row", !shift && "is-quiet", past && "is-past", active && "is-today");
  return to ? (
    <li>
      <Link className={cn(className, "wf-row--link")} to={to}>
        {body}
      </Link>
    </li>
  ) : (
    <li className={className}>{body}</li>
  );
}
