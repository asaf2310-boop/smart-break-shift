import { BREAKS, durationLabel, nowMinutes, slotEnd, slotStart, toMinutes } from "./domain";
import { useNow } from "./data";
import { Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar, Time } from "./ui";

/* Parts shared by the three manager screens: breaks, schedule and team. */

const LINES = Array.from({ length: 34 }, (_, i) => ({ rx: 49 + i * 3.35, ry: 59 + i * 2.8, opacity: 0.32 - i * 0.0085 }));

/**
 * The blue summary panel. `metrics`: { key, value, of, label, tone, onClick, pressed }.
 * A metric with onClick is a filter.
 */
export function ManagerHero({ title, sub, action, metrics, label }) {
  return (
    <section className="wf-mhero" aria-label={label}>
      <svg className="wf-mhero__art" width="170" height="170" viewBox="0 0 170 170" fill="none" stroke="#fff" aria-hidden="true">
        {LINES.map((l) => (
          <ellipse key={l.rx} cx="0" cy="0" rx={l.rx} ry={l.ry} strokeOpacity={l.opacity} style={{ strokeWidth: 0.7 }} />
        ))}
      </svg>
      <div className="wf-mhero__head">
        <div>
          <h1>{title}</h1>
          <div className="wf-mhero__sub">{sub}</div>
        </div>
        {action}
      </div>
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
          return m.onClick ? (
            <button key={m.key} type="button" aria-pressed={m.pressed} onClick={m.onClick}>
              {body}
            </button>
          ) : (
            <div key={m.key}>{body}</div>
          );
        })}
      </div>
    </section>
  );
}

/** Time left in a break: MM:SS and a ring, both read from the same second. */
export function BreakCountdown({ slot, type }) {
  const now = useNow(1);
  const total = BREAKS[type].minutes * 60;
  const seconds = Math.min(total, Math.max(0, Math.ceil((toMinutes(slotEnd(slot)) - nowMinutes(now)) * 60 - 0.001)));
  const pad = (n) => String(n).padStart(2, "0");
  return (
    <span className="wf-countdown" role="timer" aria-label={seconds ? `נותרו ${durationLabel(seconds / 60)}` : "ההפסקה הסתיימה"}>
      <Time>
        {pad(Math.floor(seconds / 60))}:{pad(seconds % 60)}
      </Time>
      <span className="wf-countdown__ring" style={{ "--left": `${(seconds / total) * 100}%` }}>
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
