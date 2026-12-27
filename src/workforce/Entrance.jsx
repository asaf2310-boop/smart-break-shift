import { useState } from "react";
import { BarChart3, ChevronLeft, Loader2, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { IconTile, Logo, Waves, toast } from "./ui";
import { enterDemo, resetDemo } from "./session";

const ROLES = [
  { role: "employee", title: "כניסה כנציג", text: "המשמרות וההפסקות שלי", icon: UserRound, tone: "blue" },
  { role: "manager", title: "כניסה כמנהל", text: "ניהול הצוות וסידור העבודה", icon: BarChart3, tone: "violet" },
];

export default function Entrance() {
  const [entering, setEntering] = useState(null);
  const navigate = useNavigate();

  const enter = (role) => {
    if (entering) return;
    setEntering(role);
    if (!enterDemo(role)) {
      // Every fictional employee was removed by the visitor: start the scenario over.
      resetDemo();
      enterDemo(role);
      toast("הדמו חזר לנתוני הפתיחה");
    }
    navigate("/", { replace: true });
  };

  return (
    <main className="wf-entrance" dir="rtl">
      <header>
        <Waves />
        <div className="wf-entrance__plate">
          <Logo />
        </div>
        <h1>ניהול משמרות והפסקות</h1>
        <p>כל המוקד במקום אחד</p>
      </header>
      <section aria-labelledby="wf-start">
        <div className="wf-entrance__title">
          <h2 id="wf-start">איך תרצו להתחיל?</h2>
          <span className="wf-demo-pill">
            <i aria-hidden="true" /> סביבת דמו
          </span>
        </div>
        {ROLES.map(({ role, title, text, icon, tone }) => (
          <button
            key={role}
            type="button"
            className="wf-role"
            onClick={() => enter(role)}
            aria-busy={entering === role || undefined}
            disabled={entering !== null && entering !== role}
          >
            <IconTile icon={icon} tone={tone} size="xl" />
            <span>
              <strong>{title}</strong>
              <small>{text}</small>
            </span>
            {entering === role ? <Loader2 className="wf-spin" aria-hidden /> : <ChevronLeft aria-hidden />}
          </button>
        ))}
        <p className="wf-entrance__note">
          אפשר להחליף תפקיד בכל שלב
          <br />
          כל הנתונים בדמו הם להמחשה בלבד
        </p>
      </section>
    </main>
  );
}
