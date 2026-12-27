import { useId, useRef, useSyncExternalStore } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { AlertTriangle, CheckCircle2, Info, Loader2, Minus, Plus, RefreshCw, X } from "lucide-react";
import { cn } from "@/lib/utils";

/* ── Brand ──────────────────────────────────────────────── */

/** The official logo, whole and unaltered. */
export const Logo = ({ className }) => <img className={className} src="/workforce/logo.webp" width="530" height="394" alt="AllInCenter" />;

const CLOCK_TICKS = Array.from({ length: 72 }, (_, i) => ({
  angle: i * 5,
  inner: i % 6 ? 40 : 54,
  color: i < 27 ? "#66e1c4" : i < 51 ? "#788bff" : "#354865",
}));

/** Entrance illustration: a working day read around a clock face. */
export const ClockArt = () => (
  <svg viewBox="0 0 240 240" fill="none" strokeLinecap="round" aria-hidden="true">
    {CLOCK_TICKS.map((t) => (
      <path key={t.angle} d={`M120 14V${t.inner}`} stroke={t.color} style={{ strokeWidth: 4 }} transform={`rotate(${t.angle} 120 120)`} />
    ))}
    <path d="M86 86L120 120L164 96" stroke="#fff" strokeLinejoin="round" style={{ strokeWidth: 5 }} />
    <circle cx="120" cy="120" r="6" fill="#66e1c4" stroke="#11203a" style={{ strokeWidth: 3 }} />
  </svg>
);

/* ── Basics ─────────────────────────────────────────────── */

export function Button({ variant = "primary", size, busy = false, icon: Icon, className, children, ...props }) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || busy}
      aria-busy={busy || undefined}
      className={cn("wf-btn", `wf-btn--${variant}`, size && `wf-btn--${size}`, className)}
    >
      {busy ? <Loader2 className="wf-spin" aria-hidden /> : Icon && <Icon aria-hidden />}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Badge({ tone = "muted", icon: Icon, live = false, children }) {
  return (
    <span className={cn("wf-badge", `wf-tone--${tone}`, live && "is-live")}>
      {Icon && <Icon aria-hidden />}
      {children}
    </span>
  );
}

export function IconTile({ icon: Icon, tone = "blue", size }) {
  return (
    <span className={cn("wf-tile", `wf-tile--${tone}`, size && `wf-tile--${size}`)} aria-hidden="true">
      <Icon />
    </span>
  );
}

const AVATAR_TONES = 3;
// The manager screens have five tones. The seed keeps the demo team visually distinct.
const personTone = (text) => {
  let h = 8399;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return (h >>> 8) % 5;
};
export function Avatar({ name, size, muted = false }) {
  const text = String(name || "");
  const hash = [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const initials = text.split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
  return (
    <span
      className={cn("wf-avatar", `wf-avatar--${hash % AVATAR_TONES}`, `wf-avatar--p${personTone(text)}`, size && `wf-avatar--${size}`, muted && "is-muted")}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

/** Day-of-month square that opens a dated row. */
export const DateTile = ({ date, active = false, tone }) => (
  <span className={cn("wf-date", active && "is-today", tone && `is-${tone}`)} aria-hidden="true">
    {Number(date.slice(8))}
  </span>
);

/** Keeps "08:00 – 16:00" in reading order inside Hebrew text. */
export const Time = ({ children, className }) => (
  <bdi dir="ltr" className={cn("wf-num", className)}>
    {children}
  </bdi>
);

export function SectionTitle({ children, action, id }) {
  return (
    <div className="wf-section-title">
      <h2 id={id}>{children}</h2>
      {action}
    </div>
  );
}

export function Notice({ tone = "info", icon: Icon = Info, children, action }) {
  return (
    <div className={cn("wf-notice", `wf-tone--${tone}`)}>
      <Icon aria-hidden />
      <div>{children}</div>
      {action}
    </div>
  );
}

export function Switch({ checked, onChange, label, hint, disabled }) {
  const id = useId();
  return (
    <div className="wf-switch-row">
      <label htmlFor={id}>
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </label>
      <SwitchPrimitive.Root id={id} className="wf-switch" checked={checked} disabled={disabled} onCheckedChange={onChange} dir="ltr">
        <SwitchPrimitive.Thumb />
      </SwitchPrimitive.Root>
    </div>
  );
}

export function Stepper({ label, value, onChange, min = 1, max = 99 }) {
  return (
    <div className="wf-stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <div>
        <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`הוספה: ${label}`}>
          <Plus aria-hidden />
        </button>
        <output aria-live="polite">{value}</output>
        <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`הפחתה: ${label}`}>
          <Minus aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function Field({ label, error, children }) {
  return (
    <label className="wf-field">
      <span>{label}</span>
      {children}
      {error && <em role="alert">{error}</em>}
    </label>
  );
}

/** Tabs with arrow-key navigation. `line` is the quieter, second-level look. */
export function Segmented({ options, value, onChange, label, line = false }) {
  const ref = useRef(null);
  const onKeyDown = (e) => {
    // RTL: the left arrow moves to the next tab.
    const step = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const at = Math.max(0, options.findIndex((o) => o.value === value));
    const next = (at + step + options.length) % options.length;
    onChange(options[next].value);
    ref.current?.querySelectorAll("button")[next]?.focus();
  };
  const none = !options.some((o) => o.value === value);
  return (
    <div className={cn("wf-segmented", line && "wf-segmented--line")} role="tablist" aria-label={label} ref={ref} onKeyDown={onKeyDown}>
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active || (none && i === 0) ? 0 : -1}
            className={cn(active && "is-active")}
            onClick={() => onChange(o.value)}
          >
            {o.icon && <o.icon aria-hidden />}
            {o.label}
            {o.count > 0 && <b aria-label={`${o.count} ממתינים`}>{o.count}</b>}
          </button>
        );
      })}
    </div>
  );
}

/* ── States ─────────────────────────────────────────────── */

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="wf-empty">
      <IconTile icon={Icon} tone="soft" size="lg" />
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ onRetry, title = "לא הצלחנו לטעון את הנתונים" }) {
  return (
    <div className="wf-empty" role="alert">
      <IconTile icon={AlertTriangle} tone="amber" size="lg" />
      <strong>{title}</strong>
      <p>אפשר לנסות שוב. אם זה חוזר, רעננו את המסך.</p>
      {onRetry && (
        <Button variant="soft" icon={RefreshCw} onClick={() => onRetry()}>
          ניסיון נוסף
        </Button>
      )}
    </div>
  );
}

export function Skeleton({ rows = 3, hero = false }) {
  return (
    <div className="wf-skeleton" role="status">
      <span className="sr-only">טוען…</span>
      {hero && <i className="is-hero" />}
      {Array.from({ length: rows }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  );
}

/* ── Live state ─────────────────────────────────────────── */

const TICK_MINUTES = 10;

/**
 * The shift as a rule: one tick per ten minutes, a taller one on every full hour.
 * All values are minutes since midnight. `breaks` are the person's booked breaks.
 */
export function ShiftTimeline({ start, end, now, breaks = [], label }) {
  const ticks = Array.from({ length: Math.round((end - start) / TICK_MINUTES) + 1 }, (_, i) => start + i * TICK_MINUTES);
  const live = now > start && now < end;
  return (
    <div className="wf-ruler" role="img" aria-label={label}>
      {ticks.map((t) => (
        <i
          key={t}
          className={cn(t % 60 === 0 && "is-hour", t <= now && "is-past", breaks.some((b) => t >= b.start && t < b.end) && "is-break")}
        />
      ))}
      {live && <span className="wf-ruler__now" style={{ left: `${((now - start) / (end - start)) * 100}%` }} />}
    </div>
  );
}

// Beyond this size one segment per person is too thin to count.
const MAX_SEGMENTS = 24;

/** One segment per person, grouped by state. The legend beside it names every colour. */
export function Segments({ groups, label, light = false }) {
  const total = groups.reduce((n, g) => n + g.count, 0);
  const style = (g) => ({ "--c": g.color });
  return (
    <div className={cn("wf-segments", light && "wf-segments--light")} role="img" aria-label={label}>
      {groups.flatMap((g) =>
        total > MAX_SEGMENTS
          ? g.count > 0 && <i key={g.key} className={cn(g.hollow && "is-hollow")} style={{ ...style(g), flexGrow: g.count }} />
          : Array.from({ length: g.count }, (_, i) => <i key={`${g.key}${i}`} className={cn(g.hollow && "is-hollow")} style={style(g)} />)
      )}
    </div>
  );
}

/** Capacity as countable pips: filled = taken. */
export function Capacity({ taken, max }) {
  return (
    <span className="wf-capacity" aria-hidden="true">
      {Array.from({ length: Math.max(max, taken) }, (_, i) => (
        <i key={i} className={cn(i < taken && "is-taken")} />
      ))}
    </span>
  );
}

/* ── Sheet: bottom sheet on phones, dialog on desktop ───── */

export function Sheet({ open, onClose, title, description, children, footer, side = false }) {
  const openedFrom = useRef(null);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="wf-overlay" />
        <Dialog.Content
          className={cn("wf-sheet", side && "wf-sheet--side")}
          dir="rtl"
          {...(description ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={(e) => {
            // Focus the sheet, not the first field: keeps the phone keyboard closed.
            e.preventDefault();
            openedFrom.current = document.activeElement;
            e.currentTarget.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (openedFrom.current?.isConnected) openedFrom.current.focus({ preventScroll: true });
          }}
        >
          <span className="wf-sheet__grip" aria-hidden="true" />
          <header>
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              {description && <Dialog.Description>{description}</Dialog.Description>}
            </div>
            <Dialog.Close className="wf-icon-btn" aria-label="סגירה">
              <X aria-hidden />
            </Dialog.Close>
          </header>
          <div className="wf-sheet__body">{children}</div>
          {footer && <footer>{footer}</footer>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Confirm({ open, onClose, onConfirm, title, children, confirmLabel, danger = false, busy = false }) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant={danger ? "danger" : "primary"} busy={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            חזרה
          </Button>
        </>
      }
    >
      {children}
    </Sheet>
  );
}

/* ── Toasts ─────────────────────────────────────────────── */

let toasts = [];
let toastId = 0;
const toastListeners = new Set();
const setToasts = (next) => {
  toasts = next;
  toastListeners.forEach((l) => l());
};
const dismissToast = (id) => setToasts(toasts.filter((t) => t.id !== id));

export function toast(title, { description, tone = "ok" } = {}) {
  toastId += 1;
  const id = toastId;
  setToasts([{ id, title, description, tone }]);
  setTimeout(() => dismissToast(id), tone === "danger" ? 6000 : 3800);
}

export function Toaster() {
  const items = useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => toasts
  );
  return (
    <div className="wf-toasts" aria-live="polite" role="status">
      {items.map((t) => (
        <button key={t.id} type="button" className={`wf-toast wf-toast--${t.tone}`} onClick={() => dismissToast(t.id)}>
          {t.tone === "danger" ? <AlertTriangle aria-hidden /> : <CheckCircle2 aria-hidden />}
          <span>
            <strong>{t.title}</strong>
            {t.description && <small>{t.description}</small>}
          </span>
        </button>
      ))}
    </div>
  );
}
