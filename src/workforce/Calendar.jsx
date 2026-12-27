import { useState } from "react";
import { addMonths, format, getDaysInMonth, startOfMonth } from "date-fns";
import { he } from "date-fns/locale";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDateStr, parseDateStrLocal } from "@/constants/scheduling";
import { longDate } from "./domain";

const WEEK = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];

/** Month grid with a tap-to-pick range. `marked` maps a date to a short status label. */
export default function Calendar({ from, to, min, max, onChange, marked = {} }) {
  const [month, setMonth] = useState(() => startOfMonth(parseDateStrLocal(from || min)));
  const days = Array.from({ length: getDaysInMonth(month) }, (_, i) =>
    formatDateStr(new Date(month.getFullYear(), month.getMonth(), i + 1))
  );
  const pick = (d) => {
    if (!from || (from && to && from !== to) || d < from || d === from) onChange(d, d);
    else onChange(from, d);
  };
  const minMonth = startOfMonth(parseDateStrLocal(min));
  const maxMonth = startOfMonth(parseDateStrLocal(max));

  return (
    <div className="wf-calendar">
      <header>
        <button type="button" className="wf-icon-btn" disabled={month <= minMonth} onClick={() => setMonth(addMonths(month, -1))} aria-label="החודש הקודם">
          <ChevronRight aria-hidden />
        </button>
        <strong aria-live="polite">{format(month, "LLLL yyyy", { locale: he })}</strong>
        <button type="button" className="wf-icon-btn" disabled={month >= maxMonth} onClick={() => setMonth(addMonths(month, 1))} aria-label="החודש הבא">
          <ChevronLeft aria-hidden />
        </button>
      </header>
      <div className="wf-calendar__grid" role="group" aria-label="בחירת תאריכים">
        {WEEK.map((d) => (
          <span key={d} aria-hidden="true">
            {d}
          </span>
        ))}
        {days.map((d, i) => {
          const selected = from && d >= from && d <= (to || from);
          return (
            <button
              key={d}
              type="button"
              disabled={d < min || d > max}
              style={i === 0 ? { gridColumnStart: month.getDay() + 1 } : undefined}
              className={cn(selected && "is-selected", d === from && "is-start", d === (to || from) && "is-end", marked[d] && "is-marked")}
              aria-pressed={Boolean(selected)}
              aria-label={`${longDate(d)}${marked[d] ? `, ${marked[d]}` : ""}`}
              onClick={() => pick(d)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}
