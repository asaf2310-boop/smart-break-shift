import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { AlertTriangle, Check, CheckCircle2, Info, Loader2, Minus, Plus, RefreshCw, X } from "lucide-react";
import { cn } from "@/lib/utils";

/* ── Artwork ────────────────────────────────────────────── */

export function Waves({ className }) {
  const id = useId();
  return (
    <svg className={cn("wf-waves", className)} viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}a`} x1="0" x2="1">
          <stop offset="0" stopColor="#52ecff" stopOpacity="0" />
          <stop offset=".5" stopColor="#52ecff" stopOpacity=".75" />
          <stop offset="1" stopColor="#9851fa" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#9851fa" stopOpacity=".42" />
          <stop offset="1" stopColor="#6339e8" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M0 168C70 118 128 206 214 160S338 92 400 132V220H0Z" fill={`url(#${id}b)`} />
      <path d="M0 192C84 150 150 214 232 180S350 134 400 158V220H0Z" fill={`url(#${id}b)`} />
      {[0, 9, 18, 27].map((d) => (
        <path
          key={d}
          d={`M0 ${160 + d}C70 ${110 + d} 128 ${198 + d / 2} 214 ${152 + d / 2}S338 ${84 + d} 400 ${124 + d}`}
          fill="none"
          stroke={`url(#${id}a)`}
          strokeWidth={d === 0 ? 1.6 : 0.8}
          vectorEffect="non-scaling-stroke"
          opacity={1 - d / 36}
        />
      ))}
    </svg>
  );
}

/** Original artwork, unaltered: the full logo or its mark and wordmark side by side. */
export function Logo({ compact = false, className }) {
  if (!compact) {
    return <img className={className} src="/workforce/logo.webp" width="530" height="394" alt="AllInCenter" />;
  }
  return (
    <span className={cn("wf-logo", className)} role="img" aria-label="AllInCenter">
      <img src="/workforce/mark.webp" width="428" height="267" alt="" />
      <img src="/workforce/wordmark.webp" width="514" height="69" alt="" />
    </span>
  );
}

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

export function Badge({ tone = "muted", icon: Icon, children, className }) {
  return (
    <span className={cn("wf-badge", `wf-tone--${tone}`, className)}>
      {Icon && <Icon aria-hidden />}
      {children}
    </span>
  );
}

export function IconTile({ icon: Icon, tone = "violet", size }) {
  return (
    <span className={cn("wf-tile", `wf-tile--${tone}`, size && `wf-tile--${size}`)} aria-hidden="true">
      <Icon />
    </span>
  );
}

const AVATAR_TONES = 6;
export function Avatar({ name, size, muted = false }) {
  const text = String(name || "");
  const hash = [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const initials = text.split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
  return (
    <span
      className={cn("wf-avatar", `wf-avatar--${hash % AVATAR_TONES}`, size && `wf-avatar--${size}`, muted && "is-muted")}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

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

/** Segmented tabs with arrow-key navigation. */
export function Segmented({ options, value, onChange, label }) {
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
    <div className="wf-segmented" role="tablist" aria-label={label} ref={ref} onKeyDown={onKeyDown}>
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
      <IconTile icon={AlertTriangle} tone="warn" size="lg" />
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

/* ── Charts ─────────────────────────────────────────────── */

function useDrawOnMount() {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return drawn;
}

const R = 52;
const C = 2 * Math.PI * R;

/** Progress ring. `value` 0–1 is the elapsed part. */
export function Ring({ value, label, children, tone = "cyan", size }) {
  const id = useId();
  const drawn = useDrawOnMount();
  const v = drawn ? Math.min(1, Math.max(0, value)) : 0;
  const [from, to] = tone === "violet" ? ["#d9c2ff", "#9851fa"] : ["#71ede5", "#52ecff"];
  return (
    <div className={cn("wf-ring", size && `wf-ring--${size}`)} role="img" aria-label={label}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r={R} className="wf-ring__track" />
        {value > 0 && (
          <circle
            cx="60"
            cy="60"
            r={R}
            className="wf-ring__bar"
            stroke={`url(#${id})`}
            strokeDasharray={C}
            strokeDashoffset={C * (1 - v)}
          />
        )}
      </svg>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

/** Multi-segment donut. Segments carry a label, so colour is never the only cue. */
export function Donut({ segments, total, caption }) {
  const drawn = useDrawOnMount();
  const visible = segments.filter((s) => s.count > 0);
  const gap = visible.length > 1 ? 5 : 0;
  let offset = 0;
  return (
    <div
      className="wf-ring wf-ring--donut"
      role="img"
      aria-label={`${total} ${caption}: ${visible.map((s) => `${s.label} ${s.count}`).join(", ")}`}
    >
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r={R} className="wf-ring__track" />
        {visible.map((s) => {
          const length = (s.count / total) * C;
          const at = offset;
          offset += length;
          return (
            <circle
              key={s.key}
              cx="60"
              cy="60"
              r={R}
              className="wf-ring__segment"
              stroke={s.color}
              strokeDasharray={`${drawn ? Math.max(1, length - gap) : 0} ${C}`}
              strokeDashoffset={-at - gap / 2}
            />
          );
        })}
      </svg>
      <div aria-hidden="true">
        <strong>{total}</strong>
        <small>{caption}</small>
      </div>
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

export function Meter({ value, max, label }) {
  return (
    <div className="wf-meter" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} aria-label={label}>
      <i style={{ transform: `scaleX(${max ? value / max : 0})` }} />
    </div>
  );
}

/* ── Sheet: bottom sheet on phones, dialog on desktop ───── */

export function Sheet({ open, onClose, title, description, children, footer, wide = false, side = false }) {
  const openedFrom = useRef(null);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="wf-overlay" />
        <Dialog.Content
          className={cn("wf-sheet", wide && "wf-sheet--wide", side && "wf-sheet--side")}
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

export const CheckMark = () => <Check aria-hidden className="wf-check" />;
