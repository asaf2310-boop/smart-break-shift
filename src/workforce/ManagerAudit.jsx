import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Coffee, KeyRound, MessageSquare, Palmtree, ScrollText, ShieldCheck, Trash2, UserPlus, UserRoundCog, UserRoundX } from "lucide-react";
import { getIsraelDateStr } from "@/constants/scheduling";
import { AUDIT_ACTIONS, readAudit } from "./auditLog";
import { useToday } from "./data";
import { clockLabel, countLabel, longDate, relativeDay } from "./domain";
import { Hero } from "./ManagerUI";
import { EmptyState, ErrorState, IconTile, SectionTitle, Skeleton, Time } from "./ui";

const GROUPS = [
  { value: "all", label: "הכול" },
  { value: "breaks", label: "הפסקות", tone: "mint", actions: ["admin_create_break_registration", "admin_delete_break_registration"] },
  { value: "shifts", label: "חופשות וסידור", tone: "amber", actions: ["admin_update_vacation_request", "send_schedule_sms"] },
  {
    value: "team",
    label: "צוות",
    actions: ["admin_agent_create", "admin_agent_update", "admin_agent_modules", "admin_agent_block", "admin_agent_unblock", "admin_agent_delete", "admin_set_password"],
  },
];

const LOOK = {
  admin_update_vacation_request: [Palmtree, "amber"],
  admin_create_break_registration: [Coffee, "mint"],
  admin_delete_break_registration: [Coffee, "danger"],
  admin_agent_create: [UserPlus, "mint"],
  admin_agent_update: [UserRoundCog, "soft"],
  admin_agent_modules: [ShieldCheck, "purple"],
  admin_agent_block: [UserRoundX, "danger"],
  admin_agent_unblock: [UserRoundCog, "mint"],
  admin_agent_delete: [Trash2, "danger"],
  admin_set_password: [KeyRound, "soft"],
  send_schedule_sms: [MessageSquare, "soft"],
};

export default function ManagerAudit() {
  const { today } = useToday();
  const [group, setGroup] = useState("all");
  const { data, isPending, isError, refetch } = useQuery({ queryKey: ["wf-audit"], queryFn: async () => readAudit(), staleTime: 0 });
  const days = useMemo(() => {
    const actions = GROUPS.find((g) => g.value === group).actions;
    const byDay = new Map();
    for (const row of data || []) {
      if (actions && !actions.includes(row.action)) continue;
      const day = getIsraelDateStr(new Date(row.at));
      byDay.set(day, [...(byDay.get(day) || []), row]);
    }
    return [...byDay];
  }, [data, group]);

  if (isError) return <ErrorState onRetry={refetch} />;
  if (isPending) return <Skeleton rows={5} />;
  const total = days.reduce((n, [, rows]) => n + rows.length, 0);
  return (
    <div className="wf-stack wf-auditlog">
      <Hero
        title="יומן ביקורת"
        label="סיכום הפעולות"
        sub={
          <>
            <ScrollText aria-hidden />
            {countLabel(total, "פעולה אחת", "פעולות")} של מנהלי המוקד
          </>
        }
        metrics={GROUPS.filter((g) => g.actions).map((g) => ({
          key: g.value,
          value: data.filter((row) => g.actions.includes(row.action)).length,
          label: g.label,
          tone: g.tone,
        }))}
      />
      <div className="wf-filters" role="group" aria-label="סוג פעולה">
        {GROUPS.map((g) => (
          <button key={g.value} type="button" aria-pressed={group === g.value} onClick={() => setGroup(g.value)}>
            {g.label}
          </button>
        ))}
      </div>
      {days.length ? (
        days.map(([day, rows]) => (
          <section key={day}>
            <SectionTitle>{["היום", "אתמול"].includes(relativeDay(day, today)) ? relativeDay(day, today) : longDate(day)}</SectionTitle>
            <ul className="wf-card wf-list wf-audit">
              {rows.map((row) => {
                const [icon, tone] = LOOK[row.action] || [ScrollText, "soft"];
                return (
                  <li key={row.id} className="wf-row">
                    <IconTile icon={icon} tone={tone} />
                    <span className="wf-row__text">
                      <strong>{AUDIT_ACTIONS[row.action] || row.action}</strong>
                      <small>
                        {row.subject}
                        {row.detail && ` · ${row.detail}`}
                      </small>
                      <small>על ידי {row.actor}</small>
                    </span>
                    <Time className="wf-row__time">{clockLabel(new Date(row.at))}</Time>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      ) : (
        <div className="wf-card">
          <EmptyState icon={ScrollText} title="אין פעולות מהסוג הזה" />
        </div>
      )}
    </div>
  );
}
