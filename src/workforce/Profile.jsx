import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, ChevronLeft, ClipboardList, Coffee, Download, LogOut, Palmtree, Repeat2, RotateCcw, ScrollText, UsersRound } from "lucide-react";
import { useAgentModules } from "@/hooks/useAgentModules";
import { useDemoActions, useInstall } from "./AppShell";
import { useMe } from "./data";
import { Avatar, Confirm, IconTile, SectionTitle, Waves } from "./ui";

const Row = ({ icon, tone = "soft", title, text, to, onClick, danger }) => {
  const inner = (
    <>
      <IconTile icon={icon} tone={danger ? "danger" : tone} />
      <span className="wf-row__text">
        <strong>{title}</strong>
        {text && <small>{text}</small>}
      </span>
      <ChevronLeft aria-hidden />
    </>
  );
  return to ? (
    <Link className="wf-row wf-row--link" to={to}>
      {inner}
    </Link>
  ) : (
    <button type="button" className="wf-row wf-row--link" onClick={onClick}>
      {inner}
    </button>
  );
};

export default function Profile() {
  const { name, isManager } = useMe();
  const { hasModule } = useAgentModules();
  const actions = useDemoActions();
  const install = useInstall();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="wf-stack">
      <section className="wf-hero wf-hero--profile">
        <Waves />
        <Avatar name={name} size="xl" />
        <div className="wf-hero__text">
          <h1>{name}</h1>
          <div className="wf-hero__sub">{isManager ? "ניהול המוקד" : "צוות המוקד"}</div>
        </div>
      </section>
      <div className="wf-cols">
      <section>
        <SectionTitle>קיצורי דרך</SectionTitle>
        <div className="wf-card wf-list">
          {isManager ? (
            <>
              <Row icon={Coffee} tone="violet-soft" title="ניהול הפסקות" to="/admin" />
              <Row icon={CalendarDays} tone="cyan-soft" title="סידור עבודה" to="/admin/shifts" />
              <Row icon={UsersRound} title="ניהול צוות" to="/admin/users" />
              <Row icon={ScrollText} tone="warn" title="יומן ביקורת" text="פעולות מנהל אחרונות" to="/admin/security-audit" />
            </>
          ) : (
            <>
              {hasModule("breaks") && <Row icon={Coffee} tone="violet-soft" title="ההפסקות שלי" to="/breaks" />}
              {hasModule("shifts") && (
                <>
                  <Row icon={ClipboardList} tone="cyan-soft" title="הגשת אילוצים" to="/shifts?tab=constraints" />
                  <Row icon={Palmtree} title="בקשות חופש" to="/shifts?tab=timeoff" />
                </>
              )}
            </>
          )}
        </div>
      </section>
      <section>
        <SectionTitle>הגדרות</SectionTitle>
        <div className="wf-card wf-list">
          <Row icon={Repeat2} title={`מעבר לתצוגת ${actions.otherRole}`} text="הנתונים נשמרים בין התפקידים" onClick={actions.switchRole} />
          {install.available && <Row icon={Download} title="הוספה למסך הבית" onClick={install.install} />}
          <Row icon={RotateCcw} title="איפוס נתוני הדמו" onClick={() => setConfirm(true)} />
          <Row icon={LogOut} title="יציאה" danger onClick={actions.logout} />
        </div>
      </section>
      </div>
      {install.sheet}
      <Confirm
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          actions.reset();
        }}
        title="לאפס את נתוני הדמו?"
        confirmLabel="איפוס הדמו"
        danger
      >
        <p>ההזמנות, הבקשות והשיבוצים שיצרתם יימחקו, והדמו יחזור לנתוני הפתיחה.</p>
      </Confirm>
    </div>
  );
}
