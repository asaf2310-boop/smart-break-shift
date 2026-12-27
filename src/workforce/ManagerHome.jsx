import { Link } from "react-router-dom";
import { addDays } from "date-fns";
import { CalendarCheck2, CalendarClock, CalendarDays, CheckCircle2, ChevronLeft, ClipboardList, Coffee, LogOut, Palmtree } from "lucide-react";
import { groupVacationRequests } from "@/lib/vacationRequestGrouping";
import { useConstraintsWindow, useMe, useNow, useSubmissions, useTeamStatus, useWeekShifts } from "./data";
import {
  BREAKS,
  STATUS,
  clockLabel,
  countLabel,
  deadlineLabel,
  durationLabel,
  firstName,
  greeting,
  longDate,
  nowMinutes,
  rangeLabel,
  slotEnd,
  slotPhase,
  slotStart,
  sortBySlot,
  toMinutes,
  weekRange,
} from "./domain";
import { Avatar, EmptyState, ErrorState, IconTile, SectionTitle, Segments, Skeleton, Time } from "./ui";

/** Minutes and seconds left of a running break. Ticks every second, so it is mounted only then. */
function BreakClock({ slot, className }) {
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

export function OnBreakList({ people }) {
  return (
    <ul className="wf-card wf-list">
      {people.map(({ name, status }) => (
        <li key={name}>
          <Link className="wf-row wf-row--link" to={`/admin?type=${status.current.break_type}&slot=${status.current.time_slot}`}>
            <Avatar name={name} />
            <span className="wf-row__text">
              <strong>{name}</strong>
              <small>
                {BREAKS[status.current.break_type].label} · חזרה ב־<Time>{slotEnd(status.current.time_slot)}</Time>
              </small>
            </span>
            <BreakClock slot={status.current.time_slot} className="wf-timeleft" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function ManagerHome() {
  const { name } = useMe();
  const data = useTeamStatus();
  const { now, today, weekStart, people, vacations, breakDay } = data;
  const nextWeek = addDays(weekStart, 7);
  const nextShifts = useWeekShifts(nextWeek);
  const submissions = useSubmissions(nextWeek);
  const win = useConstraintsWindow(nextWeek);

  if (data.isError) return <ErrorState onRetry={data.refetch} />;
  if (data.isPending || nextShifts.isPending) return <Skeleton hero rows={4} />;

  const count = (key) => people.filter((p) => p.status.key === key).length;
  const groups = [
    ...["working", "break", "vacation", "before", "after", "off"].map((key) => ({ key, count: count(key), ...STATUS[key] })),
    { key: "unpublished", count: count("unpublished"), label: "ללא סידור", color: STATUS.off.color, hollow: true },
  ];
  // The three figures a shift lead asks for first; any other state follows only when someone is in it.
  const lead = groups.slice(0, 3);
  const rest = groups.slice(3).filter((g) => g.count > 0);

  const active = new Set(data.team.names);
  const pending = groupVacationRequests(vacations.filter((v) => v.status === "pending" && active.has(v.agent_name)));
  const published = nextShifts.rows.length > 0;
  const tasks = [
    submissions.missing.length > 0 &&
      !published && {
        to: "/admin/shifts?tab=constraints",
        icon: ClipboardList,
        tone: "blue",
        title: countLabel(submissions.missing.length, "נציג אחד טרם הגיש אילוצים", "נציגים טרם הגישו אילוצים"),
        text: win.closed ? "ההגשה נסגרה" : win.overrideOpen ? "ההגשה פתוחה" : `עד ${deadlineLabel(win.deadline)}`,
      },
    !published && {
      to: "/admin/shifts?tab=next",
      icon: CalendarClock,
      tone: "blue",
      title: "הסידור לשבוע הבא לא פורסם",
      text: weekRange(nextWeek),
    },
  ].filter(Boolean);

  const onBreak = people
    .filter((p) => p.status.key === "break")
    .sort((a, b) => slotEnd(a.status.current.time_slot).localeCompare(slotEnd(b.status.current.time_slot)));
  const present = new Set(people.filter((p) => p.status.shift).map((p) => p.name));
  const nextBreaks = sortBySlot(
    breakDay.registrations.filter((r) => present.has(r.agent_name) && slotPhase(r.time_slot, today, now) === "next")
  );
  const nextSlot = nextBreaks[0]?.time_slot;
  const together = nextBreaks.filter((r) => r.time_slot === nextSlot);
  const ending = people
    .filter((p) => p.status.key === "working" || p.status.key === "break")
    .sort((a, b) => a.status.shift.end.localeCompare(b.status.shift.end));
  const firstEnd = ending[0]?.status.shift.end;
  const nextOff = groupVacationRequests(
    vacations.filter((v) => v.status === "approved" && v.date > today && active.has(v.agent_name))
  ).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const events = [
    nextSlot && {
      key: "break",
      icon: Coffee,
      time: slotStart(nextSlot),
      title: `יציאה ל${BREAKS[together[0].break_type].label}`,
      text: together.map((r) => firstName(r.agent_name)).join(", "),
      to: `/admin?type=${together[0].break_type}&slot=${nextSlot}`,
    },
    firstEnd && {
      key: "end",
      icon: LogOut,
      time: firstEnd,
      title: "סיום משמרת",
      text: countLabel(ending.filter((p) => p.status.shift.end === firstEnd).length, "נציג אחד", "נציגים"),
      to: "/admin/shifts",
    },
    nextOff && {
      key: "off",
      icon: Palmtree,
      title: `חופשה: ${nextOff.agentName}`,
      text: rangeLabel(nextOff.startDate, nextOff.endDate),
      to: "/admin/shifts?tab=timeoff",
    },
  ].filter(Boolean);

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
          <section className="wf-ink wf-hero" aria-label="מצב הצוות עכשיו">
            <div className="wf-hero__head">
              <h2>מצב המוקד</h2>
              <span>{countLabel(people.length, "נציג אחד בצוות", "נציגים בצוות")}</span>
            </div>
            <div className="wf-legend wf-stats">
              {lead.map((g) => (
                <Link key={g.key} to={`/admin/users?status=${g.key}`}>
                  <b>{g.count}</b>
                  <span>
                    <i style={{ "--c": g.color }} aria-hidden="true" />
                    {g.label}
                  </span>
                </Link>
              ))}
            </div>
            <Segments
              groups={groups}
              label={groups
                .filter((g) => g.count > 0)
                .map((g) => `${g.label} ${g.count}`)
                .join(", ")}
            />
            {rest.length > 0 && (
              <div className="wf-legend wf-stats--rest">
                {rest.map((g) => (
                  <Link key={g.key} to={`/admin/users?status=${g.key}`}>
                    <i className={g.hollow ? "is-hollow" : undefined} style={{ "--c": g.color }} aria-hidden="true" />
                    <span>{g.label}</span>
                    <b>{g.count}</b>
                  </Link>
                ))}
              </div>
            )}
          </section>
          {pending.length > 0 && (
            <Link className="wf-card wf-row wf-row--link" to="/admin/shifts?tab=timeoff">
              <IconTile icon={Palmtree} tone="amber" />
              <span className="wf-row__text">
                <strong>{countLabel(pending.length, "בקשת חופש אחת לאישור", "בקשות חופש לאישור")}</strong>
                <small>{pending.map((g) => firstName(g.agentName)).slice(0, 3).join(", ")}</small>
              </span>
              <ChevronLeft aria-hidden />
            </Link>
          )}
          <nav className="wf-actions" aria-label="פעולות מהירות">
            <Link to="/admin" className="is-lead">
              <Coffee aria-hidden />
              <span>ניהול הפסקות</span>
            </Link>
            <Link to="/admin/shifts">
              <CalendarDays aria-hidden />
              <span>סידור עבודה</span>
            </Link>
          </nav>
          <section aria-labelledby="wf-onbreak">
            <SectionTitle id="wf-onbreak" action={<Link to="/admin">לכל ההפסקות</Link>}>
              בהפסקה עכשיו
            </SectionTitle>
            {onBreak.length ? (
              <OnBreakList people={onBreak} />
            ) : (
              <div className="wf-card wf-row">
                <IconTile icon={Coffee} tone="soft" />
                <span className="wf-row__text">
                  <strong>אף אחד לא בהפסקה כרגע</strong>
                </span>
              </div>
            )}
          </section>
        </div>
        <div className="wf-stack">
          <section aria-labelledby="wf-tasks">
            <SectionTitle id="wf-tasks">לקראת השבוע הבא</SectionTitle>
            <div className="wf-card wf-list">
              {tasks.length ? (
                tasks.map((t) => (
                  <Link key={t.to} to={t.to} className="wf-row wf-row--link">
                    <IconTile icon={t.icon} tone={t.tone} />
                    <span className="wf-row__text">
                      <strong>{t.title}</strong>
                      <small>{t.text}</small>
                    </span>
                    <ChevronLeft aria-hidden />
                  </Link>
                ))
              ) : (
                <EmptyState icon={CheckCircle2} title="השבוע הבא מוכן" />
              )}
            </div>
          </section>
          <section aria-labelledby="wf-events">
            <SectionTitle id="wf-events">בהמשך</SectionTitle>
            <div className="wf-card wf-list">
              {events.length ? (
                events.map((e) => (
                  <Link key={e.key} to={e.to} className="wf-row wf-row--link">
                    <IconTile icon={e.icon} tone="soft" />
                    <span className="wf-row__text">
                      <strong>{e.title}</strong>
                      <small>{e.text}</small>
                    </span>
                    {e.time ? <Time className="wf-row__time">{e.time}</Time> : <ChevronLeft aria-hidden />}
                  </Link>
                ))
              ) : (
                <EmptyState icon={CalendarCheck2} title="אין אירועים נוספים להיום" />
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
