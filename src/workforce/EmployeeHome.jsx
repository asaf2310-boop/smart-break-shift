import { Link } from "react-router-dom";
import { addDays } from "date-fns";
import { CalendarDays, CalendarX2, ChevronLeft, ClipboardList, Coffee, Palmtree } from "lucide-react";
import { formatDateStr } from "@/constants/scheduling";
import { useAgentModules } from "@/hooks/useAgentModules";
import { useBreakDay, useConstraintsWindow, useMe, useNow, useSubmissions, useToday, useVacations, useWeekShifts } from "./data";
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
import { groupVacationRequests } from "@/lib/vacationRequestGrouping";
import { Badge, DateTile, ErrorState, IconTile, SectionTitle, ShiftTimeline, Skeleton, Time } from "./ui";

/** Minutes and seconds left of a running break. Ticks every second, so it is mounted only then. */
export function BreakClock({ slot, className }) {
  const now = useNow(1);
  const seconds = Math.max(0, Math.ceil((toMinutes(slotEnd(slot)) - nowMinutes(now)) * 60));
  return (
    <span role="timer" aria-label={`נותרו ${durationLabel(seconds / 60)}`} className={className}>
      <Time>
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </Time>
    </span>
  );
}

const DAY_OFF = {
  vacation: ["יום חופשה", "נהנים מהחופש"],
  unpublished: ["הסידור עוד לא פורסם", "נעדכן כאן כשהמשמרות יתפרסמו"],
  off: ["יום חופשי", "אין לכם משמרת היום"],
};

function NextShift({ next, today }) {
  if (!next) return null;
  return (
    <p className="wf-hero__foot wf-hero__foot--line">
      <span>המשמרת הבאה</span>
      <b>
        {relativeDay(next.date, today)}, <Time>{next.info.start}</Time>
      </b>
    </p>
  );
}

function ShiftHero({ status, now, nextShift, today, mine }) {
  const { key, shift, current } = status;
  if (!shift) {
    const [title, sub] = DAY_OFF[key];
    return (
      <section className="wf-ink wf-hero" aria-label="המשמרת שלי היום">
        <div>
          <h2 className="wf-hero__title">{status.weekend ? "סוף שבוע נעים" : title}</h2>
          <p className="wf-hero__sub">{sub}</p>
        </div>
        <NextShift next={nextShift} today={today} />
      </section>
    );
  }
  const t = nowMinutes(now);
  const start = toMinutes(shift.start);
  const end = toMinutes(shift.end);
  const badge = {
    working: ["ok", "במשמרת"],
    break: ["warn", current && `בהפסקה עד ${slotEnd(current.time_slot)}`],
    before: ["muted", "מתחילה בקרוב"],
    after: ["muted", "הסתיימה"],
  }[key];
  const summary = {
    working: `נותרו ${durationLabel(end - t)} לסיום`,
    before: `מתחילה בעוד ${durationLabel(start - t)}`,
    after: "סיימתם להיום",
  }[key];
  return (
    <section className="wf-ink wf-hero" aria-label="המשמרת שלי היום">
      <div className="wf-hero__head">
        <h2>{shift.label}</h2>
        <Badge tone={badge[0]} live={key === "working" || key === "break"}>
          {badge[1]}
        </Badge>
      </div>
      <p className="wf-span">
        <Time>{shift.start}</Time>
        <i aria-hidden="true" />
        <span className="sr-only">עד</span>
        <Time>{shift.end}</Time>
      </p>
      <ShiftTimeline
        start={start}
        end={end}
        now={t}
        breaks={mine.map((r) => ({ start: toMinutes(slotStart(r.time_slot)), end: toMinutes(slotEnd(r.time_slot)) }))}
        label={`ציר המשמרת: עברו ${Math.round(Math.min(1, Math.max(0, (t - start) / (end - start))) * 100)} אחוז${
          mine.length ? `. הפסקות: ${mine.map((r) => slotStart(r.time_slot)).join(", ")}` : ""
        }`}
      />
      <div className="wf-hero__foot">
        {key === "break" ? (
          <span>
            נותרו <BreakClock slot={current.time_slot} /> לסיום ההפסקה
          </span>
        ) : (
          <span>{summary}</span>
        )}
        <span>
          עכשיו <Time>{clockLabel(now)}</Time>
        </span>
      </div>
      {key === "after" && <NextShift next={nextShift} today={today} />}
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
        <IconTile icon={Coffee} tone="mint" />
        <span className="wf-row__text">
          <strong>ההפסקה הבאה</strong>
          <small>
            {BREAKS[next.break_type].label} · בעוד {durationLabel(wait)}
          </small>
        </span>
        <Time className="wf-row__time is-lead">{slotStart(next.time_slot)}</Time>
        <ChevronLeft aria-hidden />
      </Link>
    );
  }
  if (!onShift) return null;
  const missing = Object.values(BREAKS).filter((b) => !mine.some((r) => r.break_type === b.type));
  if (!missing.length) return null;
  return (
    <Link className="wf-card wf-row wf-row--link" to="/breaks">
      <IconTile icon={Coffee} tone="mint" />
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
        <div className="wf-stack wf-stack--home">
          <ShiftHero status={status} now={now} nextShift={upcoming[0]} today={today} mine={showBreaks ? mine : []} />
          {showBreaks && <NextBreak mine={mine} today={today} now={now} status={status} />}
          <nav className="wf-actions" aria-label="פעולות מהירות">
            {showBreaks && (
              <Link to="/breaks" className="is-lead">
                <Coffee aria-hidden />
                <span>הזמנת הפסקה</span>
              </Link>
            )}
            {showShifts && (
              <Link to="/shifts">
                <CalendarDays aria-hidden />
                <span>המשמרות שלי</span>
              </Link>
            )}
          </nav>
        </div>

        {showShifts && (
          <section aria-labelledby="wf-week">
            <SectionTitle id="wf-week" action={<Link to="/shifts">לכל השבוע</Link>}>
              השבוע שלי
            </SectionTitle>
            <div className="wf-card wf-list">
              {upcoming.slice(0, 2).map((r) => (
                <Link key={r.id} to={`/shifts${r.date > formatDateStr(addDays(weekStart, 6)) ? "?week=next" : ""}`} className="wf-row wf-row--link">
                  <DateTile date={r.date} />
                  <span className="wf-row__text">
                    <strong>{r.date === tomorrow ? `מחר, יום ${dayName(r.date)}` : `יום ${dayName(r.date)}`}</strong>
                    <small>{r.info.label}</small>
                  </span>
                  <Time className="wf-row__time">
                    {r.info.start} – {r.info.end}
                  </Time>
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
