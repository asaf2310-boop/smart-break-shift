import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { recordAudit } from "./auditLog";
import { Ban, CalendarDays, Check, ChevronDown, ChevronLeft, Coffee, KeyRound, LayoutGrid, ListFilter, Mail, Pencil, Phone, Trash2, UserRoundPlus, UsersRound, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { AGENT_MODULES, AGENT_MODULE_IDS, modulesForPicker } from "@/constants/agentModules";
import { PASSWORD_MIN_LENGTH, PASSWORD_MIN_LENGTH_MSG } from "@/lib/agentAuth";
import { formatAgentPhoneDisplay, normalizeAgentPhone } from "@/lib/agentPhone";
import {
  adminSetManagedAgentPassword,
  createManagedAgent,
  deleteManagedAgent,
  setManagedAgentBlocked,
  updateManagedAgent,
  updateManagedAgentModules,
} from "@/lib/agentsApi";
import { useMe, useTeamStatus } from "./data";
import { BREAKS, STATUS, breaksOf, countLabel, slotEnd, slotPhase, slotStart } from "./domain";
import { ManagerHero } from "./ManagerUI";
import { SearchBox } from "./PeoplePicker";
import { enterDemo, renameInDemoStore } from "./session";
import { Avatar, Badge, Button, Confirm, EmptyState, ErrorState, Field, IconTile, Notice, SectionTitle, Sheet, Skeleton, Switch, Time, toast } from "./ui";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function PersonForm({ user, others, onClose }) {
  const queryClient = useQueryClient();
  const { session } = useMe();
  const [form, setForm] = useState({
    name: user?.name || "",
    email: user?.email || "",
    phone: formatAgentPhoneDisplay(user?.phone || "") || "",
  });
  const [errors, setErrors] = useState({});
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const save = useMutation({
    mutationFn: async () => {
      const name = form.name.trim().replace(/\s+/g, " ");
      const data = { name, email: form.email, phone: form.phone };
      if (!user) return createManagedAgent(data);
      const saved = await updateManagedAgent(user.id, data);
      renameInDemoStore(user.name, name);
      return saved;
    },
    onSuccess: () => {
      recordAudit(user ? "admin_agent_update" : "admin_agent_create", form.name.trim());
      toast(user ? "הפרטים עודכנו" : "הנציג נוסף לצוות");
      onClose();
      // Keeps the manager's own name current in the header.
      if (user && user.id === session?.userId && user.name !== form.name.trim()) enterDemo("manager");
    },
    onError: (err) =>
      err.message === "email_exists"
        ? setErrors({ email: "כתובת המייל כבר קיימת בצוות" })
        : toast("לא הצלחנו לשמור. נסו שוב", { tone: "danger" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["managed-agents"] }),
  });
  const submit = (e) => {
    e.preventDefault();
    const next = {};
    const name = form.name.trim().replace(/\s+/g, " ");
    if (name.length < 2) next.name = "יש להזין שם";
    // Bookings are stored by name, so two people cannot share one.
    else if (others.some((o) => o.name === name)) next.name = "כבר יש בצוות נציג בשם הזה";
    if (!EMAIL.test(form.email.trim())) next.email = "יש להזין כתובת מייל תקינה";
    if (form.phone.trim() && !/^0\d{8,9}$/.test(String(normalizeAgentPhone(form.phone)).replace(/^\+?972/, "0"))) next.phone = "מספר הטלפון לא תקין";
    setErrors(next);
    if (!Object.keys(next).length) save.mutate();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={user ? "עריכת פרטים" : "הוספת נציג"}
      footer={
        <Button type="submit" form="wf-person" busy={save.isPending}>
          {user ? "שמירה" : "הוספה לצוות"}
        </Button>
      }
    >
      <form id="wf-person" onSubmit={submit} noValidate className="wf-form">
        <Field label="שם מלא" error={errors.name}>
          <input className="wf-input" value={form.name} onChange={set("name")} autoComplete="off" aria-invalid={Boolean(errors.name)} />
        </Field>
        <Field label="מייל" error={errors.email}>
          <input className="wf-input" type="email" dir="ltr" value={form.email} onChange={set("email")} autoComplete="off" aria-invalid={Boolean(errors.email)} />
        </Field>
        <Field label="טלפון נייד" error={errors.phone}>
          <input className="wf-input" type="tel" dir="ltr" value={form.phone} onChange={set("phone")} autoComplete="off" aria-invalid={Boolean(errors.phone)} />
        </Field>
        <p className="wf-hint">בדמו כדאי להשתמש בפרטים בדויים. הם נשמרים בדפדפן הזה בלבד.</p>
      </form>
    </Sheet>
  );
}

function PasswordForm({ user, onClose }) {
  const [password, setPassword] = useState("");
  const [force, setForce] = useState(true);
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => adminSetManagedAgentPassword(user.id, password, { forceSetup: force }),
    onSuccess: () => {
      recordAudit("admin_set_password", user.name);
      toast("הסיסמה עודכנה");
      onClose();
    },
    onError: () => toast("לא הצלחנו לעדכן. נסו שוב", { tone: "danger" }),
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title="איפוס סיסמה"
      description={user.name}
      footer={
        <Button type="submit" form="wf-password" busy={save.isPending}>
          עדכון הסיסמה
        </Button>
      }
    >
      <form
        id="wf-password"
        className="wf-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (password.length < PASSWORD_MIN_LENGTH) setError(PASSWORD_MIN_LENGTH_MSG);
          else save.mutate();
        }}
      >
        <Field label="סיסמה זמנית" error={error}>
          <input className="wf-input" type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        </Field>
        <div className="wf-card wf-list">
          <Switch label="בחירת סיסמה חדשה בכניסה הבאה" checked={force} onChange={setForce} />
        </div>
      </form>
    </Sheet>
  );
}

function AccessForm({ user, onClose }) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState(modulesForPicker(user.modules));
  const save = useMutation({
    mutationFn: () => updateManagedAgentModules(user.id, selected),
    onSuccess: () => {
      recordAudit("admin_agent_modules", user.name, selected.map((id) => AGENT_MODULES[id].label).join(", ") || "ללא גישה");
      toast("ההרשאות עודכנו", { description: "יחולו בכניסה הבאה" });
      onClose();
    },
    onError: () => toast("לא הצלחנו לעדכן. נסו שוב", { tone: "danger" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["managed-agents"] }),
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title="הרשאות"
      description={user.name}
      footer={
        <Button busy={save.isPending} onClick={() => save.mutate()}>
          שמירה
        </Button>
      }
    >
      <div className="wf-card wf-list">
        {AGENT_MODULE_IDS.map((id) => (
          <Switch
            key={id}
            label={AGENT_MODULES[id].label}
            checked={selected.includes(id)}
            onChange={(on) => setSelected((s) => (on ? [...s, id] : s.filter((m) => m !== id)))}
          />
        ))}
      </div>
    </Sheet>
  );
}

const Fact = ({ icon, label, children, end }) => (
  <div className="wf-row">
    <IconTile icon={icon} tone="soft" />
    <span className="wf-row__text">
      <small>{label}</small>
      <strong>{children}</strong>
    </span>
    {end}
  </div>
);

// The panel sums every active employee into four groups; the menu keeps the exact states.
const GROUPS = {
  working: { label: "זמינים", tone: "mint", keys: ["working"] },
  break: { label: "בהפסקה", tone: "amber", keys: ["break"] },
  vacation: { label: "בחופש", keys: ["vacation"] },
  offshift: { label: "מחוץ למשמרת", tone: "low", keys: ["before", "after", "off", "unpublished"] },
};

function FilterSheet({ filters, value, onPick, onClose }) {
  return (
    <Sheet open onClose={onClose} title="סינון לפי מצב">
      <div className="wf-options" role="group" aria-label="סינון לפי מצב">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            className="wf-option wf-option--row"
            aria-pressed={value === f.key}
            onClick={() => {
              onPick(f.key);
              onClose();
            }}
          >
            <strong>{f.label}</strong>
            <b>{f.count}</b>
            {value === f.key && <Check aria-hidden />}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export default function ManagerTeam() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { session } = useMe();
  const data = useTeamStatus();
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState(null);
  const [dialog, setDialog] = useState(null); // create | edit | password | access | delete | block
  const [filtering, setFiltering] = useState(false);

  const change = useMutation({
    mutationFn: ({ fn }) => fn(),
    onSuccess: (_, { message, action, close }) => {
      recordAudit(action, user.name);
      toast(message);
      setDialog(null);
      if (close) setOpenId(null);
    },
    onError: () => toast("לא הצלחנו לשמור. נסו שוב", { tone: "danger" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["managed-agents"] }),
  });

  if (data.isError) return <ErrorState onRetry={data.refetch} />;
  if (data.isPending) return <Skeleton rows={6} />;

  const { now, today, breakDay, people, team } = data;
  const statusOf = new Map(people.map((p) => [p.name, p.status]));
  const everyone = team.rows
    .filter((u) => u.active !== false)
    .map((u) => ({
      ...u,
      key: u.isAdmin ? "manager" : u.blocked ? "blocked" : statusOf.get(u.name)?.key || "off",
      status: u.isAdmin || u.blocked ? null : statusOf.get(u.name),
      nextBreak: breaksOf(breakDay.registrations, u.name).find((r) => slotPhase(r.time_slot, today, now) === "next"),
    }))
    .sort((a, b) => Number(a.isAdmin) - Number(b.isAdmin) || a.name.localeCompare(b.name, "he"));
  const members = everyone.filter((u) => !u.isAdmin).length;
  const matches = (u, key) => key === "all" || (GROUPS[key]?.keys || [key]).includes(u.key);
  const asked = params.get("status");
  const filter = GROUPS[asked] || STATUS[asked] || ["unpublished", "blocked"].includes(asked) ? asked : "all";
  const filters = [
    { key: "all", label: "כולם", count: members },
    ...Object.entries(GROUPS).map(([key, { label }]) => ({ key, label })),
    ...["before", "after", "off"].map((key) => ({ key, label: STATUS[key].label })),
    { key: "unpublished", label: "ללא סידור" },
    { key: "blocked", label: "חסומים" },
  ]
    .map((f) => ({ ...f, count: f.count ?? everyone.filter((u) => matches(u, f.key)).length }))
    // An exact state that is the whole "off shift" group would only repeat it.
    .filter((f, _, all) =>
      GROUPS[f.key] || f.key === filter || (f.count > 0 && !(GROUPS.offshift.keys.includes(f.key) && f.count === all.find((g) => g.key === "offshift").count))
    );
  const pick = (key) => setParams(key === "all" ? {} : { status: key }, { replace: true });
  const current = filters.find((f) => f.key === filter);
  const shown = everyone.filter((u) => matches(u, filter) && u.name.includes(query.trim()));
  const clear = () => {
    setQuery("");
    pick("all");
  };
  const user = everyone.find((u) => u.id === openId) || null;
  const self = user && user.id === session?.userId;
  const badge = (u) =>
    u.isAdmin
      ? { tone: "info", label: "ניהול" }
      : u.blocked
        ? { tone: "danger", label: "חסום" }
        : u.key === "unpublished"
          ? { tone: "muted", label: "ללא סידור" }
          : { tone: STATUS[u.key].tone, label: u.key === "working" ? "זמין/ה" : STATUS[u.key].one };
  const shiftText = (u) => u.status?.shift && `${u.status.shift.start} – ${u.status.shift.end}`;

  // The manager account is listed apart: it is not one of the employees being counted.
  const agents = shown.filter((u) => !u.isAdmin);
  const admins = shown.filter((u) => u.isAdmin);
  const row = (u) => {
    const b = badge(u);
    return (
      <li key={u.id}>
        <button type="button" className={cn("wf-row wf-row--link", u.blocked && "is-past")} onClick={() => setOpenId(u.id)}>
          <Avatar name={u.name} muted={u.blocked} />
          <span className="wf-row__text">
            <strong>
              {u.name}
              {u.id === session?.userId && <small> (אתם)</small>}
            </strong>
            <small>
              {shiftText(u) ? (
                <>
                  {u.status.shift.label} · <Time>{shiftText(u)}</Time>
                </>
              ) : u.isAdmin ? (
                "לא נכלל במניין הנציגים"
              ) : u.key === "vacation" ? (
                "חופשה מאושרת"
              ) : (
                "ללא משמרת היום"
              )}
            </small>
          </span>
          <span className="wf-team__break">
            {u.nextBreak && u.status?.shift && (
              <>
                הפסקה ב־<Time>{slotStart(u.nextBreak.time_slot)}</Time>
              </>
            )}
          </span>
          <Badge live tone={b.tone}>
            {b.label}
          </Badge>
          <ChevronLeft aria-hidden />
        </button>
      </li>
    );
  };

  return (
    <div className="wf-stack">
      <ManagerHero
        title="הצוות שלי"
        label="מצב הצוות"
        sub={
          <>
            <UsersRound aria-hidden />
            {countLabel(people.length, "נציג פעיל אחד", "נציגים פעילים")}
            {members > people.length && ` מתוך ${members}`}
          </>
        }
        action={
          <button type="button" className="wf-glass" onClick={() => setDialog("create")}>
            <span>
              <UserRoundPlus aria-hidden /> הוספת נציג
            </span>
          </button>
        }
        metrics={Object.entries(GROUPS).map(([key, g]) => ({
          key,
          label: g.label,
          tone: g.tone,
          value: filters.find((f) => f.key === key).count,
          pressed: filter === key,
          onClick: () => pick(filter === key ? "all" : key),
        }))}
      />
      <SearchBox
        value={query}
        onChange={setQuery}
        label="חיפוש לפי שם"
        action={
          <button type="button" className="wf-icon-btn" onClick={() => setFiltering(true)} aria-label="אפשרויות סינון">
            <ListFilter aria-hidden />
          </button>
        }
      />
      <div className="wf-only-desktop">
        <div className="wf-filters" role="group" aria-label="סינון לפי מצב">
          {filters.map((f) => (
            <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => pick(f.key)}>
              {f.label} <b>{f.count}</b>
            </button>
          ))}
        </div>
      </div>
      <section>
        <SectionTitle
          action={
            <button type="button" className="wf-link wf-filterlink" onClick={() => setFiltering(true)}>
              סינון לפי מצב <ChevronDown aria-hidden />
            </button>
          }
        >
          {filter === "all" ? "כל הנציגים" : current.label}
        </SectionTitle>
        {filter !== "all" && (
          <button type="button" className="wf-clearfilter" onClick={() => pick("all")}>
            <X aria-hidden /> ניקוי הסינון ({current.count})
          </button>
        )}
        {agents.length > 0 && <ul className="wf-card wf-list wf-team">{agents.map(row)}</ul>}
        {admins.length > 0 && (
          <>
            <h3 className="wf-sublabel">ניהול המוקד</h3>
            <ul className="wf-card wf-list wf-team">{admins.map(row)}</ul>
          </>
        )}
        {!shown.length && (
          <div className="wf-card">
            <EmptyState
              icon={UsersRound}
              title="לא נמצאו נציגים"
              action={
                <Button variant="soft" onClick={clear}>
                  הצגת כל הצוות
                </Button>
              }
            />
          </div>
        )}
      </section>

      {filtering && <FilterSheet filters={filters} value={filter} onPick={pick} onClose={() => setFiltering(false)} />}
      {user && !dialog && (
        <Sheet open side onClose={() => setOpenId(null)} title={
            <span className="wf-sheet__who">
              <Avatar name={user.name} muted={user.blocked} /> {user.name}
            </span>
          } description={user.isAdmin ? "ניהול המוקד" : "צוות המוקד"}>
          <div className="wf-card wf-list">
            {!user.isAdmin && (
              <>
                <Fact icon={CalendarDays} label="משמרת היום" end={<Badge tone={badge(user).tone}>{badge(user).label}</Badge>}>
                  {shiftText(user) ? <Time>{shiftText(user)}</Time> : user.key === "vacation" ? "חופשה" : "אין"}
                </Fact>
                <Fact icon={Coffee} label={user.key === "break" ? "בהפסקה" : "ההפסקה הבאה"}>
                  {user.key === "break" ? (
                    <>
                      עד <Time>{slotEnd(user.status.current.time_slot)}</Time>
                    </>
                  ) : user.nextBreak ? (
                    <>
                      {BREAKS[user.nextBreak.break_type].label} · <Time>{slotStart(user.nextBreak.time_slot)}</Time>
                    </>
                  ) : (
                    "אין"
                  )}
                </Fact>
              </>
            )}
            <Fact icon={Phone} label="טלפון">
              <Time>{formatAgentPhoneDisplay(user.phone) || "–"}</Time>
            </Fact>
            <Fact icon={Mail} label="מייל">
              <Time>{user.email || "–"}</Time>
            </Fact>
          </div>
          <div className="wf-actions wf-actions--sheet">
            <button type="button" onClick={() => setDialog("edit")}>
              <Pencil aria-hidden /> עריכת פרטים
            </button>
            <button type="button" onClick={() => setDialog("access")}>
              <LayoutGrid aria-hidden /> הרשאות
            </button>
            <button type="button" onClick={() => setDialog("password")}>
              <KeyRound aria-hidden /> איפוס סיסמה
            </button>
          </div>
          {self ? (
            <Notice tone="info">אי אפשר לחסום או למחוק את החשבון שלכם.</Notice>
          ) : (
            <div className="wf-danger-zone">
              <Button variant="outline" icon={Ban} onClick={() => setDialog("block")}>
                {user.blocked ? "ביטול החסימה" : "חסימה"}
              </Button>
              <Button variant="danger-soft" icon={Trash2} onClick={() => setDialog("delete")}>
                מחיקה
              </Button>
            </div>
          )}
        </Sheet>
      )}

      {dialog === "create" && <PersonForm others={everyone} onClose={() => setDialog(null)} />}
      {user && dialog === "edit" && <PersonForm user={user} others={everyone.filter((u) => u.id !== user.id)} onClose={() => setDialog(null)} />}
      {user && dialog === "password" && <PasswordForm user={user} onClose={() => setDialog(null)} />}
      {user && dialog === "access" && <AccessForm user={user} onClose={() => setDialog(null)} />}
      {user && !self && (
        <Confirm
          open={dialog === "block" || dialog === "delete"}
          onClose={() => setDialog(null)}
          busy={change.isPending}
          danger={dialog === "delete" || !user.blocked}
          title={dialog === "delete" ? `למחוק את ${user.name}?` : user.blocked ? `לבטל את החסימה של ${user.name}?` : `לחסום את ${user.name}?`}
          confirmLabel={dialog === "delete" ? "מחיקה" : user.blocked ? "ביטול החסימה" : "חסימה"}
          onConfirm={() =>
            dialog === "delete"
              ? change.mutate({ fn: () => deleteManagedAgent(user.id), message: "הנציג נמחק", action: "admin_agent_delete", close: true })
              : change.mutate({
                  fn: () => setManagedAgentBlocked(user.id, !user.blocked),
                  action: user.blocked ? "admin_agent_unblock" : "admin_agent_block",
                  message: user.blocked ? "החסימה בוטלה" : "הנציג נחסם",
                })
          }
        >
          <p>
            {dialog === "delete"
              ? "אי אפשר לבטל את הפעולה, אלא באיפוס הדמו."
              : user.blocked
                ? "אפשר יהיה להתחבר ולשבץ שוב."
                : "לא ניתן יהיה להתחבר או לשבץ למשמרות חדשות."}
          </p>
        </Confirm>
      )}
    </div>
  );
}
