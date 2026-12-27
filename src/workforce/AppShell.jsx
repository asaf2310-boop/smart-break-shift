import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Coffee,
  Download,
  Home,
  LogOut,
  Repeat2,
  RotateCcw,
  ScrollText,
  Share,
  SquarePlus,
  UserRound,
  UsersRound,
} from "lucide-react";
import { useAgentModules } from "@/hooks/useAgentModules";
import { isDemoClockSimulated } from "@/lib/appClock";
import { isNativeApp } from "@/lib/nativePlatform";
import { canPromptInstall, isIos, isStandaloneDisplay, promptInstall, subscribeInstallPrompt } from "@/lib/pwa";
import { useMe, useToday } from "./data";
import { reloadIfStale } from "./platform";
import { clockLabel, firstName, longDate } from "./domain";
import { enterDemo, leaveDemo, resetDemo } from "./session";
import { Avatar, Confirm, Logo, Sheet, Time, toast } from "./ui";

const EMPLOYEE_NAV = [
  { to: "/", label: "בית", icon: Home },
  { to: "/breaks", label: "הפסקות", icon: Coffee, module: "breaks" },
  { to: "/shifts", label: "משמרות", icon: CalendarDays, module: "shifts" },
  { to: "/profile", label: "פרופיל", icon: UserRound },
];
const MANAGER_NAV = [
  { to: "/", label: "בית", icon: Home },
  { to: "/admin", label: "הפסקות", icon: Coffee },
  { to: "/admin/shifts", label: "משמרות", icon: CalendarDays },
  { to: "/admin/users", label: "צוות", icon: UsersRound },
];

// Every screen inside the frame uses manager.css. These three stop there; the rest add employee.css.
const BOARD_SCREENS = ["/admin", "/admin/shifts", "/admin/users"];

/** The class sits on <html>, so sheets and menus rendered outside the frame get it too. */
function useSkin(isManager, pathname) {
  const board = isManager && BOARD_SCREENS.includes(pathname.replace(/(.)\/+$/, "$1"));
  useLayoutEffect(() => {
    const { classList } = document.documentElement;
    classList.add("wf-m");
    classList.toggle("wf-e", !board);
    classList.toggle("wf-mgr", isManager);
    return () => classList.remove("wf-m", "wf-e", "wf-mgr");
  }, [board, isManager]);
  useEffect(() => {
    // Ready before the first visit, so the text does not change shape on arrival.
    document.fonts?.load?.('600 16px "WFM Text"', "א1");
  }, []);
}

/** Demo-wide actions, shared by the header menus and the profile screen. */
export function useDemoActions() {
  const navigate = useNavigate();
  const { isManager } = useMe();
  return {
    otherRole: isManager ? "נציג" : "מנהל",
    switchRole: () => {
      const target = isManager ? "employee" : "manager";
      navigate("/");
      if (enterDemo(target)) toast(isManager ? "עברתם לתצוגת נציג" : "עברתם לתצוגת מנהל");
      else toast("אין נציג פעיל בצוות", { description: "אפשר להוסיף נציג או לאפס את הדמו", tone: "danger" });
    },
    logout: async () => {
      navigate("/", { replace: true });
      await leaveDemo();
    },
    reset: () => {
      resetDemo();
      navigate("/");
      toast("הדמו חזר לנתוני הפתיחה");
    },
  };
}

export function useInstall() {
  const [ready, setReady] = useState(canPromptInstall());
  const [steps, setSteps] = useState(false);
  useEffect(() => subscribeInstallPrompt(() => setReady(canPromptInstall())), []);
  const available = !isNativeApp && !isStandaloneDisplay() && (ready || isIos());
  return {
    available,
    install: () => (ready ? promptInstall() : setSteps(true)),
    sheet: (
      <Sheet open={steps} onClose={() => setSteps(false)} title="הוספה למסך הבית">
        <ol className="wf-steps">
          <li>
            <Share aria-hidden /> הקישו על ״שיתוף״ בסרגל של Safari
          </li>
          <li>
            <SquarePlus aria-hidden /> בחרו ״הוספה למסך הבית״
          </li>
        </ol>
      </Sheet>
    ),
  };
}

function MenuItem({ icon: Icon, children, onSelect, danger }) {
  return (
    <Menu.Item className={danger ? "is-danger" : undefined} onSelect={onSelect}>
      <Icon aria-hidden /> {children}
    </Menu.Item>
  );
}

function DemoMenu({ actions, onReset }) {
  const { now, today } = useToday();
  return (
    <Menu.Root dir="rtl" modal={false}>
      <Menu.Trigger className="wf-demo-pill" aria-label="אפשרויות דמו">
        סביבת דמו <ChevronDown aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="wf-menu" align="end" sideOffset={8} collisionPadding={12}>
          <div className="wf-menu__head">
            <strong>{isDemoClockSimulated() ? "שעון הדגמה" : "סביבת הדגמה"}</strong>
            <small>
              {longDate(today)} · <Time>{clockLabel(now)}</Time>
            </small>
            <small>כל הנתונים להמחשה בלבד</small>
          </div>
          <MenuItem icon={Repeat2} onSelect={actions.switchRole}>
            מעבר לתצוגת {actions.otherRole}
          </MenuItem>
          <MenuItem icon={RotateCcw} onSelect={onReset}>
            איפוס נתוני הדמו
          </MenuItem>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

function ProfileMenu({ actions, install }) {
  const { name, isManager } = useMe();
  const navigate = useNavigate();
  return (
    <Menu.Root dir="rtl" modal={false}>
      <Menu.Trigger className="wf-profile-btn" aria-label={`תפריט אישי, ${name}`}>
        <Avatar name={name} />
        <span className="wf-profile-btn__text">
          <strong>{name}</strong>
          <small>{isManager ? "ניהול המוקד" : "צוות המוקד"}</small>
        </span>
        <ChevronDown aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="wf-menu" align="end" sideOffset={8} collisionPadding={12}>
          <div className="wf-menu__head">
            <strong>{name}</strong>
            <small>{isManager ? "ניהול המוקד" : "צוות המוקד"}</small>
          </div>
          <MenuItem icon={UserRound} onSelect={() => navigate("/profile")}>
            הפרופיל שלי
          </MenuItem>
          {isManager && (
            <MenuItem icon={ScrollText} onSelect={() => navigate("/admin/security-audit")}>
              יומן ביקורת
            </MenuItem>
          )}
          <MenuItem icon={Repeat2} onSelect={actions.switchRole}>
            החלפת תפקיד
          </MenuItem>
          {install.available && (
            <MenuItem icon={Download} onSelect={install.install}>
              הוספה למסך הבית
            </MenuItem>
          )}
          <Menu.Separator />
          <MenuItem icon={LogOut} danger onSelect={actions.logout}>
            יציאה
          </MenuItem>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

const scrollPositions = new Map();

/** Back returns to where the visitor was; a new screen starts at the top. */
function useScrollMemory() {
  const { key, pathname } = useLocation();
  const type = useNavigationType();
  const typeRef = useRef(type);
  typeRef.current = type;
  useEffect(() => {
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
    const save = () => scrollPositions.set(key, window.scrollY);
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, [key]);
  useLayoutEffect(() => {
    const y = typeRef.current === "POP" ? scrollPositions.get(key) || 0 : 0;
    window.scrollTo(0, y);
    if (!y) return undefined;
    const frame = requestAnimationFrame(() => window.scrollTo(0, y));
    return () => cancelAnimationFrame(frame);
    // Query-string changes keep the position; only a new path scrolls.
    // `key` is read, not tracked.
  }, [pathname]);
}

function Nav({ items, className, label }) {
  return (
    <nav className={className} aria-label={label}>
      {items.map(({ to, label: text, icon: Icon }) => (
        <NavLink key={to} to={to} end>
          <span>
            <Icon aria-hidden />
          </span>
          {text}
        </NavLink>
      ))}
    </nav>
  );
}

export default function AppShell({ children }) {
  const { isManager, name } = useMe();
  const { hasModule } = useAgentModules();
  const { now, today } = useToday();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const actions = useDemoActions();
  const install = useInstall();
  const [confirmReset, setConfirmReset] = useState(false);
  useEffect(() => {
    reloadIfStale();
  }, [pathname]);
  const [stuck, setStuck] = useState(false);
  useSkin(isManager, pathname);
  useScrollMemory();
  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 6);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const items = (isManager ? MANAGER_NAV : EMPLOYEE_NAV).filter((i) => !i.module || hasModule(i.module));
  const secondary = !items.some((i) => i.to === pathname);

  return (
    <div className="wf-app" dir="rtl">
      <a className="wf-skip" href="#wf-main">
        דילוג לתוכן
      </a>
      <aside className="wf-sidebar">
        <div className="wf-sidebar__logo">
          <Logo />
        </div>
        <Nav items={items} className="wf-sidebar__nav" label="ניווט ראשי" />
        <button type="button" className="wf-sidebar__switch" onClick={actions.switchRole}>
          <Repeat2 aria-hidden />
          <span>
            <strong>תצוגת {actions.otherRole}</strong>
            <small>החלפת תפקיד בדמו</small>
          </span>
        </button>
      </aside>

      <div className="wf-column">
        <header className={stuck ? "wf-header is-stuck" : "wf-header"}>
          {secondary ? (
            <button type="button" className="wf-back" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/"))}>
              <ArrowRight aria-hidden /> חזרה
            </button>
          ) : (
            <NavLink to="/" className="wf-header__logo" aria-label={`AllInCenter, ${firstName(name)} – למסך הבית`}>
              <Logo />
            </NavLink>
          )}
          <p className="wf-header__date">
            {longDate(today)} · <Time>{clockLabel(now)}</Time>
            {isDemoClockSimulated() && <em>שעון הדגמה</em>}
          </p>
          <div className="wf-header__end">
            <DemoMenu actions={actions} onReset={() => setConfirmReset(true)} />
            <ProfileMenu actions={actions} install={install} />
          </div>
        </header>
        <main id="wf-main" tabIndex={-1}>
          <div className="wf-page" key={pathname}>
            {children}
          </div>
        </main>
      </div>

      <Nav items={items} className="wf-tabbar" label="ניווט ראשי" />

      {install.sheet}
      <Confirm
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={() => {
          setConfirmReset(false);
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
