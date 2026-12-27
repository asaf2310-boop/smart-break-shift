import { Link } from "react-router-dom";
import { addDays } from "date-fns";
import { CalendarDays, CalendarX2, ChevronLeft, ClipboardList, Coffee, Lock, Palmtree } from "lucide-react";
import { BREAK_REGISTRATION_DEADLINE_HOUR, formatDateStr } from "@/constants/scheduling";
import { useAgentModules } from "@/hooks/useAgentModules";
import { countSlotRegistrations, getBreakLimits, isBreakRegistrationBlocked } from "@/lib/breakCapacity";
import { groupVacationRequests } from "@/lib/vacationRequestGrouping";
import { useBreakDay, useConstraintsWindow, useMe, useMyWeek, useSubmissions, useToday, useVacations } from "./data";
import {
  BREAKS,
  breaksOf,
  clockLabel,
  countLabel,
  dayName,
  dayStatus,
  deadlineLabel,
  durationLabel,
  firstName,
  greeting,
  leftLabel,
  longDate,
  nowMinutes,
  rangeLabel,
  relativeDay,
  slotEnd,
  slotPhase,
  slotStart,
  toMinutes,
} from "./domain";
import { DayRow } from "./EmployeeUI";
import { BreakCountdown, Hero } from "./ManagerUI";
import { Badge, ErrorState, IconTile, SectionTitle, ShiftTimeline, Skeleton, Time } from "./ui";

const DAY_OFF = {
  vacation: ["בחופשה", "יום חופשה", "נהנים מהחופש"],
  unpublished: ["טרם פורסם", "הסידור עוד לא פורסם", "המשמרות יופיעו כאן אחרי הפרסום"],
  off: ["יום חופשי", "יום חופשי", "אין לכם משמרת היום"],
  weekend: ["סוף שבוע", "סוף שבוע נעים", "אין לכם משמרת היום"],
};

const ON_SHIFT = {
  working: ["ok", "במשמרת"],
  break: ["warn", "בהפסקה"],
  before: ["muted", "לפני המשמרת"],
  after: ["muted", "הסתיימה"],
};

function ShiftHero({ name, status, now, nextShift, today, mine }) {
  const { key, shift } = status;
  const off = !shift && DAY_OFF[status.weekend ? "weekend" : key];
  const [tone, text] = shift ? ON_SHIFT[key] : ["muted", off[0]];
  const t = nowMinutes(now);
  const start = shift && toMinutes(shift.start);
  const end = shift && toMinutes(shift.end);
  return (
    <Hero
      label="המשמרת שלי היום"
      title={`${greeting(now)}, ${firstName(name)}`}
      sub={
        <>
          <CalendarDays aria-hidden />
          {longDate(today)}
        </>
      }
      action={
        <Badge tone={tone} live>
          {text}
        </Badge>
      }
    >
      {shift ? (
        <>
          <div className="wf-shiftline">
            <h2>{shift.label}</h2>
            <p className="wf-lead">
              <Time>{shift.start}</Time>
              <i aria-hidden="true" />
              <span className="sr-only">עד</span>
              <Time>{shift.end}</Time>
            </p>
          </div>
          <ShiftTimeline
            start={start}
            end={end}
            now={t}
            breaks={mine.map((r) => ({ start: toMinutes(slotStart(r.time_slot)), end: toMinutes(slotEnd(r.time_slot)) }))}
            label={`ציר המשמרת: עברו ${Math.round(Math.min(1, Math.max(0, (t - start) / (end - start))) * 100)} אחוז${
              mine.length ? `. הפסקות: ${mine.map((r) => slotStart(r.time_slot)).join(", ")}` : ""
            }`}
          />
          <div className="wf-mhero__foot">
            <span>
              {key === "before" ? `מתחילה בעוד ${durationLabel(start - t, { full: true })}` : key === "after" ? "סיימתם להיום" : leftLabel(end - t)}
            </span>
            <span>
              עכשיו <Time>{clockLabel(now)}</Time>
            </span>
          </div>
        </>
      ) : (
        <div className="wf-dayoff">
          <h2>{off[1]}</h2>
          <p>{off[2]}</p>
        </div>
      )}
      {(!shift || key === "after") && nextShift && (
        <div className="wf-mhero__foot is-ruled">
          <span>המשמרת הבאה</span>
          <b>
            {relativeDay(nextShift.dateStr, today)}, <Time>{nextShift.status.shift.start}</Time>
          </b>
        </div>
      )}
    </Hero>
  );
}

function BreakCard({ icon = Coffee, tone, title, text, children }) {
  return (
    <Link className="wf-card wf-row wf-row--link wf-nextbreak" to="/breaks">
      <IconTile icon={icon} tone={tone} />
      <span className="wf-row__text">
        <strong>{title}</strong>
        <small>{text}</small>
      </span>
      {children}
      <ChevronLeft aria-hidden />
    </Link>
  );
}

/** The one line about breaks that matters now: running, next, or what can still be booked. */
function NextBreak({ current, next, missing, open, blocked, onShift, now }) {
  if (current) {
    return (
      <BreakCard
        tone="amber"
        title="בהפסקה עכשיו"
        text={
          <>
            חזרה ב־<Time>{slotEnd(current.time_slot)}</Time>
          </>
        }
      >
        <BreakCountdown slot={current.time_slot} type={current.break_type} />
      </BreakCard>
    );
  }
  if (next) {
    const wait = toMinutes(slotStart(next.time_slot)) - nowMinutes(now);
    return (
      <BreakCard tone="mint" title="ההפסקה הבאה" text={
          <>
            {BREAKS[next.break_type].label} · <span className="wf-nowrap">בעוד {durationLabel(wait)}</span>
          </>
        }>
        <Time className="wf-row__time is-lead">{slotStart(next.time_slot)}</Time>
      </BreakCard>
    );
  }
  if (!onShift || !missing.length) return null;
  if (!blocked && !open.length) return <BreakCard tone="soft" title="אין הפסקה קרובה" text="לא נותרו שעות פנויות להיום" />;
  return blocked ? (
    <BreakCard
      icon={Lock}
      tone="soft"
      title="אין הפסקה קרובה"
      text={
        <>
          ההזמנות נסגרו ב־<Time>{BREAK_REGISTRATION_DEADLINE_HOUR}:00</Time>
        </>
      }
    />
  ) : (
    <BreakCard tone="mint" title="אין הפסקה קרובה" text={`אפשר להזמין ${open.map((b) => b.label).join(" או ")}`} />
  );
}

const REQUEST_TONE = { pending: ["warn", "ממתינה"], approved: ["ok", "אושרה"], rejected: ["danger", "נדחתה"] };
const DAYS_AHEAD = 3;

export default function EmployeeHome() {
  const { name } = useMe();
  const { hasModule } = useAgentModules();
  const { now, today, weekStart } = useToday();
  const nextWeek = addDays(weekStart, 7);
  const week = useMyWeek(weekStart);
  const after = useMyWeek(nextWeek);
  const vacations = useVacations();
  const breakDay = useBreakDay(today);
  const window_ = useConstraintsWindow(nextWeek);
  const submissions = useSubmissions(nextWeek);

  if (week.isError || after.isError || breakDay.isError) {
    return (
      <ErrorState
        onRetry={() => {
          week.refetch();
          after.refetch();
          breakDay.refetch();
        }}
      />
    );
  }
  if (week.isPending || after.isPending || breakDay.isPending) return <Skeleton hero />;

  const status = dayStatus({
    name,
    dateStr: today,
    now,
    shifts: week.rows,
    vacations: vacations.rows,
    breaks: breakDay.registrations,
    published: week.published,
  });
  const ahead = [...week.days, ...after.days].filter((d) => d.dateStr > today);
  const nextShift = ahead.find((d) => d.status.shift);
  const upcoming = ahead.slice(0, DAYS_AHEAD);
  const waiting = upcoming.every((d) => d.status.key === "unpublished");

  const mine = breaksOf(breakDay.registrations, name);
  const phase = (r) => slotPhase(r.time_slot, today, now);
  const current = mine.find((r) => phase(r) === "now");
  const next = mine.find((r) => phase(r) === "next");
  const missing = Object.values(BREAKS).filter((b) => !mine.some((r) => r.break_type === b.type));
  const limits = getBreakLimits(breakDay.settings);
  // Kinds of break that still have an hour with room today.
  const open = missing.filter((b) =>
    b.slots.some((slot) => slotPhase(slot, today, now) === "next" && countSlotRegistrations(breakDay.registrations, slot, b.type) < limits[b.type])
  );
  const blocked = isBreakRegistrationBlocked(today, breakDay.settings, now);
  const onShift = Boolean(status.shift) && status.key !== "after";
  const canBook = onShift && !blocked && open.length > 0;

  const submitted = submissions.submitted.includes(name);
  const requests = groupVacationRequests(vacations.rows.filter((v) => v.agent_name === name && v.date >= today));
  const request = requests.find((r) => r.status === "pending") || requests[0];
  const showBreaks = hasModule("breaks");
  const showShifts = hasModule("shifts");

  return (
    <div className="wf-stack wf-ehome">
      <ShiftHero name={name} status={status} now={now} nextShift={nextShift} today={today} mine={showBreaks ? mine : []} />
      <div className="wf-cols">
        <div className="wf-stack">
          {showBreaks && <NextBreak current={current} next={next} missing={missing} open={open} blocked={blocked} onShift={onShift} now={now} />}
          <nav className="wf-actions" aria-label="פעולות מהירות">
            {showBreaks && (
              <Link to="/breaks" className="is-lead">
                <Coffee aria-hidden />
                <span>{current || next ? "ניהול הפסקות" : canBook ? "הזמנת הפסקה" : "ההפסקות שלי"}</span>
              </Link>
            )}
            {showShifts && (
              <Link to="/shifts">
                <CalendarDays aria-hidden />
                <span>המשמרות שלי</span>
              </Link>
            )}
          </nav>
          {showShifts && (
            <section aria-labelledby="wf-week">
              <SectionTitle
                id="wf-week"
                action={
                  <Link to="/shifts" className="wf-link">
                    לכל השבוע <ChevronLeft aria-hidden />
                  </Link>
                }
              >
                השבוע שלי
              </SectionTitle>
              {waiting ? (
                <div className="wf-card wf-row">
                  <IconTile icon={CalendarX2} tone="soft" />
                  <span className="wf-row__text">
                    <strong>הסידור הבא טרם פורסם</strong>
                    <small>המשמרות יופיעו כאן אחרי הפרסום</small>
                  </span>
                </div>
              ) : (
                <ul className="wf-card wf-list wf-dayrows">
                  {upcoming.map((d) => (
                    <DayRow
                      key={d.dateStr}
                      {...d}
                      title={relativeDay(d.dateStr, today) === "מחר" ? `מחר, יום ${dayName(d.dateStr)}` : `יום ${dayName(d.dateStr)}`}
                      tone="blue"
                      to={`/shifts${d.dateStr >= formatDateStr(nextWeek) ? "?week=next" : ""}`}
                    />
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        {showShifts && (
          <section aria-labelledby="wf-requests">
            <SectionTitle id="wf-requests">אילוצים וחופש</SectionTitle>
            <div className="wf-card wf-list">
              <Link to="/shifts?tab=constraints" className="wf-row wf-row--link">
                <IconTile icon={ClipboardList} tone={submitted ? "mint" : window_.closed ? "soft" : "amber"} />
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
                <IconTile icon={Palmtree} tone="blue" />
                <span className="wf-row__text">
                  <strong>בקשות חופש</strong>
                  <small>
                    {request
                      ? `${rangeLabel(request.startDate, request.endDate)} · ${countLabel(request.ids.length, "יום אחד", "ימים")}`
                      : "אין בקשות פתוחות"}
                  </small>
                </span>
                {request ? (
                  <Badge tone={REQUEST_TONE[request.status][0]}>{REQUEST_TONE[request.status][1]}</Badge>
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
