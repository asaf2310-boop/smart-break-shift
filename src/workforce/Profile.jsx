import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, ChevronLeft, ClipboardList, Coffee, Download, LogOut, Palmtree, Repeat2, RotateCcw, ScrollText, UsersRound } from "lucide-react";
import { useAgentModules } from "@/hooks/useAgentModules";
import { useDemoActions, useInstall } from "./AppShell";
import { groupVacationRequests } from "@/lib/vacationRequestGrouping";
import { useBreakDay, useMe, useMyWeek, useTeamStatus, useToday, useVacations } from "./data";
import { STATUS, breaksOf, dayStatus, slotPhase, slotStart } from "./domain";
import { Hero } from "./ManagerUI";
import { Avatar, Badge, Confirm, IconTile, SectionTitle } from "./ui";

const Row = ({ icon, tone = "soft", title, text, to, onClick, danger, className = "" }) => {
  const inner = (
    <>
      <IconTile icon={icon} tone={danger ? "danger" : tone} />
      <span className="wf-row__text">
        <strong>{title}</strong>
        {text && <small>{text}</small>}
      </span>
      <ChevronLeft aria-hidden />
    </>
  );
  return to ? (
    <Link className={`wf-row wf-row--link ${className}`} to={to}>
      {inner}
    </Link>
  ) : (
    <button type="button" className={`wf-row wf-row--link ${className}`} onClick={onClick}>
      {inner}
    </button>
  );
};

/** Who I am, what I am doing now, and my week in three numbers. */
function EmployeeHero({ name, showBreaks, showShifts }) {
  const { now, today, weekStart } = useToday();
  const week = useMyWeek(weekStart);
  const vacations = useVacations();
  const day = useBreakDay(today);
  const ready = !week.isPending && !day.isPending && !week.isError && !day.isError;
  const status = dayStatus({ name, dateStr: today, now, shifts: week.rows, vacations: vacations.rows, breaks: day.registrations, published: week.published });
  const next = breaksOf(day.registrations, name).find((r) => slotPhase(r.time_slot, today, now) === "next");
  const tone = { working: "ok", break: "warn" }[status.key] || "muted";
  const sum = (n) => (ready && week.published ? n : "–");
  return (
    <Hero
      className="wf-mhero--profile"
      label="הפרופיל שלי"
      lead={
        <span className={`wf-me is-${tone}`}>
          <Avatar name={name} size="xl" />
        </span>
      }
      title={name}
      sub="צוות המוקד"
      action={
        ready && (
          <Badge tone={tone} live>
            {STATUS[status.key]?.one || "טרם פורסם"}
          </Badge>
        )
      }
      metrics={[
        ...(showShifts
          ? [
              { key: "shifts", value: sum(week.shifts), label: week.shifts === 1 ? "משמרת השבוע" : "משמרות השבוע" },
              { key: "hours", value: sum(week.hours), label: "שעות השבוע", tone: "mint" },
            ]
          : []),
        ...(showBreaks ? [{ key: "break", value: ready && next ? slotStart(next.time_slot) : "–", label: "ההפסקה הבאה", tone: "amber" }] : []),
      ]}
    />
  );
}

/** The manager, and the three numbers of the team they run. */
function ManagerHero({ name }) {
  const team = useTeamStatus();
  const active = new Set(team.team.names);
  const pending = groupVacationRequests(team.vacations.filter((v) => v.status === "pending" && active.has(v.agent_name))).length;
  const show = (n) => (team.isPending || team.isError ? "–" : n);
  return (
    <Hero
      className="wf-mhero--profile"
      label="הפרופיל שלי"
      lead={
        <span className="wf-me is-plain">
          <Avatar name={name} size="xl" />
        </span>
      }
      title={name}
      sub="ניהול המוקד"
      metrics={[
        { key: "people", value: show(team.people.length), label: "נציגים פעילים" },
        { key: "working", value: show(team.people.filter((p) => p.status.key === "working").length), label: "זמינים עכשיו", tone: "mint" },
        { key: "pending", value: show(pending), label: pending === 1 ? "בקשה לאישור" : "בקשות לאישור", tone: "amber" },
      ]}
    />
  );
}

export default function Profile() {
  const { name, isManager } = useMe();
  const { hasModule } = useAgentModules();
  const actions = useDemoActions();
  const install = useInstall();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="wf-stack wf-profile">
      {isManager ? (
        <ManagerHero name={name} />
      ) : (
        <EmployeeHero name={name} showBreaks={hasModule("breaks")} showShifts={hasModule("shifts")} />
      )}
      <div className="wf-cols">
      <section>
        <SectionTitle>קיצורי דרך</SectionTitle>
        <div className="wf-card wf-list">
          {isManager ? (
            <>
              <Row icon={Coffee} tone="mint" title="ניהול הפסקות" to="/admin" />
              <Row icon={CalendarDays} tone="blue" title="סידור עבודה" to="/admin/shifts" />
              <Row icon={UsersRound} tone="purple" title="ניהול צוות" to="/admin/users" />
              <Row icon={ScrollText} tone="soft" title="יומן ביקורת" text="פעולות מנהל אחרונות" to="/admin/security-audit" />
            </>
          ) : (
            <>
              {hasModule("breaks") && <Row icon={Coffee} tone="mint" title="ההפסקות שלי" to="/breaks" />}
              {hasModule("shifts") && (
                <>
                  <Row icon={ClipboardList} tone="blue" title="הגשת אילוצים" to="/shifts?tab=constraints" />
                  <Row icon={Palmtree} tone="amber" title="בקשות חופש" to="/shifts?tab=timeoff" />
                </>
              )}
            </>
          )}
        </div>
      </section>
      <section>
        <SectionTitle>הגדרות</SectionTitle>
        <div className="wf-card wf-list">
          <Row icon={Repeat2} tone="purple" title={`מעבר לתצוגת ${actions.otherRole}`} text="הנתונים נשמרים במעבר בין התפקידים" onClick={actions.switchRole} />
          {install.available && <Row icon={Download} title="הוספה למסך הבית" onClick={install.install} />}
          <Row icon={RotateCcw} title="איפוס נתוני הדמו" danger className="is-danger" onClick={() => setConfirm(true)} />
          <Row icon={LogOut} title="יציאה" onClick={actions.logout} />
        </div>
      </section>
      </div>
      {install.sheet}
      <Confirm
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          actions.reset();
        }}
        title="לאפס את נתוני הדמו?"
        confirmLabel="איפוס הדמו"
        danger
      >
        <p>ההזמנות, הבקשות והשיבוצים שיצרתם יימחקו, והדמו יחזור לנתוני הפתיחה.</p>
      </Confirm>
    </div>
  );
}
