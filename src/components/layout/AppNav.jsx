import React, { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { BarChart3, BookOpen, Bot, CalendarClock, CalendarDays, Contact, GraduationCap, Home, MessageCircle, MessageSquareText, Monitor, ShieldCheck } from "lucide-react";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { isProductModuleEnabled } from "@/constants/productModules";
import { useAgentModules } from "@/hooks/useAgentModules";
import { agentHasAnyKnowledgeModule, agentKnowledgeNavTarget } from "@/constants/agentModules";
import { useTrainingCourseVisible } from "@/hooks/useTrainingCourseVisible";
import { useCrmRole } from "@/hooks/useCrmRole";
import { customerChatEnabled, crmEnabled, demoModeEnabled, knowledgeEnabled } from "@/api/demoClient";
import { brandVisualEnabled } from "@/lib/brandShell";
import { getCachedBearerToken } from "@/lib/agentAuthClient";
import { prefetchReviewSmsConfig } from "@/lib/reviewSms";

/** גובה שורת הניווט העליונה — משמש גם ל-FloatingChatWidget */
export const APP_NAV_HEIGHT = "var(--app-nav-height)";

export default function AppNav() {
  const location = useLocation();
  const isAdmin = useIsAdmin();
  const { hasModule, isLoggedIn, rawModules } = useAgentModules();
  const { visible: trainingCourseVisible, ready: trainingCourseReady } = useTrainingCourseVisible();
  const { hasCrmAccess } = useCrmRole();
  const showTab = (moduleId) =>
    isProductModuleEnabled(moduleId) && (!isLoggedIn || hasModule(moduleId));
  const showKnowledgeTab =
    knowledgeEnabled &&
    (!isLoggedIn || agentHasAnyKnowledgeModule(rawModules));
  const knowledgeNavTo = agentKnowledgeNavTarget(rawModules);
  const showTrainingTab = showTab("training") && trainingCourseReady && trainingCourseVisible;
  const showCrmTab = crmEnabled && (!isLoggedIn || hasCrmAccess || showTab("crm"));
  const isBreaks = location.pathname === "/breaks";
  const isShifts = location.pathname === "/shifts";
  const isTraining = location.pathname === "/training";
  const isMetrics =
    location.pathname === "/metrics" || location.pathname.startsWith("/metrics/");
  const isCrm = location.pathname.startsWith("/crm");
  const isKnowledge = location.pathname.startsWith("/knowledge");
  const isAiAgent = location.pathname.startsWith("/ai-agent");
  const isRemoteSupport = location.pathname.startsWith("/remote-support");
  const isGoogleReview = location.pathname.startsWith("/review-sms");
  const isCustomerChat = location.pathname.startsWith("/customer-chat");

  const useBrandNav = brandVisualEnabled;
  const navBarRef = useRef(null);

  // Phones: the tab row scrolls horizontally — keep the active tab visible.
  useEffect(() => {
    const active = navBarRef.current?.querySelector('[aria-current="page"]');
    active?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [location.pathname]);

  const tabClass = (active) =>
    `inline-flex shrink-0 items-center justify-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-2 text-xs sm:text-sm whitespace-nowrap transition-all duration-200 ${
      active
        ? useBrandNav
          ? "hyp-nav-tab-active"
          : "m3-nav-tab-active"
        : useBrandNav
          ? "hyp-nav-tab-inactive"
          : "m3-nav-tab-inactive"
    }`;

  return (
    <nav
      className={
        useBrandNav
          ? "hyp-nav-shell fixed inset-x-0 top-0 z-[80] flex justify-center px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))] pointer-events-none"
          : "fixed inset-x-0 top-0 z-[80] flex justify-center px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))] bg-gradient-to-b from-[#f7f3fb]/90 via-[#f7f3fb]/60 to-transparent pointer-events-none"
      }
      dir="rtl"
      aria-label="ניווט ראשי"
    >
      <div className="pointer-events-auto w-full max-w-5xl mx-auto">
        <div className="min-w-0 overflow-x-hidden pt-1">
        <div
          className={`${
            useBrandNav ? "hyp-nav-bar" : "m3-nav-bar"
          } app-nav-scroll flex flex-nowrap md:flex-wrap overflow-x-auto md:overflow-visible w-full p-1.5 gap-0.5 sm:gap-1 justify-start md:justify-center`}
          ref={navBarRef}
        >
          <Link to="/" className={tabClass(location.pathname === "/")} aria-current={(location.pathname === "/") ? "page" : undefined}>
            <Home className="w-4 h-4" />
            ראשי
          </Link>
          {showTab("breaks") && (
            <Link to="/breaks" className={tabClass(isBreaks)} aria-current={(isBreaks) ? "page" : undefined}>
              <CalendarClock className="w-4 h-4" />
              הפסקות
            </Link>
          )}
          {showTab("shifts") && (
            <Link to="/shifts" className={tabClass(isShifts)} aria-current={(isShifts) ? "page" : undefined}>
              <CalendarDays className="w-4 h-4" />
              משמרות
            </Link>
          )}
          {showTrainingTab && (
            <Link to="/training" className={tabClass(isTraining)} aria-current={(isTraining) ? "page" : undefined}>
              <GraduationCap className="w-4 h-4" />
              הדרכה
            </Link>
          )}
          {showTab("metrics") && (
            <Link to="/metrics" className={tabClass(isMetrics)} aria-current={(isMetrics) ? "page" : undefined}>
              <BarChart3 className="w-4 h-4" />
              מדדים
            </Link>
          )}
          {showTab("remote_support") && (
            <Link to="/remote-support" className={tabClass(isRemoteSupport)} aria-current={(isRemoteSupport) ? "page" : undefined}>
              <Monitor className="w-4 h-4" />
              השתלטות מרחוק
            </Link>
          )}
          {showTab("google_review") && (
            <Link
              to="/review-sms"
              className={tabClass(isGoogleReview)} aria-current={(isGoogleReview) ? "page" : undefined}
              onMouseEnter={() => prefetchReviewSmsConfig({ accessToken: getCachedBearerToken() })}
              onFocus={() => prefetchReviewSmsConfig({ accessToken: getCachedBearerToken() })}
            >
              <MessageSquareText className="w-4 h-4" />
              SMS ללקוח
            </Link>
          )}
          {customerChatEnabled && !demoModeEnabled && showTab("customer_chat") && (
            <Link to="/customer-chat" className={tabClass(isCustomerChat)} aria-current={(isCustomerChat) ? "page" : undefined}>
              <MessageCircle className="w-4 h-4" />
              צ&apos;אט לקוחות
            </Link>
          )}
          {showTab("ai_agent") && (
            <Link to="/ai-agent" className={tabClass(isAiAgent)} aria-current={(isAiAgent) ? "page" : undefined}>
              <Bot className="w-4 h-4" />
              סוכן AI
            </Link>
          )}
          {knowledgeEnabled && !demoModeEnabled && showKnowledgeTab && (
            <Link to={knowledgeNavTo} className={tabClass(isKnowledge)} aria-current={(isKnowledge) ? "page" : undefined}>
              <BookOpen className="w-4 h-4" />
              מדריך תשלומים
            </Link>
          )}
          {showCrmTab && !demoModeEnabled && (
            <Link to="/crm" className={tabClass(isCrm)} aria-current={(isCrm) ? "page" : undefined}>
              <Contact className="w-4 h-4" />
              CRM
            </Link>
          )}
          {demoModeEnabled && (
            <>
              {showCrmTab && (
                <Link to="/crm" className={tabClass(isCrm)} aria-current={(isCrm) ? "page" : undefined}>
                  <Contact className="w-4 h-4" />
                  CRM
                </Link>
              )}
              {showKnowledgeTab && (
                <Link to={knowledgeNavTo} className={tabClass(isKnowledge)} aria-current={(isKnowledge) ? "page" : undefined}>
                  <BookOpen className="w-4 h-4" />
                  מדריך תשלומים
                </Link>
              )}
              {showTab("customer_chat") && (
                <Link to="/customer-chat" className={tabClass(isCustomerChat)} aria-current={(isCustomerChat) ? "page" : undefined}>
                  <MessageCircle className="w-4 h-4" />
                  צ&apos;אט
                </Link>
              )}
            </>
          )}
          {isAdmin && (
            <Link
              to="/admin"
              className={tabClass(
                location.pathname === "/admin" || location.pathname.startsWith("/admin/")
              )} aria-current={(
                location.pathname === "/admin" || location.pathname.startsWith("/admin/")
              ) ? "page" : undefined}
            >
              <ShieldCheck className="w-4 h-4" />
              מנהל
            </Link>
          )}
        </div>
        </div>
      </div>
    </nav>
  );
}
