import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarDays, Check, CircleCheck, Coffee, History, Lock, PenLine, UsersRound, Utensils, X } from "lucide-react";
import { dataClient } from "@/api/client";
import { cn } from "@/lib/utils";
import { BREAK_REGISTRATION_DEADLINE_HOUR } from "@/constants/scheduling";
import {
  BreakRegistrationError,
  countSlotRegistrations,
  createBreakRegistration,
  deleteBreakRegistration,
  getBreakLimits,
  isBreakRegistrationBlocked,
  moveBreakRegistration,
} from "@/lib/breakCapacity";
import { useBreakDay, useMe, useToday } from "./data";
import { BREAKS, breaksOf, durationLabel, longDate, nowMinutes, slotEnd, slotPhase, slotStart, toMinutes } from "./domain";
import { Hero, useBreakLeft } from "./ManagerUI";
import { Avatar, Badge, Button, Confirm, EmptyState, ErrorState, IconTile, Notice, Segmented, Sheet, Skeleton, Time, toast } from "./ui";

const errorText = (err) =>
  err instanceof BreakRegistrationError ? err.message : "לא הצלחנו לשמור. נסו שוב";

const KIND_ICON = { short: Coffee, lunch: Utensils };

/** A ring that empties: the last hour before a break, or the break itself. */
function Ring({ share, tone, label, children }) {
  return (
    <div className={cn("wf-ring", tone && `is-${tone}`)} role={label ? "timer" : undefined} aria-label={label}>
      <svg viewBox="0 0 86 86" fill="none" aria-hidden="true">
        <circle cx="43" cy="43" r="39.5" />
        {share > 0 && <circle className="is-left" cx="43" cy="43" r="39.5" pathLength="100" strokeDasharray={`${Math.min(1, share) * 100} 100`} />}
      </svg>
      <div>{children}</div>
    </div>
  );
}

function BreakRunning({ booking }) {
  const { seconds, share, text } = useBreakLeft(booking.time_slot, booking.break_type);
  return (
    <Ring share={share} tone="amber" label={seconds ? `נותרו ${durationLabel(seconds / 60)}` : "ההפסקה הסתיימה"}>
      <small>נותרו</small>
      <b className="is-clock">
        <Time>{text}</Time>
      </b>
      <small>דקות</small>
    </Ring>
  );
}

function BreakWait({ minutes }) {
  const m = Math.max(1, Math.ceil(minutes));
  const long = m >= 60;
  return (
    <Ring share={minutes / 60} label={`בעוד ${durationLabel(m)}`}>
      <small>בעוד</small>
      <b className={long ? "is-clock" : undefined}>
        <Time>{long ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` : m}</Time>
      </b>
      <small>{long ? "שעות" : m === 1 ? "דקה" : "דקות"}</small>
    </Ring>
  );
}

/** My booking of the chosen kind: its hours, and the time to it or left in it. */
function BookingDesk({ booking, kind, phase, now, blocked, hasFree }) {
  if (!booking) {
    const Icon = blocked ? Lock : KIND_ICON[kind.type];
    return (
      <div className="wf-desk">
        <div>
          <p className="wf-desk__state is-quiet">{kind.label}</p>
          <h2>{blocked ? "ההזמנה להיום נסגרה" : "עוד לא הזמנתם"}</h2>
          {!blocked && <p className="wf-desk__hint">{hasFree ? "בחרו שעה פנויה" : "לא נותרו שעות פנויות להיום"}</p>}
        </div>
        <Ring share={0}>
          <Icon aria-hidden />
        </Ring>
      </div>
    );
  }
  const state = { now: "אתם בהפסקה", past: "הסתיימה", next: "הוזמנה" }[phase];
  return (
    <div className="wf-desk">
      <div>
        <p className={cn("wf-desk__state", phase === "now" && "is-amber", phase === "past" && "is-quiet")}>
          <CircleCheck aria-hidden /> {kind.label} · {state}
        </p>
        <h2 className="wf-lead">
          <Time>{slotStart(booking.time_slot)}</Time>
          <i aria-hidden="true" />
          <span className="sr-only"> – </span>
          <Time>{slotEnd(booking.time_slot)}</Time>
        </h2>
      </div>
      {phase === "now" && <BreakRunning booking={booking} />}
      {phase === "next" && <BreakWait minutes={toMinutes(slotStart(booking.time_slot)) - nowMinutes(now)} />}
      {phase === "past" && (
        <Ring share={0}>
          <Check aria-hidden />
        </Ring>
      )}
    </div>
  );
}

/** Places in a slot, one mark each: coloured = free. Large capacities become one bar. */
const MAX_PIPS = 5;
function Pips({ free, max, mine }) {
  if (max > MAX_PIPS) {
    return (
      <span className="wf-pips is-bar" aria-hidden="true">
        <i style={{ "--free": `${(Math.max(0, free) / max) * 100}%` }} />
      </span>
    );
  }
  return (
    <span className="wf-pips" aria-hidden="true">
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={cn((mine || i < free) && "is-free")} />
      ))}
    </span>
  );
}

export default function EmployeeBreaks() {
  const { name } = useMe();
  const { now, today } = useToday();
  const queryClient = useQueryClient();
  const day = useBreakDay(today);
  const [type, setType] = useState("short");
  const [picked, setPicked] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [done, setDone] = useState(null);
  const [notice, setNotice] = useState(false);
  const [who, setWho] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const slotsRef = useRef(null);

  const kind = BREAKS[type];
  const mine = breaksOf(day.registrations, name);
  const booking = mine.find((r) => r.break_type === type) || null;
  const phase = booking && slotPhase(booking.time_slot, today, now);
  const blocked = isBreakRegistrationBlocked(today, day.settings, now);
  const max = getBreakLimits(day.settings)[type];
  const locked = blocked || (booking && phase !== "next");

  // The manager's shortage message opens once per visit, like in the existing app.
  const noticeOn = day.settings?.show_shortage_notice === true;
  useEffect(() => {
    if (noticeOn) setNotice(true);
  }, [noticeOn]);

  const stateOf = (slot) => {
    if (booking?.time_slot === slot) return "mine";
    if (slotPhase(slot, today, now) !== "next") return "past";
    if (countSlotRegistrations(day.registrations, slot, type) >= max) return "full";
    return locked ? "closed" : "free";
  };
  // A pick is only valid while its slot is still free (it may fill or pass meanwhile).
  const selected = picked && stateOf(picked) === "free" ? picked : null;

  const pastCount = kind.slots.filter((slot) => stateOf(slot) === "past").length;

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["break-day"] });
  const save = useMutation({
    mutationFn: (slot) =>
      booking
        ? moveBreakRegistration(dataClient, booking.id, slot)
        : createBreakRegistration(dataClient, { agent_name: name, date: today, break_type: type, time_slot: slot }),
    onSuccess: (_, slot) => {
      setChoosing(false);
      setDone({ slot, kind, changed: Boolean(booking) });
      setPicked(null);
    },
    onError: (err) =>
      toast(errorText(err), {
        description: booking ? `ההזמנה שלכם ל־${slotStart(booking.time_slot)} נשמרה` : undefined,
        tone: "danger",
      }),
    onSettled: refresh,
  });
  const cancel = useMutation({
    mutationFn: async () => {
      if (blocked) throw new BreakRegistrationError("REGISTRATION_CLOSED", "ההזמנות להיום נסגרו");
      await deleteBreakRegistration(dataClient, booking.id);
    },
    onSuccess: () => {
      setCancelling(false);
      toast("ההפסקה בוטלה");
    },
    onError: (err) => toast(errorText(err), { tone: "danger" }),
    onSettled: refresh,
  });

  if (day.isError) return <ErrorState onRetry={day.refetch} />;
  if (day.isPending) return <Skeleton hero />;

  const hasFree = kind.slots.some((slot) => stateOf(slot) === "free");
  const canChange = Boolean(booking) && phase === "next" && !blocked;
  const KindIcon = KIND_ICON[type];
  // "Change" leads to the free hours; the booking itself moves only after a pick and a confirmation.
  const startChange = () => {
    setChoosing(true);
    slotsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    slotsRef.current?.querySelector(".wf-slot.is-free")?.focus({ preventScroll: true });
  };
  const labels = { mine: "ההזמנה שלי", past: "עבר", full: "מלא", closed: "סגור" };
  const label = selected
    ? booking
      ? `עדכון הפסקה ל־${slotStart(selected)}`
      : `הזמנת הפסקה ל־${slotStart(selected)}`
    : null;

  return (
    <div className={cn("wf-stack", selected && "wf-has-cta")}>
      <Hero
        title="ההפסקות שלי"
        label="ההזמנה שלי"
        sub={
          <>
            <CalendarDays aria-hidden />
            {longDate(today)}
          </>
        }
        action={<KindIcon className="wf-mhero__mark" aria-hidden />}
      >
        <BookingDesk booking={booking} kind={kind} phase={phase} now={now} blocked={blocked} hasFree={hasFree} />
      </Hero>
      <Segmented
        label="סוג הפסקה"
        value={type}
        onChange={(v) => {
          setType(v);
          setPicked(null);
          setChoosing(false);
        }}
        options={Object.values(BREAKS).map((b) => ({ value: b.type, label: b.tab, icon: KIND_ICON[b.type] }))}
      />
      {blocked && (
        <Notice tone="warn" icon={Lock}>
          ההזמנות נסגרות בשעה <Time>{BREAK_REGISTRATION_DEADLINE_HOUR}:00</Time>. לשינוי פנו למנהל המשמרת.
        </Notice>
      )}
      {noticeOn && (
        <Notice tone="warn" icon={AlertTriangle}>
          {day.settings.shortage_notice_text}
        </Notice>
      )}
      <section id="wf-slots" ref={slotsRef} aria-labelledby="wf-slots-title">
        <div className="wf-section-title">
          <h2 id="wf-slots-title">{canChange ? "בחירת שעה אחרת" : "שעות להיום"}</h2>
          <small>{max === 1 ? "נציג אחד במשבצת" : `עד ${max} נציגים במשבצת`}</small>
        </div>
        <p className="wf-hint wf-choose" role="status">
          {canChange && !hasFree && "אין כרגע שעה פנויה אחרת."}
          {canChange && hasFree && choosing && !selected && "בחרו שעה פנויה ואשרו. ההזמנה הקיימת נשמרת עד לאישור."}
        </p>
        <div className="wf-slots">
          {kind.slots.map((slot) => {
            const state = stateOf(slot);
            if (state === "past" && !showPast) return null;
            const isPicked = selected === slot;
            const free = max - countSlotRegistrations(day.registrations, slot, type);
            const text = isPicked ? "נבחר" : labels[state] || (free === 1 ? "מקום אחרון" : `${free} פנויים`);
            return (
              <button
                key={slot}
                type="button"
                className={cn("wf-slot", `is-${state}`, isPicked && "is-picked")}
                disabled={state !== "free"}
                aria-pressed={state === "free" ? isPicked : undefined}
                aria-label={`${slotStart(slot)} עד ${slotEnd(slot)}, ${text}`}
                onClick={() => setPicked(isPicked ? null : slot)}
              >
                <Time>{slotStart(slot)}</Time>
                <small>
                  {(isPicked || state === "mine") && <Check aria-hidden />}
                  {state === "closed" && <Lock aria-hidden />}
                  {text}
                </small>
                {state !== "past" && <Pips free={free} max={max} mine={state === "mine"} />}
              </button>
            );
          })}
        </div>
        {pastCount === kind.slots.length && !showPast && <p className="wf-hint">השעות להיום הסתיימו</p>}
        {canChange && !selected && (
          <div className="wf-actions wf-actions--booking">
            <button type="button" className="is-lead" disabled={!hasFree} onClick={startChange}>
              <PenLine aria-hidden /> שינוי שעה
            </button>
            <button type="button" onClick={() => setCancelling(true)}>
              <X aria-hidden /> ביטול הזמנה
            </button>
          </div>
        )}
        <div className="wf-links">
          <button type="button" className="wf-link" onClick={() => setWho(true)}>
            <UsersRound aria-hidden /> מי כבר נרשם?
          </button>
          {pastCount > 0 && (
            <button type="button" className="wf-link" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
              <History aria-hidden /> {showPast ? "הסתרת שעות שעברו" : `שעות שעברו (${pastCount})`}
            </button>
          )}
        </div>
      </section>

      {selected && (
        <div className="wf-cta">
          <Button size="lg" busy={save.isPending} onClick={() => save.mutate(selected)}>
            {label}
          </Button>
        </div>
      )}

      <Confirm
        open={cancelling && Boolean(booking)}
        onClose={() => setCancelling(false)}
        onConfirm={() => cancel.mutate()}
        busy={cancel.isPending}
        title="לבטל את ההפסקה?"
        confirmLabel="ביטול ההפסקה"
        danger
      >
        {booking && (
          <p>
            {kind.label} ב־<Time>{slotStart(booking.time_slot)}</Time>. המקום יתפנה לנציגים אחרים.
          </p>
        )}
      </Confirm>
      <Sheet
        open={Boolean(done)}
        onClose={() => setDone(null)}
        title={done?.changed ? "ההפסקה עודכנה" : "ההפסקה הוזמנה"}
        footer={<Button onClick={() => setDone(null)}>סגירה</Button>}
      >
        {done && (
          <div className="wf-success">
            <IconTile icon={Check} tone="mint" size="lg" />
            <strong>
              <Time>
                {slotStart(done.slot)} – {slotEnd(done.slot)}
              </Time>
            </strong>
            <Badge tone="muted">{done.kind.label}</Badge>
          </div>
        )}
      </Sheet>
      <Sheet open={who} onClose={() => setWho(false)} title="מי כבר נרשם?" description={`${kind.label} · ${longDate(today)}`}>
        {day.registrations.some((r) => r.break_type === type) ? (
          <ul className="wf-card wf-list">
            {kind.slots
              .map((slot) => [slot, day.registrations.filter((r) => r.break_type === type && r.time_slot === slot)])
              .filter(([, rows]) => rows.length)
              .map(([slot, rows]) => (
                <li key={slot} className="wf-row">
                  <Time className="wf-row__time">{slotStart(slot)}</Time>
                  <span className="wf-row__text">{rows.map((r) => r.agent_name).join(", ")}</span>
                  <span className="wf-avatars" aria-hidden="true">
                    {rows.map((r) => (
                      <Avatar key={r.id} name={r.agent_name} size="sm" />
                    ))}
                  </span>
                </li>
              ))}
          </ul>
        ) : (
          <EmptyState icon={Coffee} title="עוד אין הזמנות להיום" />
        )}
      </Sheet>
      <Sheet
        open={notice && noticeOn}
        onClose={() => setNotice(false)}
        title="שימו לב"
        footer={<Button onClick={() => setNotice(false)}>הבנתי</Button>}
      >
        <p>{day.settings?.shortage_notice_text}</p>
      </Sheet>
    </div>
  );
}
