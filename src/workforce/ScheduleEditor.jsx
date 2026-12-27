import { useEffect, useMemo, useState } from "react";
import { addDays } from "date-fns";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarPlus, Check, Clock, MessageSquare, Palmtree, PenLine, Plus, RotateCcw, Send, Sparkles, Sun, Sunset, X } from "lucide-react";
import { dataClient } from "@/api/client";
import { cn } from "@/lib/utils";
import {
  SCHEDULE_DUPLICATE_DAY_MESSAGE,
  findSameDayDuplicateAssignments,
  formatDateStr,
  getAgentsAvailableForScheduleAdd,
  getWeekDays,
  isAgentOnApprovedVacation,
  isAgentShiftUnavailable,
  validateScheduleAssignment,
} from "@/constants/scheduling";
import { buildAutoSchedule } from "@/lib/autoSchedule";
import { getDemoScheduleSmsLog, resendScheduleSmsNotifications, sendScheduleSmsNotifications } from "@/lib/scheduleSms";
import { refreshScheduleQueriesAfterPublish } from "@/lib/shiftScheduleQuery";
import { recordAudit } from "./auditLog";
import { useTeam, useToday, useUnavailabilities, useVacations, useWeekShifts } from "./data";
import { clockLabel, countLabel, dayName, isHolidayEve, longDate, numericDate, shiftInfo, weekMonth, weekRange } from "./domain";
import PeoplePicker from "./PeoplePicker";
import { Avatar, Badge, Button, Confirm, EmptyState, ErrorState, Notice, Sheet, Skeleton, Switch, Time, toast } from "./ui";

const shiftTypes = (dateStr) => (isHolidayEve(dateStr) ? ["holiday_eve"] : ["morning", "evening"]);
const SHIFT_ICONS = { morning: Sun, evening: Sunset, holiday_eve: Sun };
const cellKey = (dateStr, type) => `${dateStr}|${type}`;
const allKeys = (days) => days.flatMap((d) => shiftTypes(d).map((t) => cellKey(d, t)));

function mapFromRows(days, rows) {
  const map = Object.fromEntries(allKeys(days).map((k) => [k, []]));
  for (const r of rows) {
    const key = cellKey(r.date, isHolidayEve(r.date) ? "holiday_eve" : r.shift_type);
    if (map[key] && !map[key].includes(r.agent_name)) map[key].push(r.agent_name);
  }
  return map;
}
const signature = (map) =>
  Object.keys(map)
    .sort()
    .map((k) => `${k}:${[...map[k]].sort().join(",")}`)
    .join(";");
const recordsOf = (map) =>
  Object.entries(map).flatMap(([key, names]) => {
    const [date, type] = key.split("|");
    // A holiday eve has one short shift, stored as "morning" like in the existing app.
    return names.map((agent_name) => ({ agent_name, date, shift_type: type === "holiday_eve" ? "morning" : type }));
  });

const draftKey = (from) => `wf-draft:${from}`;
function readDraft(from) {
  try {
    return JSON.parse(sessionStorage.getItem(draftKey(from))) || null;
  } catch {
    return null;
  }
}

/** Simulated updates to the team, and sending them again without changing the schedule. */
function SmsLog({ records, weekStart }) {
  const [open, setOpen] = useState(false);
  const resend = useMutation({
    mutationFn: () => resendScheduleSmsNotifications(records),
    onSuccess: ({ sent }) => {
      const people = countLabel(sent.length, "נציג אחד", "נציגים");
      recordAudit("send_schedule_sms", `שבוע ${weekRange(weekStart)}`, `שליחה חוזרת · ${people}`);
      toast("העדכון נשלח שוב", { description: `הדמיה: ${people}. לא נשלחה הודעה אמיתית` });
    },
    onError: () => toast("לא הצלחנו לשלוח. נסו שוב", { tone: "danger" }),
  });
  const log = getDemoScheduleSmsLog();
  if (!log.length && !records.length) return null;
  return (
    <>
      <button type="button" className="wf-link" onClick={() => setOpen(true)}>
        <MessageSquare aria-hidden /> עדכונים לנציגים (הדמיה)
      </button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="עדכונים לנציגים"
        description="הדמיה בלבד, לא נשלחות הודעות אמיתיות"
        footer={
          records.length > 0 && (
            <Button icon={Send} busy={resend.isPending} onClick={() => resend.mutate()}>
              שליחה חוזרת של הסידור
            </Button>
          )
        }
      >
        {!log.length && <EmptyState icon={MessageSquare} title="עוד לא נשלחו עדכונים" />}
        <ul className="wf-card wf-list" hidden={!log.length}>
          {log.map((row) => (
            <li key={row.id} className="wf-row">
              <Avatar name={row.agent_name} size="sm" />
              <span className="wf-row__text">
                <strong>{row.agent_name}</strong>
                <small>{row.message}</small>
              </span>
              <Time className="wf-row__time">{clockLabel(new Date(row.at))}</Time>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}

function PublishSheet({ open, onClose, onPublish, busy, weekStart, relation, map, conflicts, published, names }) {
  const [sms, setSms] = useState(!published);
  const records = recordsOf(map);
  const assigned = new Set(records.map((r) => r.agent_name));
  const without = names.filter((n) => !assigned.has(n));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={published ? "לפרסם את השינויים?" : "לפרסם את הסידור?"}
      footer={
        <>
          <Button icon={Send} busy={busy} onClick={() => onPublish(sms)}>
            פרסום ל{relation}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            חזרה לעריכה
          </Button>
        </>
      }
    >
      <div className="wf-publish-week">
        <small>{relation}</small>
        <strong>{weekRange(weekStart)}</strong>
        <span>
          {countLabel(records.length, "משמרת אחת", "משמרות")} · {countLabel(assigned.size, "נציג אחד", "נציגים")}
        </span>
      </div>
      {conflicts > 0 && (
        <Notice tone="warn" icon={AlertTriangle}>
          {countLabel(conflicts, "שיבוץ אחד לא תואם", "שיבוצים לא תואמים")} את האילוצים שהוגשו
        </Notice>
      )}
      {without.length > 0 && <Notice tone="info" icon={Clock}>ללא משמרות: {without.join(", ")}</Notice>}
      <div className="wf-card wf-list">
        <Switch label="עדכון הנציגים ב־SMS" hint="הדמיה בלבד. לא תישלח הודעה אמיתית" checked={sms} onChange={setSms} />
      </div>
    </Sheet>
  );
}

export default function ScheduleEditor({ weekStart, offset, onCount }) {
  const { today } = useToday();
  const queryClient = useQueryClient();
  const days = useMemo(() => getWeekDays(weekStart).map(formatDateStr), [weekStart]);
  const from = days[0];
  const team = useTeam();
  const shifts = useWeekShifts(weekStart);
  const vacations = useVacations();
  const constraints = useUnavailabilities(weekStart);
  const [draft, setDraftState] = useState(() => readDraft(from));
  const [day, setDay] = useState(days.includes(today) ? today : from);
  const [cell, setCell] = useState(null); // { name, dateStr }
  const [adding, setAdding] = useState(null); // { dateStr, type }
  const [publishing, setPublishing] = useState(false);
  const [discarding, setDiscarding] = useState(false);

  const setDraft = (next) => {
    setDraftState(next);
    if (next) sessionStorage.setItem(draftKey(from), JSON.stringify(next));
    else sessionStorage.removeItem(draftKey(from));
  };

  const base = useMemo(() => mapFromRows(days, shifts.rows), [days, shifts.rows]);
  const published = shifts.rows.length > 0;
  const map = draft || base;
  const dirty = signature(map) !== signature(base);
  const total = recordsOf(map).length;
  const agents = new Set(Object.values(map).flat()).size;
  const ready = !shifts.isPending;
  useEffect(() => {
    if (ready) onCount({ from, total, agents });
  }, [onCount, ready, from, total, agents]);
  const relation = { "-1": "שבוע שעבר", 0: "השבוע", 1: "שבוע הבא" }[offset] || `שבוע ${weekRange(weekStart)}`;

  const typeOf = (name, dateStr) => shiftTypes(dateStr).find((t) => map[cellKey(dateStr, t)]?.includes(name)) || null;
  const onVacation = (name, dateStr) => isAgentOnApprovedVacation(name, dateStr, vacations.rows);
  const dbType = (type) => (type === "holiday_eve" ? "morning" : type);
  const unavailable = (name, dateStr, type) => isAgentShiftUnavailable(name, dateStr, dbType(type), constraints.rows, []);
  const noteFor = (name, dateStr, type) =>
    constraints.rows.find((r) => r.agent_name === name && r.date === dateStr && r.shift_type === dbType(type) && r.note)?.note;

  /** Moves a person to `type` on that day, or off the schedule when null. */
  const assign = (name, dateStr, type) => {
    const without = { ...map };
    for (const t of shiftTypes(dateStr)) {
      const key = cellKey(dateStr, t);
      without[key] = (without[key] || []).filter((n) => n !== name);
    }
    if (type) {
      const key = cellKey(dateStr, type);
      const error = validateScheduleAssignment({
        agentName: name,
        dateStr,
        cellKey: key,
        assignmentsMap: without,
        vacationRequests: vacations.rows,
        blockedAgentNames: team.blocked,
      });
      if (error) {
        toast(error, { tone: "danger" });
        return false;
      }
      without[key] = [...without[key], name];
    }
    setDraft(signature(without) === signature(base) ? null : without);
    return true;
  };

  const generate = () => {
    const result = buildAutoSchedule(getWeekDays(weekStart), constraints.rows, vacations.rows, team.blocked, team.names);
    setDraft({ ...mapFromRows(days, []), ...result });
    toast("הטיוטה מוכנה", { description: "לפי האילוצים והחופשות המאושרות" });
  };

  const publish = useMutation({
    mutationFn: async (sms) => {
      const duplicate = findSameDayDuplicateAssignments(map);
      if (duplicate) throw Object.assign(new Error("duplicate"), { userMessage: `${duplicate.agentName}: ${SCHEDULE_DUPLICATE_DAY_MESSAGE}` });
      const away = recordsOf(map).find((r) => onVacation(r.agent_name, r.date));
      if (away) throw Object.assign(new Error("vacation"), { userMessage: `${away.agent_name} בחופשה ב${longDate(away.date)}` });
      const records = recordsOf(map);
      // Create the new week first and only then remove the old rows, so a failure
      // never leaves the week without a published schedule.
      const Entity = dataClient.entities.ShiftRegistration;
      const previous = (await Promise.all(days.map((date) => Entity.filter({ date })))).flat();
      const saved = await Entity.bulkCreate(records);
      await Promise.all(previous.map((r) => Entity.delete(r.id)));
      await refreshScheduleQueriesAfterPublish(queryClient, { dateFrom: from, dateTo: days[4], records: saved });
      if (!sms) return null;
      const result = await sendScheduleSmsNotifications({ records, enabled: true });
      recordAudit("send_schedule_sms", `שבוע ${weekRange(weekStart)}`, countLabel(result.sent.length, "נציג אחד", "נציגים"));
      return result;
    },
    onSuccess: (sms) => {
      setDraft(null);
      setPublishing(false);
      toast(`הסידור ל${relation} פורסם`, {
        description: sms?.sent.length ? `הדמיה: ${countLabel(sms.sent.length, "עדכון אחד", "עדכונים")} לנציגים` : "הנציגים רואים אותו עכשיו",
      });
    },
    onError: (err) => {
      setPublishing(false);
      toast(err.userMessage || "לא הצלחנו לפרסם. הסידור הקודם נשמר", { tone: "danger" });
    },
  });

  if (shifts.isError || team.isError) return <ErrorState onRetry={shifts.refetch} />;
  if (shifts.isPending || team.isPending || constraints.isPending || vacations.isPending) return <Skeleton hero rows={5} />;

  // Someone who left the team but is still on the schedule stays visible.
  const people = [...new Set([...team.names, ...Object.values(map).flat()])];
  const flags = recordsOf(map).map((r) => ({
    ...r,
    vacation: onVacation(r.agent_name, r.date),
    constraint: unavailable(r.agent_name, r.date, r.shift_type),
  }));
  const clashes = flags.filter((f) => f.vacation);
  const conflicts = flags.filter((f) => f.constraint && !f.vacation).length;
  const canGenerate = offset >= 1 || !published;
  const coverage = (dateStr) => shiftTypes(dateStr).map((t) => ({ type: t, count: map[cellKey(dateStr, t)].length }));

  const staff = (dateStr) => countLabel(coverage(dateStr).reduce((n, c) => n + c.count, 0), "נציג אחד", "נציגים");

  const cellView = (name, dateStr) => {
    const type = typeOf(name, dateStr);
    const vacation = onVacation(name, dateStr);
    const blockedTypes = shiftTypes(dateStr).filter((t) => unavailable(name, dateStr, t));
    return { type, vacation, blockedTypes, info: type && shiftInfo(dbType(type), dateStr), warn: type && (vacation || blockedTypes.includes(type)) };
  };

  return (
    <div className={cn("wf-stack", (dirty || (!published && total > 0)) && "wf-has-cta")}>
      <section className="wf-weekhead" aria-label="מצב הסידור">
        <h2>{weekMonth(weekStart)}</h2>
        <div className="wf-weekhead__badges">
          {dirty && published && <Badge tone="warn">שינויים שלא פורסמו</Badge>}
          <Badge live tone={published ? "ok" : "warn"}>{published ? "פורסם" : total ? "טיוטה" : "טרם פורסם"}</Badge>
        </div>
      </section>

      {clashes.length > 0 && (
        <Notice tone="danger" icon={Palmtree}>
          {clashes
            .slice(0, 3)
            .map((c) => `${c.agent_name} ביום ${dayName(c.date)}`)
            .join(", ")}
          {clashes.length > 3 && ` ועוד ${clashes.length - 3}`}: חופשה מאושרת. יש להסיר מהסידור ולפרסם מחדש.
        </Notice>
      )}

      {(canGenerate || dirty) && (
        <div className="wf-toolbar">
          {canGenerate && (
            <Button variant="soft" icon={Sparkles} onClick={generate}>
              {total ? "שיבוץ מחדש" : "שיבוץ אוטומטי"}
            </Button>
          )}
          {dirty && (
            <Button variant="ghost" icon={RotateCcw} onClick={() => setDiscarding(true)}>
              ביטול השינויים
            </Button>
          )}
          {published && !dirty && <SmsLog records={recordsOf(base)} weekStart={weekStart} />}
        </div>
      )}

      {canGenerate && (
        <p className="wf-hint">
          בשיבוץ אוטומטי, מי שזמין לשתי המשמרות משובץ לערב (<Time>09:00–17:00</Time>). מי שחסם ערב וזמין בבוקר משובץ לבוקר.
        </p>
      )}

      {!total && (
        <div className="wf-card">
          <EmptyState icon={CalendarPlus} title="עוד אין שיבוצים לשבוע הזה">
            התחילו משיבוץ אוטומטי לפי האילוצים, או הוסיפו נציגים ידנית.
          </EmptyState>
        </div>
      )}

      {/* Phones and tablets: one day at a time */}
      <div className="wf-dayview">
        <div className="wf-datestrip" role="tablist" aria-label="ימי השבוע">
          {days.map((d) => (
            <button key={d} type="button" role="tab" aria-selected={d === day} aria-label={`${longDate(d)}${d === today ? ", היום" : ""}: ${staff(d)}`} className={cn(d === day && "is-active", d === today && "is-today")} onClick={() => setDay(d)}>
              <small>{dayName(d)}</small>
              <strong>{Number(d.slice(8))}</strong>
              <em>{staff(d)}</em>
            </button>
          ))}
        </div>
        {shiftTypes(day).map((type) => {
          const info = shiftInfo(dbType(type), day);
          const names = map[cellKey(day, type)];
          const Icon = SHIFT_ICONS[type];
          return (
            <section key={type} className={cn("wf-card wf-shiftgroup", `is-${dbType(type)}`)}>
              <header>
                <h3>
                  <Icon aria-hidden /> {info.label}
                </h3>
                <Time>
                  {info.start} – {info.end}
                </Time>
                <b>{countLabel(names.length, "נציג אחד", "נציגים")}</b>
              </header>
              <ul>
                {names.map((name) => {
                  const v = cellView(name, day);
                  return (
                    <li key={name}>
                      <button type="button" className="wf-row wf-row--link" onClick={() => setCell({ name, dateStr: day })}>
                        <Avatar name={name} size="sm" />
                        <span className="wf-row__text">
                          <strong>{name}</strong>
                        </span>
                        {v.warn && (
                          <Badge tone={v.vacation ? "danger" : "warn"} icon={AlertTriangle}>
                            {v.vacation ? "בחופשה" : "לא זמין"}
                          </Badge>
                        )}
                        <PenLine aria-hidden />
                        <span className="sr-only">עריכה</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <button type="button" className="wf-add" onClick={() => setAdding({ dateStr: day, type })}>
                <Plus aria-hidden /> הוספת נציג
              </button>
            </section>
          );
        })}
      </div>

      {/* Desktop: the full week */}
      <div className="wf-card wf-weekgrid" role="region" aria-label={`סידור עבודה ${weekRange(weekStart)}`} tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">נציג</th>
              {days.map((d) => (
                <th key={d} scope="col" className={cn(d === today && "is-today")}>
                  <strong>
                    {dayName(d)} <small>{numericDate(d)}</small>
                  </strong>
                  <span className="wf-coverage">
                    {coverage(d).map((c) => (
                      <span key={c.type} className={`is-${dbType(c.type)}`}>
                        {shiftInfo(dbType(c.type), d).short} {c.count}
                      </span>
                    ))}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map((name) => (
              <tr key={name}>
                <th scope="row">
                  <span>
                    <Avatar name={name} size="sm" /> {name}
                  </span>
                </th>
                {days.map((d) => {
                  const v = cellView(name, d);
                  const text = v.info ? v.info.short : v.vacation ? "חופשה" : v.blockedTypes.length === shiftTypes(d).length ? "לא זמין" : "";
                  return (
                    <td key={d}>
                      <button
                        type="button"
                        className={cn("wf-cell", v.type ? `is-${dbType(v.type)}` : v.vacation ? "is-vacation" : text ? "is-unavailable" : "is-empty", v.warn && "is-warn")}
                        onClick={() => setCell({ name, dateStr: d })}
                        aria-label={`${name}, ${longDate(d)}: ${text || "ללא משמרת"}${v.warn ? ", לא תואם אילוץ או חופשה" : ""}`}
                      >
                        {text ? <strong>{text}</strong> : <Plus aria-hidden />}
                        {v.info && (
                          <Time>
                            {v.info.start}–{v.info.end}
                          </Time>
                        )}
                        {v.warn && <AlertTriangle aria-hidden className="wf-cell__warn" />}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!canGenerate && !dirty && <SmsLog records={recordsOf(base)} weekStart={weekStart} />}

      {(dirty || (!published && total > 0)) && (
        <div className="wf-cta">
          <Button size="lg" icon={Send} disabled={!total || clashes.length > 0} onClick={() => setPublishing(true)}>
            {clashes.length ? "יש שיבוץ בזמן חופשה" : `פרסום הסידור ל${relation}`}
          </Button>
        </div>
      )}

      {cell && (
        <Sheet open onClose={() => setCell(null)} title={cell.name} description={longDate(cell.dateStr)}>
          {(() => {
            const v = cellView(cell.name, cell.dateStr);
            const choose = (type) => {
              if (assign(cell.name, cell.dateStr, type)) setCell(null);
            };
            return (
              <>
                {v.vacation && (
                  <Notice tone="warn" icon={Palmtree}>
                    חופשה מאושרת ביום הזה
                  </Notice>
                )}
                <div className="wf-options" role="group" aria-label="בחירת משמרת">
                  {shiftTypes(cell.dateStr).map((type) => {
                    const info = shiftInfo(dbType(type), cell.dateStr);
                    const no = v.blockedTypes.includes(type);
                    const note = noteFor(cell.name, cell.dateStr, type);
                    return (
                      <button key={type} type="button" className={cn("wf-option", `is-${dbType(type)}`)} aria-pressed={v.type === type} disabled={v.vacation} onClick={() => choose(type)}>
                        <span>
                          <strong>{info.label}</strong>
                          <small>
                            <Time>
                              {info.start} – {info.end}
                            </Time>
                          </small>
                          {note && <small className="wf-option__note">״{note}״</small>}
                        </span>
                        {no && <Badge tone="warn">סומן כלא זמין</Badge>}
                        {v.type === type && <Check aria-hidden />}
                      </button>
                    );
                  })}
                  <button type="button" className="wf-option" aria-pressed={!v.type} onClick={() => choose(null)}>
                    <span>
                      <strong>ללא משמרת</strong>
                    </span>
                    {v.type ? <X aria-hidden /> : <Check aria-hidden />}
                  </button>
                </div>
              </>
            );
          })()}
        </Sheet>
      )}
      {adding && (
        <Sheet
          open
          onClose={() => setAdding(null)}
          title={`הוספה ל${shiftInfo(dbType(adding.type), adding.dateStr).label}`}
          description={longDate(adding.dateStr)}
        >
          <PeoplePicker
            options={getAgentsAvailableForScheduleAdd({
              dateStr: adding.dateStr,
              cellKey: cellKey(adding.dateStr, adding.type),
              cellAgents: map[cellKey(adding.dateStr, adding.type)],
              assignmentsMap: map,
              vacationRequests: vacations.rows,
              blockedAgentNames: team.blocked,
              agentPool: team.names,
            }).map((name) => ({
              name,
              hint: unavailable(name, adding.dateStr, adding.type) ? "סומן כלא זמין" : null,
              tone: "warn",
            }))}
            onPick={(name) => {
              if (assign(name, adding.dateStr, adding.type)) setAdding(null);
            }}
          />
        </Sheet>
      )}
      {publishing && (
        <PublishSheet
          open
          onClose={() => setPublishing(false)}
          onPublish={(sms) => publish.mutate(sms)}
          busy={publish.isPending}
          weekStart={weekStart}
          relation={relation}
          map={map}
          conflicts={conflicts}
          published={published}
          names={team.names}
        />
      )}
      <Confirm
        open={discarding}
        onClose={() => setDiscarding(false)}
        onConfirm={() => {
          setDraft(null);
          setDiscarding(false);
          toast("השינויים בוטלו");
        }}
        title="לבטל את השינויים?"
        confirmLabel="ביטול השינויים"
        danger
      >
        <p>{published ? "הסידור יחזור לגרסה שפורסמה." : "הטיוטה תימחק."}</p>
      </Confirm>
    </div>
  );
}

export const weekAt = (weekStart, offset) => addDays(weekStart, offset * 7);
