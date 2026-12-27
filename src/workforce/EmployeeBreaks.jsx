import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Coffee, Lock, Pencil, UsersRound, X } from "lucide-react";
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
import { BreakCountdown } from "./EmployeeHome";
import { Avatar, Badge, Button, Confirm, EmptyState, ErrorState, IconTile, Notice, Ring, Segmented, Sheet, Skeleton, Time, Waves, toast } from "./ui";

const errorText = (err) =>
  err instanceof BreakRegistrationError ? err.message : "לא הצלחנו לשמור. נסו שוב";

function CurrentBooking({ booking, kind, phase, now, blocked, onEdit, onCancel }) {
  if (!booking) {
    return (
      <section className="wf-hero wf-hero--compact" aria-label={kind.label}>
        <Waves />
        <div className="wf-hero__text">
          <p>{kind.label}</p>
          <h2>עוד לא הזמנתם</h2>
          <div className="wf-hero__sub">{blocked ? "ההזמנה להיום נסגרה" : "בחרו שעה פנויה מהרשימה"}</div>
        </div>
        <span className="wf-hero__icon" aria-hidden="true">
          <Coffee />
        </span>
      </section>
    );
  }
  const start = toMinutes(slotStart(booking.time_slot));
  const wait = start - nowMinutes(now);
  return (
    <section className="wf-hero wf-hero--compact" aria-label="ההזמנה שלי">
      <Waves />
      <div className="wf-hero__text">
        <p>{kind.label}</p>
        <h2>
          <Time>
            {slotStart(booking.time_slot)} – {slotEnd(booking.time_slot)}
          </Time>
        </h2>
        <div className="wf-hero__sub">
          {phase === "now" ? "ההפסקה שלכם עכשיו" : phase === "past" ? "ההפסקה הסתיימה" : `מתחילה בעוד ${durationLabel(wait)}`}
        </div>
        {phase === "next" && !blocked && (
          <div className="wf-hero__actions">
            <Button variant="glass" size="sm" icon={Pencil} onClick={onEdit}>
              שינוי
            </Button>
            <Button variant="glass" size="sm" icon={X} onClick={onCancel}>
              ביטול
            </Button>
          </div>
        )}
      </div>
      {phase === "now" ? (
        <BreakCountdown slot={booking.time_slot} minutes={kind.minutes} size="sm" />
      ) : (
        <Ring size="sm" tone="violet" value={phase === "past" ? 1 : 0} label={phase === "past" ? "הסתיימה" : "הוזמנה"}>
          {phase === "past" ? <Check className="wf-ring__icon" /> : <Coffee className="wf-ring__icon" />}
          <small>{kind.minutes} דקות</small>
        </Ring>
      )}
    </section>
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

  const labels = { mine: "ההזמנה שלי", past: "עבר", full: "מלא", closed: "סגור" };
  const label = selected
    ? booking
      ? `עדכון הפסקה ל־${slotStart(selected)}`
      : `הזמנת הפסקה ל־${slotStart(selected)}`
    : null;

  return (
    <div className={cn("wf-stack", selected && "wf-has-cta")}>
      <div className="wf-title">
        <h1>ההפסקות שלי</h1>
        <p>{longDate(today)}</p>
      </div>
      <Segmented
        label="סוג הפסקה"
        value={type}
        onChange={(v) => {
          setType(v);
          setPicked(null);
        }}
        options={Object.values(BREAKS).map((b) => ({ value: b.type, label: b.tab }))}
      />
      <div className="wf-cols wf-cols--hero-end">
        <div className="wf-stack">
          <CurrentBooking
            booking={booking}
            kind={kind}
            phase={phase}
            now={now}
            blocked={blocked}
            onCancel={() => setCancelling(true)}
            onEdit={() => document.getElementById("wf-slots")?.scrollIntoView({ behavior: "smooth", block: "start" })}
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
        </div>

        <section id="wf-slots" aria-labelledby="wf-slots-title">
          <div className="wf-section-title">
            <h2 id="wf-slots-title">{booking && phase === "next" && !blocked ? "בחירת שעה אחרת" : "שעות להיום"}</h2>
            <small>עד {max} נציגים בשעה</small>
          </div>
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
                </button>
              );
            })}
          </div>
          {pastCount === kind.slots.length && !showPast && <p className="wf-hint">השעות להיום הסתיימו</p>}
          <div className="wf-links">
            <button type="button" className="wf-link" onClick={() => setWho(true)}>
              <UsersRound aria-hidden /> מי כבר נרשם?
            </button>
            {pastCount > 0 && (
              <button type="button" className="wf-link" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
                {showPast ? "הסתרת שעות שעברו" : `שעות שעברו (${pastCount})`}
              </button>
            )}
          </div>
        </section>
      </div>

      {selected && (
        <div className="wf-cta">
          <Button size="lg" icon={Coffee} busy={save.isPending} onClick={() => save.mutate(selected)}>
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
            <IconTile icon={Check} tone="ok" size="lg" />
            <strong>
              <Time>
                {slotStart(done.slot)} – {slotEnd(done.slot)}
              </Time>
            </strong>
            <Badge tone="violet">{done.kind.label}</Badge>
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
