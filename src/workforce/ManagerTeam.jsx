import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { recordAudit } from "./auditLog";
import { Ban, CalendarDays, Coffee, KeyRound, LayoutGrid, Mail, Pencil, Phone, Trash2, UserPlus, UsersRound } from "lucide-react";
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
import { BREAKS, STATUS, breaksOf, slotEnd, slotPhase, slotStart } from "./domain";
import { SearchBox } from "./PeoplePicker";
import { enterDemo, renameInDemoStore } from "./session";
import { Avatar, Badge, Button, Confirm, EmptyState, ErrorState, Field, IconTile, Notice, Sheet, Skeleton, Switch, Time, toast } from "./ui";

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

const Fact = ({ icon, label, children }) => (
  <div className="wf-row">
    <IconTile icon={icon} tone="soft" />
    <span className="wf-row__text">
      <small>{label}</small>
      <strong>{children}</strong>
    </span>
  </div>
);

export default function ManagerTeam() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { session } = useMe();
  const data = useTeamStatus();
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState(null);
  const [dialog, setDialog] = useState(null); // create | edit | password | access | delete | block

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
  const filter = params.get("status") || "all";
  const filters = [
    { key: "all", label: "כולם", count: everyone.length },
    ...["working", "break", "before", "after", "vacation", "off"].map((key) => ({ key, label: STATUS[key].label })),
    { key: "unpublished", label: "ללא סידור" },
    { key: "blocked", label: "חסומים" },
  ]
    .map((f) => ({ ...f, count: f.count ?? everyone.filter((u) => u.key === f.key).length }))
    .filter((f) => f.count > 0 || f.key === filter);
  const shown = everyone.filter((u) => (filter === "all" || u.key === filter) && u.name.includes(query.trim()));
  const user = everyone.find((u) => u.id === openId) || null;
  const self = user && user.id === session?.userId;
  const badge = (u) =>
    u.isAdmin
      ? { tone: "violet", label: "ניהול" }
      : u.blocked
        ? { tone: "danger", label: "חסום" }
        : u.key === "unpublished"
          ? { tone: "muted", label: "ללא סידור" }
          : { tone: STATUS[u.key].tone, label: STATUS[u.key].one };
  const shiftText = (u) => u.status?.shift && `${u.status.shift.start} – ${u.status.shift.end}`;

  return (
    <div className="wf-stack">
      <div className="wf-title wf-title--row">
        <div>
          <h1>הצוות</h1>
          <p>{people.length} נציגים פעילים</p>
        </div>
        <Button icon={UserPlus} size="md" onClick={() => setDialog("create")}>
          הוספת נציג
        </Button>
      </div>
      <SearchBox value={query} onChange={setQuery} label="חיפוש לפי שם" />
      <div className="wf-filters" role="group" aria-label="סינון לפי מצב">
        {filters.map((f) => (
          <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setParams(f.key === "all" ? {} : { status: f.key }, { replace: true })}>
            {f.label} <b>{f.count}</b>
          </button>
        ))}
      </div>
      {shown.length ? (
        <ul className="wf-card wf-list wf-team">
          {shown.map((u) => {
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
                        "ניהול המוקד"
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
                  <Badge tone={b.tone}>{b.label}</Badge>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="wf-card">
          <EmptyState
            icon={UsersRound}
            title="לא נמצאו נציגים"
            action={
              <Button
                variant="soft"
                onClick={() => {
                  setQuery("");
                  setParams({}, { replace: true });
                }}
              >
                הצגת כל הצוות
              </Button>
            }
          />
        </div>
      )}

      {user && !dialog && (
        <Sheet open side onClose={() => setOpenId(null)} title={user.name} description={user.isAdmin ? "ניהול המוקד" : "צוות המוקד"}>
          <div className="wf-persona">
            <Avatar name={user.name} size="xl" muted={user.blocked} />
            <Badge tone={badge(user).tone}>{badge(user).label}</Badge>
          </div>
          <div className="wf-card wf-list">
            {!user.isAdmin && (
              <>
                <Fact icon={CalendarDays} label="משמרת היום">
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
              <IconTile icon={Pencil} tone="violet-soft" /> עריכת פרטים
            </button>
            <button type="button" onClick={() => setDialog("access")}>
              <IconTile icon={LayoutGrid} tone="cyan-soft" /> הרשאות
            </button>
            <button type="button" onClick={() => setDialog("password")}>
              <IconTile icon={KeyRound} tone="soft" /> איפוס סיסמה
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
