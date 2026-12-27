import { Fragment, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { addDays } from "date-fns";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { recordAudit } from "./auditLog";
import { AlertTriangle, ChevronLeft, ChevronRight, Coffee, History, Lock, LockOpen, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { dataClient } from "@/api/client";
import { cn } from "@/lib/utils";
import { BREAK_REGISTRATION_DEADLINE_HOUR, formatDateStr, getWeekStart, isBreakRegistrationClosed, parseDateStrLocal } from "@/constants/scheduling";
import {
  BreakRegistrationError,
  createBreakRegistration,
  deleteBreakRegistration,
  getBreakLimits,
  isBreakRegistrationBlocked,
  moveBreakRegistration,
} from "@/lib/breakCapacity";
import { useBreakDay, useTeam, useToday, useVacations, useWeekShifts } from "./data";
import { BREAKS, STATUS, breaksOf, clockLabel, dayStatus, longDate, relativeDay, slotEnd, slotPhase, slotStart } from "./domain";
import { OnBreakList } from "./ManagerHome";
import PeoplePicker from "./PeoplePicker";
import { Avatar, Button, Capacity, Confirm, EmptyState, ErrorState, Notice, SectionTitle, Segmented, Sheet, Skeleton, Stepper, Switch, Time, Waves, toast } from "./ui";

const ADMIN = { skipDeadlineCheck: true, allowNonTodayDate: true, admin: true };
const errorText = (err) => (err instanceof BreakRegistrationError ? err.message : "לא הצלחנו לשמור. נסו שוב");
const SHORTAGE_TEXT = "עקב מחסור בנציגים, היום לא תתאפשר יציאה בזוגות להפסקת צהריים.";
const seats = (taken, max) => `${taken} מתוך ${max} נציגים`;

function SettingsSheet({ open, onClose, dateStr, settings, max }) {
  const queryClient = useQueryClient();
  const limits = getBreakLimits(settings);
  const [form, setForm] = useState({
    lunch_max_per_slot: limits.lunch,
    short_max_per_slot: limits.short,
    registration_override_open: settings?.registration_override_open === true,
    show_shortage_notice: settings?.show_shortage_notice === true,
    shortage_notice_text: settings?.shortage_notice_text || SHORTAGE_TEXT,
  });
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const save = useMutation({
    mutationFn: () =>
      settings
        ? dataClient.entities.BreakSettings.update(settings.id, form)
        : dataClient.entities.BreakSettings.create({ ...form, date: dateStr }),
    onSuccess: () => {
      toast("ההגדרות נשמרו");
      onClose();
    },
    onError: () => toast("לא הצלחנו לשמור. נסו שוב", { tone: "danger" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["break-day"] }),
  });
  const over = Object.values(BREAKS).filter((b) => max[b.type] > form[`${b.type}_max_per_slot`]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="הגדרות הפסקות"
      description={longDate(dateStr)}
      footer={
        <Button busy={save.isPending} onClick={() => save.mutate()}>
          שמירה
        </Button>
      }
    >
      <h3 className="wf-sheet__label">נציגים בו־זמנית</h3>
      <div className="wf-card wf-list">
        <Stepper label="הפסקה קצרה" value={form.short_max_per_slot} onChange={set("short_max_per_slot")} />
        <Stepper label="הפסקת צהריים" value={form.lunch_max_per_slot} onChange={set("lunch_max_per_slot")} />
      </div>
      {over.length > 0 && (
        <Notice tone="warn" icon={AlertTriangle}>
          יש שעות שכבר הוזמנו מעל המכסה החדשה. ההזמנות הקיימות יישמרו.
        </Notice>
      )}
      <h3 className="wf-sheet__label">הזמנות של נציגים</h3>
      <div className="wf-card wf-list">
        <Switch
          label={`הזמנה גם אחרי ${BREAK_REGISTRATION_DEADLINE_HOUR}:00`}
          hint={form.registration_override_open ? "נציגים יכולים להזמין ולבטל לאורך היום" : `ההזמנה נסגרת ב־${BREAK_REGISTRATION_DEADLINE_HOUR}:00`}
          checked={form.registration_override_open}
          onChange={set("registration_override_open")}
        />
        <Switch
          label="הודעה על מחסור בנציגים"
          hint="תוצג לנציגים במסך ההפסקות"
          checked={form.show_shortage_notice}
          onChange={set("show_shortage_notice")}
        />
        {form.show_shortage_notice && (
          <div className="wf-list__pad">
            <textarea
              className="wf-input"
              rows={3}
              value={form.shortage_notice_text}
              onChange={(e) => set("shortage_notice_text")(e.target.value)}
              aria-label="נוסח ההודעה"
            />
          </div>
        )}
      </div>
    </Sheet>
  );
}

function SlotSheet({ slot, kind, dateStr, rows, all, max, people, onClose }) {
  const queryClient = useQueryClient();
  const [moving, setMoving] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [adding, setAdding] = useState(false);
  const run = useMutation({
    mutationFn: ({ fn }) => fn(),
    onSuccess: (_, { done }) => done(),
    onError: (err) => toast(errorText(err), { tone: "danger" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["break-day"] }),
  });
  const add = (name) =>
    run.mutate({
      fn: () => createBreakRegistration(dataClient, { agent_name: name, date: dateStr, break_type: kind.type, time_slot: slot }, ADMIN),
      done: () => {
        recordAudit("admin_create_break_registration", name, breakText(slot));
        setAdding(false);
        toast("ההפסקה נוספה", { description: `${name} · ${slotStart(slot)}` });
      },
    });
  const breakText = (s) => `${kind.label} ${slotStart(s)}`;
  const count = (s) => all.filter((r) => r.time_slot === s).length;
  const full = rows.length >= max;
  const options = people
    .map(({ name, status }) => {
      const has = all.find((r) => breaksOf([r], name).length);
      if (has) return { name, hint: `ב־${slotStart(has.time_slot)}`, tone: "muted", disabled: true };
      const present = Boolean(status.shift);
      return { name, hint: present ? null : (STATUS[status.key] || STATUS.off).one, tone: "warn", present };
    })
    .sort((a, b) => Number(Boolean(a.disabled)) - Number(Boolean(b.disabled)) || Number(Boolean(b.present)) - Number(Boolean(a.present)));

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <>
          {kind.label} · <Time>{slotStart(slot)}</Time>
        </>
      }
      description={`${longDate(dateStr)} · ${seats(rows.length, max)}`}
      footer={
        !adding && !moving ? (
          <Button icon={Plus} disabled={full} onClick={() => setAdding(true)}>
            {full ? "אין מקום פנוי" : "הוספת נציג"}
          </Button>
        ) : (
          <Button
            variant="ghost"
            onClick={() => {
              setAdding(false);
              setMoving(null);
            }}
          >
            חזרה
          </Button>
        )
      }
    >
      {adding ? (
        <PeoplePicker options={options} onPick={add} busy={run.isPending} />
      ) : moving ? (
        <>
          <p>לאיזו שעה להעביר את {moving.agent_name}?</p>
          <div className="wf-slots">
            {kind.slots
              .filter((s) => s !== slot)
              .map((s) => {
                const taken = count(s) >= max;
                return (
                  <button
                    key={s}
                    type="button"
                    className={cn("wf-slot", taken ? "is-full" : "is-free")}
                    disabled={taken || run.isPending}
                    onClick={() =>
                      run.mutate({
                        fn: () => moveBreakRegistration(dataClient, moving.id, s, ADMIN),
                        done: () => {
                          recordAudit("admin_delete_break_registration", moving.agent_name, breakText(slot));
                          recordAudit("admin_create_break_registration", moving.agent_name, breakText(s));
                          toast(`ההפסקה עודכנה ל־${slotStart(s)}`, { description: moving.agent_name });
                          onClose();
                        },
                      })
                    }
                  >
                    <Time>{slotStart(s)}</Time>
                    <small>{taken ? "מלא" : `${max - count(s)} פנויים`}</small>
                  </button>
                );
              })}
          </div>
        </>
      ) : rows.length ? (
        <ul className="wf-card wf-list">
          {rows.map((r) => (
            <li key={r.id} className="wf-row">
              <Avatar name={r.agent_name} />
              <span className="wf-row__text">
                <strong>{r.agent_name}</strong>
              </span>
              <button type="button" className="wf-link" onClick={() => setMoving(r)} aria-label={`שינוי שעה ל${r.agent_name}`}>
                שינוי שעה
              </button>
              <button type="button" className="wf-icon-btn is-danger" onClick={() => setRemoving(r)} aria-label={`הסרת ${r.agent_name}`}>
                <Trash2 aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Coffee} title="אין הזמנות לשעה הזו" />
      )}
      <Confirm
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        busy={run.isPending}
        onConfirm={() =>
          run.mutate({
            fn: () => deleteBreakRegistration(dataClient, removing.id, { admin: true }),
            done: () => {
              recordAudit("admin_delete_break_registration", removing.agent_name, breakText(slot));
              setRemoving(null);
              toast("ההפסקה בוטלה", { description: removing.agent_name });
            },
          })
        }
        title="לבטל את ההפסקה?"
        confirmLabel="ביטול ההפסקה"
        danger
      >
        {removing && (
          <p>
            {removing.agent_name}, {kind.label} ב־<Time>{slotStart(slot)}</Time>
          </p>
        )}
      </Confirm>
    </Sheet>
  );
}

export default function ManagerBreaks() {
  const [params, setParams] = useSearchParams();
  const { now, today } = useToday();
  const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") || "") ? params.get("date") : today;
  const type = params.get("type") === "lunch" ? "lunch" : "short";
  const kind = BREAKS[type];
  const slot = kind.slots.includes(params.get("slot")) ? params.get("slot") : null;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const patch = (next) => {
    const merged = { ...Object.fromEntries(params), slot: "", ...next };
    if (merged.date === today) delete merged.date;
    setParams(Object.fromEntries(Object.entries(merged).filter(([, v]) => v)), { replace: true });
  };

  const day = useBreakDay(dateStr);
  const team = useTeam();
  const shifts = useWeekShifts(getWeekStart(parseDateStrLocal(dateStr)));
  const vacations = useVacations();
  if (day.isError || team.isError) return <ErrorState onRetry={day.refetch} />;

  const step = (n) => patch({ date: formatDateStr(addDays(parseDateStrLocal(dateStr), n)) });
  const people = team.names.map((name) => ({
    name,
    status: dayStatus({ name, dateStr, now, shifts: shifts.rows, vacations: vacations.rows, breaks: day.registrations, published: shifts.rows.length > 0 }),
  }));
  const limits = getBreakLimits(day.settings);
  const rowsOf = (t) => day.registrations.filter((r) => r.break_type === t);
  const typed = rowsOf(type);
  const at = (s) => typed.filter((r) => r.time_slot === s);
  const peak = (t) => Math.max(0, ...BREAKS[t].slots.map((s) => rowsOf(t).filter((r) => r.time_slot === s).length));
  const onBreak = people.filter((p) => p.status.key === "break");
  const onShift = people.filter((p) => p.status.shift);
  const waiting = onShift.filter((p) => !breaksOf(typed, p.name).length);
  const blocked = isBreakRegistrationBlocked(dateStr, day.settings, now);
  const pastDeadline = isBreakRegistrationClosed(dateStr, now);
  const isToday = dateStr === today;
  // The marker sits before the first slot that has not ended yet.
  const marker = isToday ? kind.slots.findIndex((s) => slotPhase(s, dateStr, now) !== "past") : -1;
  const booked = onShift.length - waiting.length;

  return (
    <div className="wf-stack">
      <div className="wf-title wf-title--row">
        <div>
          <h1>ניהול הפסקות</h1>
          <p>{longDate(dateStr)}</p>
        </div>
        <button type="button" className="wf-icon-btn is-solid" onClick={() => setSettingsOpen(true)} aria-label="הגדרות הפסקות">
          <SlidersHorizontal aria-hidden />
        </button>
      </div>

      <div className="wf-datenav" role="group" aria-label="בחירת יום">
        <button type="button" className="wf-icon-btn" onClick={() => step(-1)} aria-label="היום הקודם">
          <ChevronRight aria-hidden />
        </button>
        <strong aria-live="polite">{relativeDay(dateStr, today)}</strong>
        {!isToday && (
          <button type="button" className="wf-link" onClick={() => patch({ date: "" })}>
            חזרה להיום
          </button>
        )}
        <button type="button" className="wf-icon-btn" onClick={() => step(1)} aria-label="היום הבא">
          <ChevronLeft aria-hidden />
        </button>
      </div>

      {day.isPending || team.isPending || shifts.isPending ? (
        <Skeleton hero rows={5} />
      ) : (
        <div className="wf-cols wf-cols--hero-end">
          <div className="wf-stack">
            <section className="wf-hero wf-hero--stats" aria-label="סיכום הפסקות">
              <Waves />
              <dl className="wf-hero__stats">
                <div>
                  <dt>בהפסקה עכשיו</dt>
                  <dd>{isToday ? onBreak.length : "–"}</dd>
                </div>
                <div>
                  <dt>כבר הזמינו</dt>
                  <dd>
                    {booked}
                    <small>/{onShift.length}</small>
                  </dd>
                </div>
                <div>
                  <dt>מקומות בשעה</dt>
                  <dd>{limits[type]}</dd>
                </div>
              </dl>
              <div className="wf-hero__foot">
                {blocked ? <Lock aria-hidden /> : <LockOpen aria-hidden />}
                {blocked
                  ? "ההזמנה לנציגים סגורה"
                  : pastDeadline
                    ? "ההזמנה לנציגים פתוחה ידנית"
                    : `נציגים מזמינים עד ${BREAK_REGISTRATION_DEADLINE_HOUR}:00`}
              </div>
            </section>
            {isToday && onBreak.length > 0 && (
              <section>
                <SectionTitle>בהפסקה עכשיו</SectionTitle>
                <OnBreakList people={onBreak} />
              </section>
            )}
            {waiting.length > 0 && (
              <section className="wf-only-desktop">
                <SectionTitle>עוד לא הזמינו {kind.tab}</SectionTitle>
                <div className="wf-card wf-chips">
                  {waiting.map((p) => (
                    <span key={p.name} className="wf-chip">
                      <Avatar name={p.name} size="xs" />
                      {p.name}
                    </span>
                  ))}
                </div>
              </section>
            )}
          </div>

          <section className="wf-stack wf-stack--tight" aria-label="לוח ההפסקות">
            <Segmented
              label="סוג הפסקה"
              value={type}
              onChange={(v) => patch({ type: v === "short" ? "" : v })}
              options={Object.values(BREAKS).map((b) => ({ value: b.type, label: b.tab }))}
            />
            {!onShift.length && (
              <Notice tone="warn" icon={AlertTriangle}>
                אין נציגים משובצים ליום הזה
              </Notice>
            )}
            {marker > 0 && (
              <button type="button" className="wf-link" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
                <History aria-hidden /> {showPast ? "הסתרת שעות שעברו" : `שעות שעברו (${marker})`}
              </button>
            )}
            <ol className="wf-timeline">
              {kind.slots.map((s, i) => {
                if (i < marker && !showPast) return null;
                const rows = at(s);
                const phase = slotPhase(s, dateStr, now);
                const full = rows.length >= limits[type];
                return (
                  <Fragment key={s}>
                    {i === marker && (
                      <li className="wf-nowline" aria-label={`השעה עכשיו ${clockLabel(now)}`}>
                        <Time>{clockLabel(now)}</Time>
                      </li>
                    )}
                    <li>
                      <button type="button" className={cn("wf-card wf-slotrow", `is-${phase}`, full && "is-full")} onClick={() => patch({ slot: s })}>
                        <span className="wf-slotrow__time">
                          <Time>{slotStart(s)}</Time>
                          <small>
                            <Time>{slotEnd(s)}</Time>
                          </small>
                        </span>
                        <span className="wf-slotrow__people">
                          {rows.length ? (
                            <>
                              <span className="wf-avatars">
                                {rows.map((r) => (
                                  <Avatar key={r.id} name={r.agent_name} size="sm" />
                                ))}
                              </span>
                              <span className="wf-slotrow__names">{rows.map((r) => r.agent_name).join(", ")}</span>
                            </>
                          ) : (
                            <span className="wf-slotrow__free">{phase === "past" ? "ללא הזמנות" : "פנוי"}</span>
                          )}
                        </span>
                        <span className="wf-slotrow__cap">
                          <Capacity taken={rows.length} max={limits[type]} />
                          <small>{full ? "מלא" : seats(rows.length, limits[type])}</small>
                        </span>
                      </button>
                    </li>
                  </Fragment>
                );
              })}
            </ol>
          </section>
        </div>
      )}

      {settingsOpen && (
        <SettingsSheet
          key={dateStr}
          open
          onClose={() => setSettingsOpen(false)}
          dateStr={dateStr}
          settings={day.settings}
          max={{ short: peak("short"), lunch: peak("lunch") }}
        />
      )}
      {slot && !day.isPending && !team.isPending && (
        <SlotSheet
          key={slot}
          slot={slot}
          kind={kind}
          dateStr={dateStr}
          rows={at(slot)}
          all={typed}
          max={limits[type]}
          people={people}
          onClose={() => patch({})}
        />
      )}
    </div>
  );
}
