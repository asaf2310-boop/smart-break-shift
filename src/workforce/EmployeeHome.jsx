import { Link } from "react-router-dom";
import { addDays } from "date-fns";
import { CalendarCheck2, CalendarDays, CalendarX2, Check, ChevronLeft, ClipboardList, Coffee, Palmtree, Sunrise } from "lucide-react";
import { formatDateStr } from "@/constants/scheduling";
import { useAgentModules } from "@/hooks/useAgentModules";
import { useBreakDay, useConstraintsWindow, useMe, useNow, useSubmissions, useToday, useVacations, useWeekShifts } from "./data";
import {
  BREAKS,
  breaksOf,
  clockLabel,
  countLabel,
  dayStatus,
  deadlineLabel,
  durationLabel,
  firstName,
  greeting,
  hoursClock,
  longDate,
  nowMinutes,
  rangeLabel,
  relativeDay,
  shiftInfo,
  slotEnd,
  slotPhase,
  slotStart,
  toMinutes,
} from "./domain";
import { cn } from "@/lib/utils";
import { groupVacationRequests } from "@/lib/vacationRequestGrouping";
import { Badge, ErrorState, IconTile, Ring, SectionTitle, Skeleton, Time, Waves } from "./ui";

/** Ticks every second, so it is mounted only while a break is running. */
export function BreakCountdown({ slot, minutes, size }) {
  const now = useNow(1);
  const left = Math.max(0, toMinutes(slotEnd(slot)) - nowMinutes(now));
  const seconds = Math.ceil(left * 60);
  const text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <Ring size={size} tone="violet" value={1 - left / minutes} label={`נותרו ${durationLabel(left)} להפסקה`}>
      <strong>{text}</strong>
      <small>לסיום ההפסקה</small>
    </Ring>
  );
}

function ShiftHero({ status, now, nextShift, today }) {
  const { key, shift, current } = status;
  let ring;
  let title;
  let sub;
  let badge;
  if (shift) {
    const t = nowMinutes(now);
    const start = toMinutes(shift.start);
    const end = toMinutes(shift.end);
    title = (
      <Time>
        {shift.start} – {shift.end}
      </Time>
    );
    sub = shift.label;
    if (key === "break") {
      badge = <Badge tone="on-violet">בהפסקה עד {slotEnd(current.time_slot)}</Badge>;
      ring = <BreakCountdown slot={current.time_slot} minutes={BREAKS[current.break_type].minutes} />;
    } else if (key === "working") {
      badge = <Badge tone="on-ok">במשמרת</Badge>;
      ring = (
        <Ring value={(t - start) / (end - start)} label={`נותרו ${durationLabel(end - t)} לסיום המשמרת`}>
          <strong>{hoursClock(end - t)}</strong>
          <small>שעות לסיום</small>
        </Ring>
      );
    } else if (key === "before") {
      badge = <Badge tone="on-muted">מתחילה בקרוב</Badge>;
      ring = (
        <Ring value={0} label={`המשמרת מתחילה בעוד ${durationLabel(start - t)}`}>
          <strong>{hoursClock(start - t)}</strong>
          <small>שעות להתחלה</small>
        </Ring>
      );
    } else {
      badge = <Badge tone="on-muted">הסתיימה</Badge>;
      ring = (
        <Ring value={1} label="המשמרת הסתיימה">
          <Check className="wf-ring__icon" />
          <small>סיימתם להיום</small>
        </Ring>
      );
    }
  } else {
    const copy = {
      vacation: ["יום חופשה", "נהנים מהחופש", Palmtree],
      unpublished: ["הסידור עוד לא פורסם", "נעדכן כאן כשהמשמרות יתפרסמו", CalendarDays],
      off: [status.weekend ? "סוף שבוע נעים" : "יום חופשי", "אין לכם משמרת היום", Sunrise],
    }[key];
    title = copy[0];
    sub = copy[1];
    const Icon = copy[2];
    ring = (
      <Ring value={0} label={copy[0]}>
        <Icon className="wf-ring__icon" />
      </Ring>
    );
  }
  return (
    <section className="wf-hero" aria-label="המשמרת שלי היום">
      <Waves />
      <div className="wf-hero__text">
        {badge || <p>המשמרת שלי היום</p>}
        <h2 className={cn(shift && "is-time")}>{title}</h2>
        <div className="wf-hero__sub">{sub}</div>
        {nextShift && (!shift || key === "after") && (
          <p className="wf-hero__next">
            הבאה: {relativeDay(nextShift.date, today)}, <Time>{nextShift.info.start}</Time>
          </p>
        )}
      </div>
      {ring}
    </section>
  );
}

function NextBreak({ mine, today, now, status }) {
  const next = mine.find((r) => slotPhase(r.time_slot, today, now) === "next");
  const onShift = status.shift && status.key !== "after";
  if (next) {
    const wait = toMinutes(slotStart(next.time_slot)) - nowMinutes(now);
    return (
      <Link className="wf-card wf-row wf-row--link" to="/breaks">
        <IconTile icon={Coffee} tone="teal-soft" />
        <span className="wf-row__text">
          <small>ההפסקה הבאה</small>
          <strong>
            {BREAKS[next.break_type].label} ב־<Time>{slotStart(next.time_slot)}</Time>
          </strong>
        </span>
        <Badge tone="violet">בעוד {durationLabel(wait)}</Badge>
      </Link>
    );
  }
  if (!onShift) return null;
  const missing = Object.values(BREAKS).filter((b) => !mine.some((r) => r.break_type === b.type));
  if (!missing.length) return null;
  return (
    <Link className="wf-card wf-row wf-row--link" to="/breaks">
      <IconTile icon={Coffee} tone="teal-soft" />
      <span className="wf-row__text">
        <strong>אין הפסקה קרובה</strong>
        <small>אפשר להזמין {missing.map((b) => b.label).join(" או ")}</small>
      </span>
      <ChevronLeft aria-hidden />
    </Link>
  );
}

export default function EmployeeHome() {
  const { name } = useMe();
  const { hasModule } = useAgentModules();
  const { now, today, weekStart } = useToday();
  const nextWeek = addDays(weekStart, 7);
  const thisShifts = useWeekShifts(weekStart);
  const nextShifts = useWeekShifts(nextWeek);
  const vacations = useVacations();
  const breakDay = useBreakDay(today);
  const window_ = useConstraintsWindow(nextWeek);
  const submissions = useSubmissions(nextWeek);

  if (thisShifts.isError || breakDay.isError || vacations.isError) {
    return (
      <ErrorState
        onRetry={() => {
          thisShifts.refetch();
          breakDay.refetch();
          vacations.refetch();
        }}
      />
    );
  }
  if (thisShifts.isPending || breakDay.isPending || vacations.isPending || nextShifts.isPending) {
    return <Skeleton hero />;
  }

  const status = dayStatus({
    name,
    dateStr: today,
    now,
    shifts: thisShifts.rows,
    vacations: vacations.rows,
    breaks: breakDay.registrations,
    published: thisShifts.rows.length > 0,
  });
  const approved = new Set(
    vacations.rows.filter((v) => v.agent_name === name && v.status === "approved").map((v) => v.date)
  );
  const upcoming = [...thisShifts.rows, ...nextShifts.rows]
    .filter((r) => r.agent_name === name && r.date > today && !approved.has(r.date))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => ({ ...r, info: shiftInfo(r.shift_type, r.date) }));
  const mine = breaksOf(breakDay.registrations, name);
  const submitted = submissions.submitted.includes(name);
  const requests = groupVacationRequests(
    vacations.rows.filter((v) => v.agent_name === name && v.date >= today)
  );
  const request = requests.find((r) => r.status === "pending") || requests[0];
  const requestTone = { pending: ["warn", "ממתינה"], approved: ["ok", "אושרה"], rejected: ["danger", "נדחתה"] };
  const showBreaks = hasModule("breaks");
  const showShifts = hasModule("shifts");
  const tomorrow = formatDateStr(addDays(new Date(`${today}T12:00:00`), 1));

  return (
    <div className="wf-stack">
      <div className="wf-greeting">
        <p>
          {longDate(today)} · <Time>{clockLabel(now)}</Time>
        </p>
        <h1>
          {greeting(now)}, {firstName(name)}
        </h1>
      </div>

      <div className="wf-cols">
        <div className="wf-stack">
          <ShiftHero status={status} now={now} nextShift={upcoming[0]} today={today} />
          {showBreaks && <NextBreak mine={mine} today={today} now={now} status={status} />}
          <nav className="wf-actions wf-actions--two" aria-label="פעולות מהירות">
            {showBreaks && (
              <Link to="/breaks" className="is-blue">
                <IconTile icon={Coffee} tone="blue-soft" />
                <ChevronLeft aria-hidden />
                <span>הזמנת הפסקה</span>
              </Link>
            )}
            {showShifts && (
              <Link to="/shifts" className="is-violet">
                <IconTile icon={CalendarDays} tone="violet-soft" />
                <ChevronLeft aria-hidden />
                <span>המשמרות שלי</span>
              </Link>
            )}
          </nav>
        </div>

        {showShifts && (
          <section aria-labelledby="wf-week">
            <SectionTitle id="wf-week" action={<Link to="/shifts">לכל המשמרות</Link>}>
              השבוע שלי
            </SectionTitle>
            <div className="wf-card wf-list">
              {upcoming.slice(0, 2).map((r) => (
                <Link key={r.id} to={`/shifts${r.date > formatDateStr(addDays(weekStart, 6)) ? "?week=next" : ""}`} className="wf-row wf-row--link">
                  <IconTile icon={CalendarCheck2} tone={r.shift_type === "evening" ? "violet-soft" : "cyan-soft"} />
                  <span className="wf-row__text">
                    <strong>{r.date === tomorrow ? "מחר" : longDate(r.date)}</strong>
                    <small>
                      {r.info.label} · <Time>{r.info.start} – {r.info.end}</Time>
                    </small>
                  </span>
                  <ChevronLeft aria-hidden />
                </Link>
              ))}
              {!upcoming.length && (
                <div className="wf-row">
                  <IconTile icon={CalendarX2} tone="soft" />
                  <span className="wf-row__text">
                    <strong>אין משמרות קרובות</strong>
                    <small>{nextShifts.rows.length ? "לא שובצתם לימים הקרובים" : "הסידור לשבוע הבא עוד לא פורסם"}</small>
                  </span>
                </div>
              )}
              <Link to="/shifts?tab=constraints" className="wf-row wf-row--link">
                <IconTile icon={ClipboardList} tone={submitted ? "ok" : window_.closed ? "soft" : "warn"} />
                <span className="wf-row__text">
                  <strong>אילוצים לשבוע הבא</strong>
                  <small>
                    {submitted
                      ? "האילוצים הוגשו"
                      : window_.closed
                        ? "ההגשה נסגרה"
                        : window_.overrideOpen
                          ? "ההגשה פתוחה"
                          : `עד ${deadlineLabel(window_.deadline)}`}
                  </small>
                </span>
                {!submitted && !window_.closed ? <Badge tone="warn">טרם הוגשו</Badge> : <ChevronLeft aria-hidden />}
              </Link>
              <Link to="/shifts?tab=timeoff" className="wf-row wf-row--link">
                <IconTile icon={Palmtree} tone="soft" />
                <span className="wf-row__text">
                  <strong>בקשות חופש</strong>
                  <small>
                    {request
                      ? `${rangeLabel(request.startDate, request.endDate)} · ${countLabel(request.ids.length, "יום אחד", "ימים")}`
                      : "אין בקשות פתוחות"}
                  </small>
                </span>
                {request ? (
                  <Badge tone={requestTone[request.status][0]}>{requestTone[request.status][1]}</Badge>
                ) : (
                  <ChevronLeft aria-hidden />
                )}
              </Link>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
