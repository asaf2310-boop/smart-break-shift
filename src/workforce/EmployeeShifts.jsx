import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { addDays } from "date-fns";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Lock, MessageSquare, Palmtree, Pencil, Plus, X } from "lucide-react";
import { dataClient } from "@/api/client";
import { cn } from "@/lib/utils";
import {
  MAX_MORNING_UNAVAILABLE_DAYS_PER_WEEK,
  MORNING_UNAVAILABLE_LIMIT_MESSAGE,
  canMarkMorningUnavailable,
  countMorningUnavailableDays,
  formatDateStr,
  getVacationRequestDateBounds,
  getWeekDays,
  isAgentOnApprovedVacation,
} from "@/constants/scheduling";
import { getNow } from "@/lib/appClock";
import { readLastPublishedScheduleWeek } from "@/lib/shiftScheduleQuery";
import { enumerateDateStrs, groupVacationRequests } from "@/lib/vacationRequestGrouping";
import { useConfirmations, useConstraintsWindow, useMe, useMyWeek, useToday, useUnavailabilities, useVacations, useWeekShifts } from "./data";
import {
  SHIFTS,
  countLabel,
  dayName,
  deadlineLabel,
  isHolidayEve,
  longDate,
  numericDate,
  rangeLabel,
  shiftInfo,
  weekRange,
  weekRangeYear,
} from "./domain";
import Calendar from "./Calendar";
import { DayRow } from "./EmployeeUI";
import { Hero } from "./ManagerUI";
import { Avatar, Badge, Button, Confirm, DateTile, EmptyState, ErrorState, Notice, SectionTitle, Segmented, Sheet, Skeleton, Time, toast } from "./ui";

const TABS = [
  { value: "shifts", label: "סידור עבודה" },
  { value: "constraints", label: "אילוצים" },
  { value: "timeoff", label: "בקשות חופש" },
];

/* ── The whole team, one day at a time ──────────────────── */

function TeamDay({ days, rows, today, me }) {
  const [day, setDay] = useState(days.includes(today) ? today : days[0]);
  const types = isHolidayEve(day) ? ["morning"] : ["morning", "evening"];
  return (
    <section aria-labelledby="wf-team-day">
      <SectionTitle id="wf-team-day">כל הנציגים</SectionTitle>
      <div className="wf-teamday">
        <div className="wf-datestrip" role="tablist" aria-label="ימי השבוע">
          {days.map((d) => (
            <button key={d} type="button" role="tab" aria-selected={d === day} className={cn(d === day && "is-active", d === today && "is-today")} onClick={() => setDay(d)}>
              <small>{dayName(d)}</small>
              <strong>{numericDate(d)}</strong>
            </button>
          ))}
        </div>
        {types.map((type) => {
          const info = shiftInfo(type, day);
          const names = [
            ...new Set(rows.filter((r) => r.date === day && (types.length === 1 || r.shift_type === type)).map((r) => r.agent_name)),
          ].sort((a, b) => Number(b === me) - Number(a === me) || a.localeCompare(b, "he"));
          return (
            <section key={type} className={cn("wf-card wf-shiftgroup", `is-${type}`)}>
              <header>
                <h3>{info.label}</h3>
                <Time>
                  {info.start} – {info.end}
                </Time>
                <b>{countLabel(names.length, "נציג אחד", "נציגים")}</b>
              </header>
              {names.length ? (
                <ul className="wf-chips">
                  {names.map((n) => (
                    <li key={n} className={cn("wf-chip", n === me && "is-me")}>
                      <Avatar name={n} size="xs" />
                      {n === me ? "אני" : n}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="wf-list__pad wf-hint">אין נציגים במשמרת</p>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}

/* ── My shifts ──────────────────────────────────────────── */

const Dates = ({ children }) => (
  <>
    <CalendarDays aria-hidden />
    {children}
  </>
);
const shiftsWeek = (weekStart, week) => (week === "next" ? addDays(weekStart, 7) : weekStart);

function ShiftsHero({ weekStart, week }) {
  const start = shiftsWeek(weekStart, week);
  const my = useMyWeek(start);
  const show = (n) => (my.isPending || !my.published ? "–" : n);
  return (
    <Hero
      title="המשמרות שלי"
      label="סיכום השבוע שלי"
      sub={<Dates>{weekRangeYear(start)}</Dates>}
      action={
        !my.isPending && (
          <Badge tone={my.published ? "ok" : "muted"} live>
            {my.published ? "פורסם" : "טרם פורסם"}
          </Badge>
        )
      }
      metrics={[
        { key: "shifts", value: show(my.shifts), label: my.shifts === 1 ? "משמרת" : "משמרות" },
        { key: "hours", value: show(my.hours), label: "שעות עבודה", tone: "mint" },
        { key: "off", value: show(my.off), label: my.off === 1 ? "יום חופשי" : "ימים חופשיים", tone: "amber" },
      ]}
    />
  );
}

function MyShifts({ weekStart, week, setWeek }) {
  const { name } = useMe();
  const { today } = useToday();
  const my = useMyWeek(shiftsWeek(weekStart, week));
  if (my.isError) return <ErrorState onRetry={my.refetch} />;
  const next = week === "next";

  return (
    <>
      <div className="wf-weekhead">
        <h2>{next ? "שבוע הבא" : "השבוע"}</h2>
        <button type="button" className="wf-weekswitch" onClick={() => setWeek(next ? "current" : "next")}>
          {next && <ChevronRight aria-hidden />}
          {next ? "השבוע" : "שבוע הבא"}
          {!next && <ChevronLeft aria-hidden />}
        </button>
      </div>
      {my.isPending ? (
        <Skeleton rows={5} />
      ) : (
        <div className={cn(my.published && "wf-cols")}>
          {my.published || my.days.some((d) => d.status.key === "vacation") ? (
            <ol className="wf-card wf-list wf-agenda wf-dayrows">
              {my.days.map((d) => (
                <DayRow
                  key={d.dateStr}
                  {...d}
                  icons
                  active={d.dateStr === today}
                  past={d.dateStr < today}
                  title={d.dateStr === today ? `היום, יום ${dayName(d.dateStr)}` : `יום ${dayName(d.dateStr)}`}
                />
              ))}
            </ol>
          ) : (
            <div className="wf-card">
              <EmptyState icon={CalendarClock} title="הסידור עוד לא פורסם">
                המשמרות יופיעו כאן מיד אחרי הפרסום.
              </EmptyState>
            </div>
          )}
          {my.published && <TeamDay key={week} days={my.days.map((d) => d.dateStr)} rows={my.rows} today={today} me={name} />}
        </div>
      )}
    </>
  );
}

/* ── Constraints ────────────────────────────────────────── */

function ConstraintDay({ date, rows, vacation, locked, onToggle, onDayOff, onNotes }) {
  const dateStr = formatDateStr(date);
  const types = isHolidayEve(dateStr) ? ["morning"] : ["morning", "evening"];
  const mine = rows.filter((r) => r.date === dateStr);
  const dayOff = mine.length > 0 && mine.every((r) => r.reason === "vacation");
  const noteOf = (type) => mine.find((r) => r.shift_type === type)?.note?.trim() || "";
  const noted = types.filter(noteOf);
  const [draft, setDraft] = useState(null); // { morning, evening } while editing

  if (vacation) {
    return (
      <li className="wf-row is-quiet">
        <DateTile date={dateStr} />
        <span className="wf-row__text">
          <strong>יום {dayName(dateStr)}, חופשה מאושרת</strong>
          <small>אין צורך לסמן את היום הזה</small>
        </span>
      </li>
    );
  }
  return (
    <li className="wf-constraint">
      <div className="wf-constraint__head">
        <span className="wf-constraint__day">
          <DateTile date={dateStr} />
          <small>{dayName(dateStr)}</small>
        </span>
        <div className="wf-constraint__shifts" role="group" aria-label={longDate(dateStr)}>
          {types.map((type) => {
            const row = mine.find((r) => r.shift_type === type);
            const s = shiftInfo(type, dateStr);
            return (
              <button
                key={type}
                type="button"
                className={cn("wf-avail", row ? "is-no" : "is-yes")}
                aria-pressed={!row}
                disabled={locked}
                onClick={() => onToggle(dateStr, type)}
              >
                <span>
                  <strong>{s.short}</strong>
                  <Time>
                    {s.start}–{s.end}
                  </Time>
                </span>
                <em>
                  {row ? <X aria-hidden /> : <Check aria-hidden />}
                  {row ? (row.reason === "vacation" ? "חופש" : "לא זמין") : "זמין"}
                </em>
              </button>
            );
          })}
        </div>
      </div>
      {!locked && (
        <div className="wf-constraint__more">
          <button type="button" aria-pressed={dayOff} onClick={() => onDayOff(dateStr, types, dayOff)}>
            <Palmtree aria-hidden /> {dayOff ? "ביטול יום חופש" : "כל היום חופש"}
          </button>
          <button type="button" onClick={() => setDraft(Object.fromEntries(types.map((t) => [t, noteOf(t)])))}>
            <MessageSquare aria-hidden /> {noted.length ? "עריכת הערות" : "הוספת הערה"}
          </button>
        </div>
      )}
      {noted.length > 0 && (
        <ul className="wf-notes">
          {noted.map((type) => (
            <li key={type}>
              <b>{shiftInfo(type, dateStr).short}</b> {noteOf(type)}
            </li>
          ))}
        </ul>
      )}
      {draft && !locked && (
        <Sheet
          open
          onClose={() => setDraft(null)}
          title="הערות למשמרות"
          description={longDate(dateStr)}
          footer={
            <Button
              onClick={() => {
                onNotes(dateStr, Object.fromEntries(types.map((t) => [t, draft[t].trim()])));
                setDraft(null);
              }}
            >
              שמירת ההערות
            </Button>
          }
        >
          {types.map((type) => {
            const s = shiftInfo(type, dateStr);
            const free = !mine.some((r) => r.shift_type === type);
            return (
              <label key={type} className="wf-field">
                <span>
                  {s.label} · <Time>{s.start}–{s.end}</Time>
                </span>
                <textarea
                  className="wf-input"
                  rows={2}
                  maxLength={280}
                  value={draft[type]}
                  onChange={(e) => setDraft({ ...draft, [type]: e.target.value })}
                  placeholder="למשל: לימודים אחר הצהריים"
                />
                {free && draft[type].trim() && <small className="wf-hint">המשמרת תסומן כ״לא זמין״</small>}
              </label>
            );
          })}
        </Sheet>
      )}
    </li>
  );
}

/** Everything the constraints tab reads, shared by its panel and its list. */
function useMyConstraints(weekStart) {
  const { name } = useMe();
  const start = addDays(weekStart, 7);
  const days = getWeekDays(start);
  const from = formatDateStr(days[0]);
  const to = formatDateStr(days[4]);
  const all = useUnavailabilities(start);
  const vacations = useVacations();
  const confirmations = useConfirmations(start);
  const win = useConstraintsWindow(start);
  const mine = all.rows.filter((r) => r.agent_name === name);
  return {
    name,
    start,
    days,
    from,
    to,
    all,
    vacations,
    confirmations,
    win,
    mine,
    mornings: countMorningUnavailableDays(mine, from, to),
    confirmation: confirmations.rows.find((r) => r.agent_name === name),
    isPending: all.isPending || confirmations.isPending || vacations.isPending || win.isPending,
  };
}

function ConstraintsHero({ weekStart }) {
  const { name, start, days, vacations, win, mine, mornings, confirmation, isPending } = useMyConstraints(weekStart);
  const open = days
    .map(formatDateStr)
    .filter((d) => !isAgentOnApprovedVacation(name, d, vacations.rows))
    .flatMap((d) => (isHolidayEve(d) ? ["morning"] : ["morning", "evening"]).map((type) => [d, type]));
  const free = open.filter(([d, type]) => !mine.some((r) => r.date === d && r.shift_type === type)).length;
  const show = (n) => (isPending ? "–" : n);
  return (
    <Hero
      title="האילוצים שלי"
      label="סיכום האילוצים שלי"
      sub={<Dates>{weekRangeYear(start)}</Dates>}
      action={
        !isPending && (
          <Badge tone={confirmation ? "ok" : win.closed ? "muted" : "warn"} live>
            {confirmation ? "הוגש" : win.closed ? "נעול" : "טרם הוגש"}
          </Badge>
        )
      }
      metrics={[
        { key: "free", value: show(free), of: show(open.length), label: "משמרות פנויות", tone: "mint" },
        { key: "mornings", value: show(mornings), of: MAX_MORNING_UNAVAILABLE_DAYS_PER_WEEK, label: "בקרים לא זמינים", tone: "amber" },
      ]}
    />
  );
}

function Constraints({ weekStart }) {
  const queryClient = useQueryClient();
  const { name, start, days, from, to, all, vacations, confirmations, win, mine, mornings, confirmation, isPending } = useMyConstraints(weekStart);
  const [editing, setEditing] = useState(false);
  const [review, setReview] = useState(false);
  const locked = win.closed || (Boolean(confirmation) && !editing);
  const Entity = dataClient.entities.ShiftUnavailability;

  const change = useMutation({
    // Queued, so two quick taps never write the same shift twice.
    scope: { id: "wf-constraints" },
    mutationFn: async (fn) => {
      const fresh = (await Entity.filter({ agent_name: name })).filter((r) => r.date >= from && r.date <= to);
      await fn(fresh);
    },
    onError: (err) => toast(err.userMessage || "לא הצלחנו לשמור. נסו שוב", { tone: "danger" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["shift-unavailabilities"] }),
  });
  const guardMorning = (rows, dateStr) => {
    if (canMarkMorningUnavailable(rows, from, to, dateStr)) return;
    throw Object.assign(new Error("morning_limit"), { userMessage: MORNING_UNAVAILABLE_LIMIT_MESSAGE });
  };
  const toggle = (dateStr, shift_type) =>
    change.mutate(async (rows) => {
      const existing = rows.filter((r) => r.date === dateStr && r.shift_type === shift_type);
      if (existing.length) {
        await Promise.all(existing.map((r) => Entity.delete(r.id)));
        return;
      }
      if (shift_type === "morning") guardMorning(rows, dateStr);
      await Entity.create({ agent_name: name, date: dateStr, shift_type, reason: "unavailable" });
    });
  const toggleDayOff = (dateStr, types, isOff) =>
    change.mutate(async (rows) => {
      const existing = rows.filter((r) => r.date === dateStr);
      if (isOff) {
        await Promise.all(existing.map((r) => Entity.delete(r.id)));
        return;
      }
      for (const shift_type of types) {
        const row = existing.find((r) => r.shift_type === shift_type);
        if (row) await Entity.update(row.id, { reason: "vacation" });
        else await Entity.create({ agent_name: name, date: dateStr, shift_type, reason: "vacation" });
      }
    });
  // A note belongs to one shift. Like in the existing app, a note on a shift that
  // is still marked available also marks that shift as unavailable.
  const saveNotes = (dateStr, notes) =>
    change.mutate(async (rows) => {
      const rowFor = (type) => rows.find((r) => r.date === dateStr && r.shift_type === type);
      if (notes.morning && !rowFor("morning")) guardMorning(rows, dateStr);
      for (const [shift_type, note] of Object.entries(notes)) {
        const row = rowFor(shift_type);
        if (row) {
          if ((row.note || "") !== note) await Entity.update(row.id, { reason: row.reason, note });
        } else if (note) {
          await Entity.create({ agent_name: name, date: dateStr, shift_type, reason: "unavailable", note });
        }
      }
    });

  const confirm = useMutation({
    mutationFn: async () => {
      if (!confirmation) {
        await dataClient.entities.ConstraintConfirmation.create({
          agent_name: name,
          week_start: from,
          confirmed_at: getNow().toISOString(),
        });
      }
    },
    onSuccess: () => {
      setReview(false);
      setEditing(false);
      toast(confirmation ? "האילוצים עודכנו" : "האילוצים הוגשו", { description: win.overrideOpen ? undefined : "אפשר לעדכן עד מועד ההגשה" });
    },
    onError: () => toast("לא הצלחנו להגיש. נסו שוב", { tone: "danger" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["constraint-confirmations"] }),
  });

  if (all.isError || confirmations.isError) return <ErrorState onRetry={all.refetch} />;
  if (isPending) return <Skeleton rows={5} />;

  const blockedShifts = mine.length;
  return (
    <>
      <div>
        <div className="wf-section-title">
          <h2>{locked ? "מה הגשתם" : "מתי אתם זמינים?"}</h2>
          <small>
            {mornings}/{MAX_MORNING_UNAVAILABLE_DAYS_PER_WEEK} בקרים לא זמינים
          </small>
        </div>
        <p className="wf-hint wf-deadline">
          {win.closed ? <Lock aria-hidden /> : <Clock aria-hidden />}
          {win.closed ? "ההגשה נסגרה" : win.overrideOpen ? "ההגשה נפתחה על ידי המנהל" : `הגשה עד ${deadlineLabel(win.deadline)}`}
        </p>
      </div>
      <ol className="wf-card wf-agenda wf-agenda--days">
        {days.map((date) => (
          <ConstraintDay
            key={formatDateStr(date)}
            date={date}
            rows={mine}
            vacation={isAgentOnApprovedVacation(name, formatDateStr(date), vacations.rows)}
            locked={locked}
            onToggle={toggle}
            onDayOff={toggleDayOff}
            onNotes={saveNotes}
          />
        ))}
      </ol>
      {!win.closed &&
        (locked ? (
          <Button variant="outline" icon={Pencil} size="lg" onClick={() => setEditing(true)}>
            עדכון האילוצים
          </Button>
        ) : (
          <Button size="lg" busy={change.isPending} onClick={() => setReview(true)}>
            {confirmation ? "סיום העדכון" : "מעבר להגשה"}
          </Button>
        ))}
      <Sheet
        open={review}
        onClose={() => setReview(false)}
        title="סיכום האילוצים"
        description={`שבוע ${weekRange(start)}`}
        footer={
          <>
            <Button busy={confirm.isPending} onClick={() => confirm.mutate()}>
              {confirmation ? "שמירת העדכון" : "הגשת האילוצים"}
            </Button>
            <Button variant="ghost" onClick={() => setReview(false)}>
              חזרה לעריכה
            </Button>
          </>
        }
      >
        {blockedShifts === 0 && <Notice tone="ok" icon={Check}>זמינים לכל המשמרות</Notice>}
        <ul className="wf-review">
          {days.map((date) => {
            const dateStr = formatDateStr(date);
            const rows = mine.filter((r) => r.date === dateStr);
            const off = isAgentOnApprovedVacation(name, dateStr, vacations.rows);
            const text = off
              ? "חופשה"
              : !rows.length
                ? "זמינות מלאה"
                : rows.some((r) => r.reason === "vacation")
                  ? "חופש"
                  : rows.length > 1
                    ? "לא זמינים"
                    : `לא זמינים ל${SHIFTS[rows[0].shift_type].short}`;
            return (
              <li key={dateStr}>
                <span>{longDate(dateStr)}</span>
                <Badge tone={rows.length || off ? "warn" : "ok"}>{text}</Badge>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </>
  );
}

/* ── Time off ───────────────────────────────────────────── */

const REQUEST = {
  pending: { label: "ממתינה לאישור", tone: "warn", icon: Clock },
  approved: { label: "אושרה", tone: "ok", icon: Check },
  rejected: { label: "נדחתה", tone: "danger", icon: X },
};

function RequestCard({ group, onCancel }) {
  const s = REQUEST[group.status];
  return (
    <li className="wf-row">
      <span className="wf-row__text">
        <strong>{rangeLabel(group.startDate, group.endDate)}</strong>
        <small>
          {countLabel(group.ids.length, "יום אחד", "ימים")}
          {group.note && ` · ${group.note}`}
        </small>
      </span>
      <span className="wf-row__end">
        <Badge tone={s.tone} icon={s.icon}>
          {s.label}
        </Badge>
        {onCancel && (
          <button type="button" className="wf-link is-danger" onClick={onCancel}>
            ביטול הבקשה
          </button>
        )}
      </span>
    </li>
  );
}

const byStatus = (groups, status) => groups.filter((g) => g.status === status).length;

function TimeOffHero() {
  const { name } = useMe();
  const { today } = useToday();
  const vacations = useVacations();
  const groups = groupVacationRequests(vacations.rows.filter((v) => v.agent_name === name && v.date >= today));
  const pending = byStatus(groups, "pending");
  const show = (n) => (vacations.isPending ? "–" : n);
  return (
    <Hero
      title="בקשות חופש"
      label="סיכום הבקשות שלי"
      sub={<Dates>{longDate(today)}</Dates>}
      metrics={[
        { key: "pending", value: show(pending), label: pending === 1 ? "ממתינה" : "ממתינות", tone: "amber" },
        { key: "approved", value: show(byStatus(groups, "approved")), label: "אושרו", tone: "mint" },
        { key: "rejected", value: show(byStatus(groups, "rejected")), label: "נדחו", tone: "low" },
      ]}
    />
  );
}

function TimeOff({ weekStart }) {
  const { name } = useMe();
  const { today } = useToday();
  const queryClient = useQueryClient();
  const vacations = useVacations();
  const current = useWeekShifts(weekStart);
  const next = useWeekShifts(addDays(weekStart, 7));
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState([null, null]);
  const [note, setNote] = useState("");
  const [cancelling, setCancelling] = useState(null);

  // Existing rule: requests start after the last published week, up to 90 days ahead.
  const { minDate, maxDate } = useMemo(
    () =>
      getVacationRequestDateBounds({
        currentDateFrom: formatDateStr(weekStart),
        scheduleDateFrom: formatDateStr(addDays(weekStart, 7)),
        currentWeekPublished: current.rows.length > 0,
        nextWeekPublished: next.rows.length > 0,
        lastPublished: readLastPublishedScheduleWeek(),
      }),
    [weekStart, current.rows, next.rows]
  );
  const mine = vacations.rows.filter((v) => v.agent_name === name);
  const taken = mine.filter((v) => v.status !== "rejected");
  const marked = Object.fromEntries(taken.map((v) => [v.date, v.status === "approved" ? "חופשה מאושרת" : "בקשה ממתינה"]));
  const [from, to] = range;
  const picked = from ? enumerateDateStrs(from, to || from) : [];
  const fresh = picked.filter((d) => !marked[d]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["vacation-requests"] });
  const send = useMutation({
    mutationFn: async () => {
      for (const date of fresh) {
        await dataClient.entities.VacationRequest.create({ agent_name: name, date, note: note.trim(), status: "pending" });
      }
      return fresh.length;
    },
    onSuccess: (n) => {
      setOpen(false);
      setRange([null, null]);
      setNote("");
      toast("הבקשה נשלחה למנהל", { description: countLabel(n, "יום אחד ממתין לאישור", "ימים ממתינים לאישור") });
    },
    onError: () => toast("לא הצלחנו לשלוח. נסו שוב", { tone: "danger" }),
    onSettled: refresh,
  });
  const cancel = useMutation({
    mutationFn: async (group) => {
      const rows = await dataClient.entities.VacationRequest.filter({ agent_name: name });
      // Only what is still pending may be withdrawn.
      const ids = rows.filter((r) => group.ids.includes(r.id) && r.status === "pending").map((r) => r.id);
      if (!ids.length) throw new Error("already_decided");
      await Promise.all(ids.map((id) => dataClient.entities.VacationRequest.delete(id)));
    },
    onSuccess: () => toast("הבקשה בוטלה"),
    onError: (err) =>
      toast(err.message === "already_decided" ? "הבקשה כבר טופלה" : "לא הצלחנו לבטל. נסו שוב", { tone: "danger" }),
    onSettled: () => {
      setCancelling(null);
      refresh();
    },
  });

  if (vacations.isError) return <ErrorState onRetry={vacations.refetch} />;
  if (vacations.isPending || current.isPending || next.isPending) return <Skeleton />;

  const groups = groupVacationRequests(mine).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const upcoming = groups.filter((g) => g.endDate >= today);
  const history = groups.filter((g) => g.endDate < today).reverse();

  return (
    <>
      <Button size="lg" icon={Plus} onClick={() => setOpen(true)}>
        בקשת חופש חדשה
      </Button>
      <section>
        <SectionTitle>בקשות קרובות</SectionTitle>
        {upcoming.length ? (
          <ul className="wf-card wf-list">
            {upcoming.map((g) => (
              <RequestCard key={g.ids[0]} group={g} onCancel={g.status === "pending" ? () => setCancelling(g) : undefined} />
            ))}
          </ul>
        ) : (
          <div className="wf-card">
            <EmptyState icon={Palmtree} title="אין בקשות פתוחות">
              אפשר לבקש חופש החל מ{longDate(minDate)}.
            </EmptyState>
          </div>
        )}
      </section>
      {history.length > 0 && (
        <section>
          <SectionTitle>היסטוריה</SectionTitle>
          <ul className="wf-card wf-list">
            {history.map((g) => (
              <RequestCard key={g.ids[0]} group={g} />
            ))}
          </ul>
        </section>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="בקשת חופש"
        description="בחרו יום אחד, או הקישו על יום ההתחלה ואז על יום הסיום"
        footer={
          <Button size="lg" disabled={!fresh.length} busy={send.isPending} onClick={() => send.mutate()}>
            {fresh.length ? `שליחת בקשה ל${fresh.length === 1 ? "יום אחד" : `־${fresh.length} ימים`}` : "בחרו תאריך"}
          </Button>
        }
      >
        <Calendar from={from} to={to} min={minDate} max={maxDate} marked={marked} onChange={(a, b) => setRange([a, b])} />
        {from && (
          <Notice tone={fresh.length ? "info" : "warn"} icon={CalendarDays}>
            {rangeLabel(from, to || from)}
            {fresh.length < picked.length &&
              (fresh.length ? ` · ${picked.length - fresh.length} מהימים כבר בבקשה קיימת` : " · כבר קיימת בקשה לתאריכים האלה")}
          </Notice>
        )}
        <label className="wf-field">
          <span>הערה למנהל (לא חובה)</span>
          <textarea className="wf-input" rows={2} maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} placeholder="למשל: אירוע משפחתי" />
        </label>
      </Sheet>
      <Confirm
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        onConfirm={() => cancel.mutate(cancelling)}
        busy={cancel.isPending}
        title="לבטל את הבקשה?"
        confirmLabel="ביטול הבקשה"
        danger
      >
        {cancelling && <p>בקשת החופש ל־{rangeLabel(cancelling.startDate, cancelling.endDate)} תוסר.</p>}
      </Confirm>
    </>
  );
}

export default function EmployeeShifts() {
  const { weekStart } = useToday();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.value === params.get("tab")) ? params.get("tab") : "shifts";
  const week = params.get("week") === "next" ? "next" : "current";
  return (
    <div className="wf-stack">
      {tab === "shifts" && <ShiftsHero weekStart={weekStart} week={week} />}
      {tab === "constraints" && <ConstraintsHero weekStart={weekStart} />}
      {tab === "timeoff" && <TimeOffHero />}
      <Segmented label="משמרות" value={tab} options={TABS} onChange={(v) => setParams(v === "shifts" ? {} : { tab: v }, { replace: true })} />
      {tab === "shifts" && (
        <MyShifts weekStart={weekStart} week={week} setWeek={(w) => setParams(w === "next" ? { week: w } : {}, { replace: true })} />
      )}
      {tab === "constraints" && <Constraints weekStart={weekStart} />}
      {tab === "timeoff" && <TimeOff weekStart={weekStart} />}
    </div>
  );
}
