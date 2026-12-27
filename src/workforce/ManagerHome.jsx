import { Link } from "react-router-dom";
import { addDays } from "date-fns";
import { CalendarCheck2, CalendarClock, CalendarDays, CheckCircle2, ChevronLeft, ClipboardList, Coffee, LogOut, Palmtree, UsersRound } from "lucide-react";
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
import { Avatar, Badge, Donut, EmptyState, ErrorState, IconTile, SectionTitle, Skeleton, Time, Waves } from "./ui";

export function TimeLeft({ slot }) {
  const now = useNow(1);
  const seconds = Math.max(0, Math.ceil((toMinutes(slotEnd(slot)) - nowMinutes(now)) * 60));
  return (
    <span className="wf-timeleft" role="timer" aria-label={`נותרו ${durationLabel(seconds / 60)}`}>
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
            <TimeLeft slot={status.current.time_slot} />
            <ChevronLeft aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

const ACTIONS = [
  { to: "/admin", label: "ניהול הפסקות", icon: Coffee, tone: "blue" },
  { to: "/admin/shifts", label: "סידור עבודה", icon: CalendarDays, tone: "violet" },
  { to: "/admin/users", label: "ניהול צוות", icon: UsersRound, tone: "teal" },
  { to: "/admin/shifts?tab=timeoff", label: "אישור בקשות", icon: Palmtree, tone: "amber" },
];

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
  const keys = ["working", "break", "before", "after", "vacation", "off"];
  const segments = keys.map((key) => ({ key, count: count(key), label: STATUS[key].label, color: STATUS[key].color }));
  const unpublished = count("unpublished");
  if (unpublished) segments.push({ key: "unpublished", count: unpublished, label: "ללא סידור", color: "#625d9e" });

  const active = new Set(data.team.names);
  const pending = groupVacationRequests(vacations.filter((v) => v.status === "pending" && active.has(v.agent_name)));
  const published = nextShifts.rows.length > 0;
  const tasks = [
    pending.length && {
      to: "/admin/shifts?tab=timeoff",
      icon: Palmtree,
      tone: "warn",
      title: countLabel(pending.length, "בקשת חופש אחת לאישור", "בקשות חופש לאישור"),
      text: pending.map((g) => firstName(g.agentName)).slice(0, 3).join(", "),
      count: pending.length,
    },
    submissions.missing.length > 0 &&
      !published && {
        to: "/admin/shifts?tab=constraints",
        icon: ClipboardList,
        tone: "violet-soft",
        title: countLabel(submissions.missing.length, "נציג אחד טרם הגיש אילוצים", "נציגים טרם הגישו אילוצים"),
        text: win.closed ? "ההגשה נסגרה" : win.overrideOpen ? "ההגשה פתוחה" : `עד ${deadlineLabel(win.deadline)}`,
        count: submissions.missing.length,
      },
    !published && {
      to: "/admin/shifts?tab=next",
      icon: CalendarClock,
      tone: "cyan-soft",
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
        <div className="wf-stack">
          <section className="wf-hero wf-hero--team" aria-label="מצב הצוות עכשיו">
            <Waves />
            <Donut segments={segments} total={people.length} caption="נציגים בצוות" />
            <ul className="wf-legend">
              {segments
                .filter((s) => s.count > 0 || s.key === "working" || s.key === "break")
                .map((s) => (
                  <li key={s.key}>
                    <Link to={`/admin/users?status=${s.key}`}>
                      <i style={{ background: s.color }} aria-hidden="true" />
                      <span>{s.label}</span>
                      <b>{s.count}</b>
                      <ChevronLeft aria-hidden />
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
          <nav className="wf-actions" aria-label="פעולות מהירות">
            {ACTIONS.map(({ to, label, icon, tone }) => (
              <Link key={to} to={to} className={`is-${tone}`}>
                <IconTile icon={icon} tone={`${tone}-soft`} />
                <span>{label}</span>
              </Link>
            ))}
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
            <SectionTitle id="wf-tasks">ממתין לטיפול</SectionTitle>
            <div className="wf-card wf-list">
              {tasks.length ? (
                tasks.map((t) => (
                  <Link key={t.to} to={t.to} className="wf-row wf-row--link">
                    <IconTile icon={t.icon} tone={t.tone} />
                    <span className="wf-row__text">
                      <strong>{t.title}</strong>
                      <small>{t.text}</small>
                    </span>
                    {t.count ? <Badge tone="violet">{t.count}</Badge> : null}
                    <ChevronLeft aria-hidden />
                  </Link>
                ))
              ) : (
                <EmptyState icon={CheckCircle2} title="הכול מטופל" />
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
