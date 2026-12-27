import { useCallback, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { addDays } from "date-fns";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { recordAudit } from "./auditLog";
import { AlertTriangle, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Palmtree, X } from "lucide-react";
import { dataClient } from "@/api/client";
import { cn } from "@/lib/utils";
import {
  formatDateStr,
  getConstraintsDeadline,
  getConstraintsSubmissionWeekStart,
  getIsraelDateStr,
  getWeekDays,
  isAgentOnApprovedVacation,
  zonedDateTimeToUtc,
} from "@/constants/scheduling";
import { groupVacationRequests, enumerateDateStrs } from "@/lib/vacationRequestGrouping";
import { useConfirmations, useConstraintsWindow, useSubmissions, useTeam, useToday, useUnavailabilities, useVacations, useWeekShifts } from "./data";
import { SHIFTS, clockLabel, countLabel, dayName, deadlineLabel, numericDate, rangeLabel, shiftInfo, weekRange, weekRangeYear } from "./domain";
import { ManagerHero } from "./ManagerUI";
import ScheduleEditor, { weekAt } from "./ScheduleEditor";
import { Avatar, Badge, Button, Confirm, EmptyState, ErrorState, Notice, SectionTitle, Segmented, Segments, Sheet, Skeleton, Switch, toast } from "./ui";

const failed = () => toast("לא הצלחנו לשמור. נסו שוב", { tone: "danger" });

/* ── Constraints overview ───────────────────────────────── */

function DeadlineSheet({ open, onClose, weekStart, win }) {
  const { now } = useToday();
  const queryClient = useQueryClient();
  const submission = getConstraintsSubmissionWeekStart(weekStart);
  const regular = getConstraintsDeadline(submission);
  const current = win.settings?.deadline_extended_until ? win.deadline : null;
  const [manual, setManual] = useState(win.overrideOpen);
  const [day, setDay] = useState(current ? getIsraelDateStr(current) : null);
  const [hour, setHour] = useState(current ? Number(clockLabel(current).slice(0, 2)) : 16);
  // An extension only counts when it is later than the regular Wednesday 16:00.
  const days = [3, 4, 5, 6].map((i) => formatDateStr(addDays(submission, i)));
  const valid = (d, h) => {
    const at = zonedDateTimeToUtc(d, h);
    return at > regular && at > now;
  };
  const hours = [...new Set([12, 16, 20, hour])].sort((a, b) => a - b);
  const extended = day && valid(day, hour) ? zonedDateTimeToUtc(day, hour) : null;
  const save = useMutation({
    mutationFn: () => {
      const payload = { submission_override_open: manual, deadline_extended_until: extended ? extended.toISOString() : null };
      const Entity = dataClient.entities.ConstraintsWeekSettings;
      return win.settings ? Entity.update(win.settings.id, payload) : Entity.create({ ...payload, week_start: formatDateStr(weekStart) });
    },
    onSuccess: () => {
      toast("מועד ההגשה עודכן");
      onClose();
    },
    onError: failed,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["constraints-week-settings"] }),
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="מועד הגשת אילוצים"
      description={`לשבוע ${weekRange(weekStart)} · מועד רגיל: ${deadlineLabel(regular)}`}
      footer={
        <Button busy={save.isPending} onClick={() => save.mutate()}>
          שמירה
        </Button>
      }
    >
      <div className="wf-card wf-list">
        <Switch label="הגשה פתוחה ללא הגבלה" hint="גם אחרי מועד ההגשה" checked={manual} onChange={setManual} />
      </div>
      {!manual && (
        <>
          <h3 className="wf-sheet__label">הארכת המועד</h3>
          <div className="wf-pills" role="group" aria-label="יום">
            <button type="button" aria-pressed={!day} onClick={() => setDay(null)}>
              מועד רגיל
            </button>
            {days.map((d) => (
              <button key={d} type="button" aria-pressed={day === d} disabled={!hours.some((h) => valid(d, h))} onClick={() => {
                setDay(d);
                if (!valid(d, hour)) setHour(hours.find((h) => valid(d, h)));
              }}>
                {dayName(d)} {numericDate(d)}
              </button>
            ))}
          </div>
          {day && (
            <div className="wf-pills" role="group" aria-label="שעה">
              {hours.map((h) => (
                <button key={h} type="button" aria-pressed={hour === h} disabled={!valid(day, h)} onClick={() => setHour(h)}>
                  {h}:00
                </button>
              ))}
            </div>
          )}
          <Notice tone="info" icon={Clock}>
            ההגשה תיסגר ב{deadlineLabel(extended || regular)}
          </Notice>
        </>
      )}
    </Sheet>
  );
}

function ConstraintsOverview({ weekStart }) {
  const start = weekAt(weekStart, 1);
  const submissions = useSubmissions(start);
  const rows = useUnavailabilities(start);
  const vacations = useVacations();
  const confirmations = useConfirmations(start);
  const win = useConstraintsWindow(start);
  const [filter, setFilter] = useState("all");
  const [deadline, setDeadline] = useState(false);
  if (rows.isError || confirmations.isError) return <ErrorState onRetry={rows.refetch} />;
  if (submissions.isPending || win.isPending) return <Skeleton hero rows={5} />;

  const { submitted, missing, total } = submissions;
  const days = getWeekDays(start).map(formatDateStr);
  const shown = filter === "missing" ? missing : filter === "submitted" ? submitted : [...missing, ...submitted];
  const cellFor = (name, d) => {
    if (isAgentOnApprovedVacation(name, d, vacations.rows)) return { text: "חופשה", tone: "vacation" };
    const mine = rows.rows.filter((r) => r.agent_name === name && r.date === d);
    if (!mine.length) return { text: "זמין", tone: "yes" };
    if (mine.some((r) => r.reason === "vacation")) return { text: "חופש", tone: "vacation" };
    if (mine.length > 1) return { text: "לא זמין", tone: "no" };
    return { text: `ללא ${SHIFTS[mine[0].shift_type].short}`, tone: "part" };
  };
  return (
    <>
      <section className="wf-card wf-summary" aria-label="הגשת אילוצים">
        <h2>
          {submitted.length} מתוך {total} נציגים הגישו אילוצים
        </h2>
        <Segments
          light
          groups={[
            { key: "in", count: submitted.length, color: "#1fae8d" },
            { key: "out", count: missing.length, color: "#d5dce6" },
          ]}
          label={`הגישו ${submitted.length}, טרם הגישו ${missing.length}`}
        />
        <div className="wf-summary__foot">
          <span>
            {weekRange(start)} · {win.overrideOpen ? "פתוח ללא הגבלה" : win.closed ? "ההגשה נסגרה" : `פתוח עד ${deadlineLabel(win.deadline)}`}
          </span>
          <button type="button" className="wf-link" onClick={() => setDeadline(true)}>
            שינוי המועד
          </button>
        </div>
      </section>
      <Segmented
        line
        label="סינון"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: "כולם" },
          { value: "missing", label: `טרם הגישו (${missing.length})` },
          { value: "submitted", label: `הגישו (${submitted.length})` },
        ]}
      />
      {shown.length ? (
        <ul className="wf-card wf-list">
          {shown.map((name) => {
            const done = submitted.includes(name);
            const notes = rows.rows
              .filter((r) => r.agent_name === name && r.note)
              .sort((a, b) => a.date.localeCompare(b.date) || b.shift_type.localeCompare(a.shift_type));
            return (
              <li key={name} className="wf-weekrow">
                <div className="wf-row">
                  <Avatar name={name} />
                  <span className="wf-row__text">
                    <strong>{name}</strong>
                  </span>
                  <Badge tone={done ? "ok" : "warn"} icon={done ? Check : Clock}>
                    {done ? "הוגש" : "טרם הוגש"}
                  </Badge>
                </div>
                {done && (
                  <ol className="wf-weekchips">
                    {days.map((d) => {
                      const c = cellFor(name, d);
                      return (
                        <li key={d} className={`is-${c.tone}`}>
                          <small>{dayName(d)}</small>
                          <span>{c.text}</span>
                        </li>
                      );
                    })}
                  </ol>
                )}
                {notes.length > 0 && (
                  <ul className="wf-notes">
                    {notes.map((r) => (
                      <li key={r.id}>
                        <b>
                          {dayName(r.date)}, {shiftInfo(r.shift_type, r.date).short}
                        </b>{" "}
                        {r.note}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="wf-card">
          <EmptyState icon={Check} title={filter === "missing" ? "כולם הגישו" : "אין נציגים להצגה"} />
        </div>
      )}
      {deadline && <DeadlineSheet open onClose={() => setDeadline(false)} weekStart={start} win={win} />}
    </>
  );
}

/* ── Time-off queue ─────────────────────────────────────── */

const DECIDED = { approved: ["ok", "אושרה", Check], rejected: ["danger", "נדחתה", X] };

function TimeOffQueue({ weekStart }) {
  const { today } = useToday();
  const queryClient = useQueryClient();
  const vacations = useVacations();
  const team = useTeam();
  const thisWeek = useWeekShifts(weekStart);
  const nextWeek = useWeekShifts(weekAt(weekStart, 1));
  const [rejecting, setRejecting] = useState(null);
  const decide = useMutation({
    mutationFn: ({ group, status }) =>
      Promise.all(group.ids.map((id) => dataClient.entities.VacationRequest.update(id, { status }))),
    onSuccess: (_, { group, status }) => {
      const range = rangeLabel(group.startDate, group.endDate);
      recordAudit("admin_update_vacation_request", group.agentName, `${status === "approved" ? "אושרה" : "נדחתה"} · ${range}`);
      toast(status === "approved" ? "החופש אושר" : "הבקשה נדחתה", { description: `${group.agentName} · ${range}` });
    },
    onError: failed,
    onSettled: () => {
      setRejecting(null);
      queryClient.invalidateQueries({ queryKey: ["vacation-requests"] });
    },
  });
  if (vacations.isError) return <ErrorState onRetry={vacations.refetch} />;
  if (vacations.isPending || team.isPending || thisWeek.isPending || nextWeek.isPending) return <Skeleton />;

  const members = new Set(team.members.map((m) => m.name));
  const groups = groupVacationRequests(vacations.rows.filter((v) => members.has(v.agent_name)));
  const pending = groups.filter((g) => g.status === "pending").sort((a, b) => a.startDate.localeCompare(b.startDate));
  const decided = groups.filter((g) => g.status !== "pending").sort((a, b) => b.endDate.localeCompare(a.endDate));
  const shifts = [...thisWeek.rows, ...nextWeek.rows];

  const checks = (g) => {
    const dates = new Set(enumerateDateStrs(g.startDate, g.endDate));
    const booked = shifts.filter((r) => r.agent_name === g.agentName && dates.has(r.date));
    const others = [
      ...new Set(vacations.rows.filter((v) => v.agent_name !== g.agentName && v.status === "approved" && dates.has(v.date)).map((v) => v.agent_name)),
    ];
    return { booked, others };
  };

  return (
    <>
      <section>
        <SectionTitle>{pending.length ? `ממתינות לאישור (${pending.length})` : "ממתינות לאישור"}</SectionTitle>
        {pending.length ? (
          <ul className="wf-people-grid">
            {pending.map((g) => {
              const { booked, others } = checks(g);
              const busy = decide.isPending && decide.variables.group.ids[0] === g.ids[0];
              return (
                <li key={g.ids[0]} className="wf-card wf-personcard">
                  <div className="wf-row">
                    <Avatar name={g.agentName} />
                    <span className="wf-row__text">
                      <strong>{g.agentName}</strong>
                      <small>{countLabel(g.ids.length, "יום אחד", "ימים")}</small>
                    </span>
                    <Badge tone="info">
                      {rangeLabel(g.startDate, g.endDate)}
                    </Badge>
                  </div>
                  {g.note && <p className="wf-personcard__note">״{g.note}״</p>}
                  {booked.length > 0 && (
                    <Notice tone="warn" icon={AlertTriangle}>
                      כבר בסידור שפורסם: {booked.map((r) => `יום ${dayName(r.date)}`).join(", ")}
                    </Notice>
                  )}
                  {others.length > 0 && (
                    <Notice tone="warn" icon={Palmtree}>
                      בחופשה באותם ימים: {others.join(", ")}
                    </Notice>
                  )}
                  {!booked.length && !others.length && (
                    <p className="wf-clear">
                      <Check aria-hidden /> אין התנגשויות
                    </p>
                  )}
                  <div className="wf-personcard__actions">
                    <Button icon={Check} busy={busy && decide.variables.status === "approved"} disabled={decide.isPending} onClick={() => decide.mutate({ group: g, status: "approved" })} aria-label={`אישור החופש של ${g.agentName}`}>
                      אישור
                    </Button>
                    <Button variant="outline" icon={X} disabled={decide.isPending} onClick={() => setRejecting(g)} aria-label={`דחיית החופש של ${g.agentName}`}>
                      דחייה
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="wf-card">
            <EmptyState icon={Check} title="אין בקשות שממתינות" />
          </div>
        )}
      </section>
      {decided.length > 0 && (
        <section>
          <SectionTitle>טופלו</SectionTitle>
          <ul className="wf-card wf-list">
            {decided.map((g) => {
              const [tone, label, icon] = DECIDED[g.status];
              return (
                <li key={g.ids[0]} className={cn("wf-row", g.endDate < today && "is-past")}>
                  <Avatar name={g.agentName} size="sm" />
                  <span className="wf-row__text">
                    <strong>{g.agentName}</strong>
                    <small>
                      {rangeLabel(g.startDate, g.endDate)}
                      {g.note && ` · ${g.note}`}
                    </small>
                  </span>
                  <Badge tone={tone} icon={icon}>
                    {label}
                  </Badge>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <Confirm
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        onConfirm={() => decide.mutate({ group: rejecting, status: "rejected" })}
        busy={decide.isPending}
        title="לדחות את הבקשה?"
        confirmLabel="דחיית הבקשה"
        danger
      >
        {rejecting && (
          <p>
            {rejecting.agentName} · {rangeLabel(rejecting.startDate, rejecting.endDate)}
          </p>
        )}
      </Confirm>
    </>
  );
}

/* ── Page ───────────────────────────────────────────────── */

export default function ManagerShifts() {
  const { weekStart } = useToday();
  const [params, setParams] = useSearchParams();
  const vacations = useVacations();
  const team = useTeam();
  const raw = params.get("tab");
  const tab = ["next", "constraints", "timeoff"].includes(raw) ? raw : "current";
  const extra = Number.parseInt(params.get("week") || "", 10);
  // Other weeks stay reachable with the arrows, as in the existing screen.
  const offset = tab === "next" ? 1 : Number.isFinite(extra) ? Math.max(-26, Math.min(26, extra)) : 0;
  const schedule = tab === "current" || tab === "next";
  const go = (n) => setParams(n === 0 ? {} : n === 1 ? { tab: "next" } : { week: String(n) }, { replace: true });
  const members = new Set(team.members.map((m) => m.name));
  const pending = groupVacationRequests(vacations.rows.filter((v) => v.status === "pending" && members.has(v.agent_name))).length;
  // Constraints are collected for the coming week.
  const start = weekAt(weekStart, tab === "constraints" ? 1 : offset);
  const from = formatDateStr(start);
  const week = useWeekShifts(start);
  // While a draft is open the panel counts what the editor shows.
  const [edited, setEdited] = useState(null);
  const onCount = useCallback((counts) => setEdited(counts), []);
  const counts =
    schedule && edited?.from === from
      ? edited
      : { total: week.rows.length, agents: new Set(week.rows.map((r) => r.agent_name)).size };
  const loading = week.isPending || vacations.isPending || team.isPending;

  return (
    <div className="wf-stack">
      <ManagerHero
        title="סידור עבודה"
        label="סיכום הסידור"
        sub={
          <>
            <CalendarDays aria-hidden />
            <span aria-live="polite">{weekRangeYear(start)}</span>
          </>
        }
        action={schedule && (
          <div className="wf-glass wf-glass--pair" role="group" aria-label="מעבר בין שבועות">
            <button type="button" onClick={() => go(offset - 1)} aria-label="השבוע הקודם">
              <ChevronRight aria-hidden />
            </button>
            <button type="button" onClick={() => go(offset + 1)} aria-label="השבוע הבא">
              <ChevronLeft aria-hidden />
            </button>
          </div>
        )}
        metrics={[
          { key: "shifts", value: loading ? "–" : counts.total, label: "משמרות" },
          { key: "agents", value: loading ? "–" : counts.agents, label: "נציגים", tone: "mint" },
          { key: "timeoff", value: loading ? "–" : pending, label: "בקשות חופש", tone: "amber" },
        ]}
      />
      <Segmented
        label="ניהול משמרות"
        value={schedule ? (offset === 0 ? "current" : offset === 1 ? "next" : "other") : tab}
        onChange={(v) => setParams(v === "current" ? {} : { tab: v }, { replace: true })}
        options={[
          { value: "current", label: "השבוע" },
          { value: "next", label: "שבוע הבא" },
          { value: "constraints", label: "אילוצים" },
          { value: "timeoff", label: "חופשות", count: pending },
        ]}
      />
      {schedule && offset !== 0 && offset !== 1 && (
        <Notice tone="warn" icon={AlertTriangle}>
          מוצג שבוע {offset < 0 ? "שחלף" : "עתידי"}: {weekRange(start)}
        </Notice>
      )}
      {schedule && <ScheduleEditor key={from} weekStart={start} offset={offset} onCount={onCount} />}
      {tab === "constraints" && <ConstraintsOverview weekStart={weekStart} />}
      {tab === "timeoff" && <TimeOffQueue weekStart={weekStart} />}
    </div>
  );
}
