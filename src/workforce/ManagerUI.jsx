import { Link } from "react-router-dom";
import { BREAKS, durationLabel, nowMinutes, slotEnd, slotStart, toMinutes } from "./domain";
import { useNow } from "./data";
import { Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar, Time } from "./ui";

/* Parts shared by the employee and the manager screens. */

const LINES = Array.from({ length: 34 }, (_, i) => ({ rx: 49 + i * 3.35, ry: 59 + i * 2.8, opacity: 0.32 - i * 0.0085 }));

/**
 * The blue summary panel. `metrics`: { key, value, of, label, tone, onClick, pressed }.
 * A metric with onClick is a filter.
 */
export function Hero({ title, sub, lead, action, metrics, foot, label, className, children }) {
  return (
    <section className={cn("wf-mhero", className)} aria-label={label}>
      <svg className="wf-mhero__art" width="170" height="170" viewBox="0 0 170 170" fill="none" stroke="#fff" aria-hidden="true">
        {LINES.map((l) => (
          <ellipse key={l.rx} cx="0" cy="0" rx={l.rx} ry={l.ry} strokeOpacity={l.opacity} style={{ strokeWidth: 0.7 }} />
        ))}
      </svg>
      <div className="wf-mhero__head">
        {lead}
        <div>
          <h1>{title}</h1>
          {sub && <div className="wf-mhero__sub">{sub}</div>}
        </div>
        {action}
      </div>
      {children}
      {metrics?.length > 0 && (
        <div className="wf-mhero__metrics" style={{ "--n": metrics.length }}>
          {metrics.map((m) => {
            const body = (
              <>
                <b className={cn(m.tone && `is-${m.tone}`)}>
                  <Time>
                    {m.value}
                    {m.of !== undefined && <em>/{m.of}</em>}
                  </Time>
                </b>
                <span>{m.label}</span>
              </>
            );
            if (m.to) {
              return (
                <Link key={m.key} to={m.to}>
                  {body}
                </Link>
              );
            }
            return m.onClick ? (
              <button key={m.key} type="button" aria-pressed={m.pressed} onClick={m.onClick}>
                {body}
              </button>
            ) : (
              <div key={m.key}>{body}</div>
            );
          })}
        </div>
      )}
      {foot}
    </section>
  );
}

const pad = (n) => String(n).padStart(2, "0");
/** What is left of a running break, never below zero or above its length. */
export function useBreakLeft(slot, type) {
  const now = useNow(1);
  const total = BREAKS[type].minutes * 60;
  const seconds = Math.min(total, Math.max(0, Math.ceil((toMinutes(slotEnd(slot)) - nowMinutes(now)) * 60 - 0.001)));
  return { seconds, share: seconds / total, text: `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}` };
}

/** Time left in a break: MM:SS and a ring, both read from the same second. */
export function BreakCountdown({ slot, type }) {
  const { seconds, share, text } = useBreakLeft(slot, type);
  return (
    <span className="wf-countdown" role="timer" aria-label={seconds ? `נותרו ${durationLabel(seconds / 60)}` : "ההפסקה הסתיימה"}>
      <Time>{text}</Time>
      <span className="wf-countdown__ring" style={{ "--left": `${share * 100}%` }}>
        <span>
          <Timer aria-hidden />
        </span>
      </span>
    </span>
  );
}

/** Faces of the people in a slot. Beyond the limit the last circle counts the rest. */
const MAX_FACES = 3;
export function Faces({ names }) {
  const shown = names.length > MAX_FACES ? names.slice(0, MAX_FACES - 1) : names;
  return (
    <span className={cn("wf-faces", names.length > 2 && "is-stacked")} aria-hidden="true">
      {shown.map((n) => (
        <Avatar key={n} name={n} size="sm" />
      ))}
      {names.length > shown.length && <span className="wf-avatar wf-avatar--sm is-more">+{names.length - shown.length}</span>}
    </span>
  );
}

export const slotRange = (slot) => `${slotStart(slot)} עד ${slotEnd(slot)}`;
