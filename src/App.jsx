import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AppNav from '@/components/layout/AppNav';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import AuthRequiredScreen from '@/components/AuthRequiredScreen';
import AppLoadError from '@/components/AppLoadError';
import AdminGate from '@/components/admin/AdminGate';
import ModuleGate from '@/components/auth/ModuleGate';
import DemoGate from '@/components/DemoGate';
import CrmGate from '@/components/CrmGate';
import KnowledgeGate from '@/components/KnowledgeGate';
import CustomerChatGate from '@/components/CustomerChatGate';
import Home from './pages/Home';
const BreakScheduler = lazy(() => import('./pages/BreakScheduler'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const ShiftScheduler = lazy(() => import('./pages/ShiftScheduler'));
const AdminShifts = lazy(() => import('./pages/AdminShifts'));
const AdminUsers = lazy(() => import('./pages/AdminUsers'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
import LiveDataSync from '@/components/LiveDataSync';
import FloatingChatWidget from '@/components/chat/FloatingChatWidget';
import SoftphoneWidget from '@/components/telephony/SoftphoneWidget';
import InstallAppBanner from '@/components/pwa/InstallAppBanner';
import { ChatPanelProvider } from '@/context/ChatPanelContext';
import { TelephonyProvider } from '@/context/TelephonyContext';
import { FloatingWidgetsLayerProvider } from '@/context/FloatingWidgetsLayerContext';
import { ChatUnreadProvider } from '@/hooks/useChatUnread';
import { ScreenShareSessionProvider } from '@/contexts/ScreenShareSessionContext';
const ChatRoute = lazy(() => import('./pages/ChatRoute'));
const CustomerChatGuestPage = lazy(() => import('./pages/CustomerChatGuestPage'));
const AgentCustomerChatPage = lazy(() => import('./pages/AgentCustomerChatPage'));
const CrmDashboard = lazy(() => import('./pages/CrmDashboard'));
const CrmNewReferral = lazy(() => import('./pages/CrmNewReferral'));
const CrmCustomerDetail = lazy(() => import('./pages/CrmCustomerDetail'));
const CrmLookupDeepLink = lazy(() => import('./pages/CrmLookupDeepLink'));
const AiAgentPage = lazy(() => import('./pages/AiAgentPage'));
import WealthyGuideLayout from '@/components/wealthy-guide/WealthyGuideLayout';
const WealthyGuideHome = lazy(() => import('./pages/wealthy-guide/WealthyGuideHome'));
const ManualChargeGuide = lazy(() => import('./pages/wealthy-guide/ManualChargeGuide'));
const PaymentLinkGuide = lazy(() => import('./pages/wealthy-guide/PaymentLinkGuide'));
const TransactionDetailsGuide = lazy(() => import('./pages/wealthy-guide/TransactionDetailsGuide'));
const ThreeDsSettingsGuide = lazy(() => import('./pages/wealthy-guide/ThreeDsSettingsGuide'));
const WordPressPluginGuide = lazy(() => import('./pages/wealthy-guide/WordPressPluginGuide'));
const ShvaErrorsGuide = lazy(() => import('./pages/wealthy-guide/ShvaErrorsGuide'));
const PhoneSystemGuide = lazy(() => import('./pages/wealthy-guide/PhoneSystemGuide'));
const ManualChargeGuestVideoPage = lazy(() => import('./pages/wealthy-guide/ManualChargeGuestVideoPage'));
const ManualChargeGuestPdfPage = lazy(() => import('./pages/wealthy-guide/ManualChargeGuestPdfPage'));
const PaymentLinkGuestVideoPage = lazy(() => import('./pages/wealthy-guide/PaymentLinkGuestVideoPage'));
const PaymentLinkGuestPdfPage = lazy(() => import('./pages/wealthy-guide/PaymentLinkGuestPdfPage'));
const TransactionDetailsGuestVideoPage = lazy(() => import('./pages/wealthy-guide/TransactionDetailsGuestVideoPage'));
const TransactionDetailsGuestPdfPage = lazy(() => import('./pages/wealthy-guide/TransactionDetailsGuestPdfPage'));
const ThreeDsSettingsGuestPdfPage = lazy(() => import('./pages/wealthy-guide/ThreeDsSettingsGuestPdfPage'));
const WordPressPluginGuestPdfPage = lazy(() => import('./pages/wealthy-guide/WordPressPluginGuestPdfPage'));
const ShvaErrorsGuestPdfPage = lazy(() => import('./pages/wealthy-guide/ShvaErrorsGuestPdfPage'));
const PhoneSystemGuestPdfPage = lazy(() => import('./pages/wealthy-guide/PhoneSystemGuestPdfPage'));
const WealthyGuideComingSoon = lazy(() => import('./pages/wealthy-guide/WealthyGuideComingSoon'));
const AdminCustomerChat = lazy(() => import('./pages/AdminCustomerChat'));
import AdminLocalhostLinksFloating from '@/components/admin/AdminLocalhostLinksFloating';
const RemoteSupportConsentPage = lazy(() => import('./pages/RemoteSupportConsentPage'));
const RemoteSupportPage = lazy(() => import('./pages/RemoteSupportPage'));
const ScreenShareGuestPage = lazy(() => import('./pages/ScreenShareGuestPage'));
const GuestJoinRedirectPage = lazy(() => import('./pages/GuestJoinRedirectPage'));
const DemoRecordingPlayPage = lazy(() => import('./pages/DemoRecordingPlayPage'));
const TrainingPage = lazy(() => import('./pages/TrainingPage'));
const AdminTraining = lazy(() => import('./pages/AdminTraining'));
const AdminRecordings = lazy(() => import('./pages/AdminRecordings'));
const AdminMetrics = lazy(() => import('./pages/AdminMetrics'));
const AdminCrmDepartments = lazy(() => import('./pages/AdminCrmDepartments'));
const AdminCrmRouting = lazy(() => import('./pages/AdminCrmRouting'));
const AdminCrmDashboard = lazy(() => import('./pages/AdminCrmDashboard'));
const AdminSecurityAudit = lazy(() => import('./pages/AdminSecurityAudit'));
const AdminSmsStats = lazy(() => import('./pages/AdminSmsStats'));
const AdminReviewSms = lazy(() => import('./pages/AdminReviewSms'));
const AdminKnowledge = lazy(() => import('./pages/AdminKnowledge'));
const AdminKnowledgePaymentGuide = lazy(() => import('./pages/AdminKnowledgePaymentGuide'));
const AdminKnowledgeAiAgent = lazy(() => import('./pages/AdminKnowledgeAiAgent'));
const AgentReviewSms = lazy(() => import('./pages/AgentReviewSms'));
const AgentMetricsPage = lazy(() => import('./pages/AgentMetricsPage'));
const AgentMetricsRankingPage = lazy(() => import('./pages/AgentMetricsRankingPage'));
import RouteErrorBoundary from '@/components/RouteErrorBoundary';
import { hasTopAppNav } from '@/lib/appNavPaths';
import { brandVisualEnabled } from '@/lib/brandShell';
import { applyHypDemoDocumentClasses, hypDemoAppShellClass } from '@/lib/hypPage';
import { Suspense, lazy, useEffect } from 'react';
import { AgentSessionProvider } from '@/hooks/useAgentSession';
import { cn } from '@/lib/utils';
import { isProductModuleEnabled } from '@/constants/productModules';

/** Routes of features that are off in this edition (VITE_ENABLED_MODULES) redirect home. */
function gate(moduleId, element) {
  return isProductModuleEnabled(moduleId) ? element : <Navigate to="/" replace />;
}

function TopAppNav() {
  const { pathname } = useLocation();
  if (!hasTopAppNav(pathname)) return null;
  return <AppNav />;
}

/** Offset for fixed AppNav — single place for all routed pages. */
function AppMain({ children }) {
  const { pathname } = useLocation();
  const showTopNav = hasTopAppNav(pathname);

  useEffect(() => {
    if (showTopNav) {
      document.documentElement.setAttribute('data-top-nav', '');
    } else {
      document.documentElement.removeAttribute('data-top-nav');
    }
  }, [showTopNav]);

  return (
    <main className={cn(showTopNav && 'pt-app-nav')}>
      {children}
    </main>
  );
}

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-live="polite">
      <div
        className="w-10 h-10 rounded-full border-[3px] border-primary/20 border-t-primary animate-spin"
        aria-hidden
      />
      <span className="sr-only">טוען…</span>
    </div>
  );
}

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();

  useEffect(() => {
    applyHypDemoDocumentClasses();
  }, []);

  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className={brandVisualEnabled ? "fixed inset-0 flex items-center justify-center hyp-scheduling-root" : "fixed inset-0 flex items-center justify-center m3-page"}>
        <div
          className={brandVisualEnabled ? "w-10 h-10 hyp-loader" : "w-10 h-10 rounded-full border-[3px] border-primary/20 border-t-primary animate-spin"}
          style={brandVisualEnabled ? undefined : { boxShadow: "var(--brand-glow-purple)" }}
          aria-hidden
        />
      </div>
    );
  }

  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      return <AuthRequiredScreen />;
    } else if (authError.type === 'unknown') {
      return <AppLoadError message={authError.message} />;
    }
  }

  return (
    <div className={hypDemoAppShellClass()}>
      <TopAppNav />
      <AppMain>
        <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/breaks" element={<ModuleGate module="breaks"><BreakScheduler /></ModuleGate>} />
        <Route path="/shifts" element={<ModuleGate module="shifts"><RouteErrorBoundary><ShiftScheduler /></RouteErrorBoundary></ModuleGate>} />
        <Route path="/training" element={gate("training", <ModuleGate module="training"><TrainingPage /></ModuleGate>)} />
        <Route path="/metrics" element={gate("metrics", <ModuleGate module="metrics"><AgentMetricsPage /></ModuleGate>)} />
        <Route path="/metrics/ranking" element={gate("metrics", <ModuleGate module="metrics"><AgentMetricsRankingPage /></ModuleGate>)} />
        <Route path="/chat/guest" element={gate("customer_chat", <CustomerChatGate><CustomerChatGuestPage /></CustomerChatGate>)} />
        <Route path="/chat" element={gate("internal_chat", <ChatRoute />)} />
        <Route path="/customer-chat" element={gate("customer_chat", <ModuleGate module="customer_chat"><CustomerChatGate><AgentCustomerChatPage /></CustomerChatGate></ModuleGate>)} />
        <Route path="/crm" element={gate("crm", <CrmGate require="access" deferHydration><RouteErrorBoundary><CrmDashboard /></RouteErrorBoundary></CrmGate>)} />
        <Route path="/crm/new" element={gate("crm", <CrmGate require="agent"><RouteErrorBoundary><CrmNewReferral /></RouteErrorBoundary></CrmGate>)} />
        <Route path="/crm/lookup" element={gate("crm", <CrmGate require="access"><RouteErrorBoundary><CrmLookupDeepLink /></RouteErrorBoundary></CrmGate>)} />
        <Route path="/crm/:id" element={gate("crm", <CrmGate require="access"><RouteErrorBoundary><CrmCustomerDetail /></RouteErrorBoundary></CrmGate>)} />
        <Route path="/remote-support" element={gate("remote_support", <ModuleGate module="remote_support"><RemoteSupportPage /></ModuleGate>)} />
        <Route path="/review-sms" element={gate("google_review", <ModuleGate module="google_review"><AgentReviewSms /></ModuleGate>)} />
        <Route
          path="/remote-support/recordings/play"
          element={gate("remote_support", <DemoGate><DemoRecordingPlayPage /></DemoGate>)}
        />
        <Route path="/j/:token" element={gate("remote_support", <RouteErrorBoundary><GuestJoinRedirectPage /></RouteErrorBoundary>)} />
        <Route path="/guide/manual-charge/video" element={gate("knowledge_guide", <RouteErrorBoundary><ManualChargeGuestVideoPage /></RouteErrorBoundary>)} />
        <Route path="/guide/manual-charge/pdf" element={gate("knowledge_guide", <RouteErrorBoundary><ManualChargeGuestPdfPage /></RouteErrorBoundary>)} />
        <Route path="/guide/payment-link/video" element={gate("knowledge_guide", <RouteErrorBoundary><PaymentLinkGuestVideoPage /></RouteErrorBoundary>)} />
        <Route path="/guide/payment-link/pdf" element={gate("knowledge_guide", <RouteErrorBoundary><PaymentLinkGuestPdfPage /></RouteErrorBoundary>)} />
        <Route path="/guide/transaction-details/video" element={gate("knowledge_guide", <RouteErrorBoundary><TransactionDetailsGuestVideoPage /></RouteErrorBoundary>)} />
        <Route path="/guide/transaction-details/pdf" element={gate("knowledge_guide", <RouteErrorBoundary><TransactionDetailsGuestPdfPage /></RouteErrorBoundary>)} />
        <Route path="/guide/3ds-settings/pdf" element={gate("knowledge_guide", <RouteErrorBoundary><ThreeDsSettingsGuestPdfPage /></RouteErrorBoundary>)} />
        <Route path="/guide/wordpress-plugin/pdf" element={gate("knowledge_guide", <RouteErrorBoundary><WordPressPluginGuestPdfPage /></RouteErrorBoundary>)} />
        <Route path="/guide/shva-errors/pdf" element={gate("knowledge_guide", <RouteErrorBoundary><ShvaErrorsGuestPdfPage /></RouteErrorBoundary>)} />
        <Route path="/guide/phone-system/pdf" element={gate("knowledge_guide", <RouteErrorBoundary><PhoneSystemGuestPdfPage /></RouteErrorBoundary>)} />
        <Route path="/support/consent/:token" element={gate("remote_support", <RouteErrorBoundary><RemoteSupportConsentPage /></RouteErrorBoundary>)} />
        <Route path="/support/screen/:sessionId" element={gate("remote_support", <RouteErrorBoundary><ScreenShareGuestPage /></RouteErrorBoundary>)} />
        <Route path="/ai-agent" element={gate("ai_agent", <ModuleGate module="ai_agent"><AiAgentPage /></ModuleGate>)} />
        <Route path="/knowledge/wealthy-guide" element={gate("knowledge_guide", <ModuleGate module="knowledge_guide"><KnowledgeGate><WealthyGuideLayout /></KnowledgeGate></ModuleGate>)}>
          <Route index element={<WealthyGuideHome />} />
          <Route path="manual-charge" element={<ManualChargeGuide />} />
          <Route path="payment-link" element={<PaymentLinkGuide />} />
          <Route path="transaction-details" element={<TransactionDetailsGuide />} />
          <Route path="3ds-settings" element={<ThreeDsSettingsGuide />} />
          <Route path="wordpress-plugin" element={<WordPressPluginGuide />} />
          <Route path="shva-errors" element={<ShvaErrorsGuide />} />
          <Route path="phone-system" element={<PhoneSystemGuide />} />
          <Route path="*" element={<WealthyGuideComingSoon />} />
        </Route>
        <Route path="/knowledge" element={gate("knowledge_guide", <Navigate to="/knowledge/wealthy-guide" replace />)} />
        <Route path="/admin" element={<AdminGate><AdminDashboard /></AdminGate>} />
        <Route path="/admin/customer-chat" element={gate("customer_chat", <CustomerChatGate><AdminGate><AdminCustomerChat /></AdminGate></CustomerChatGate>)} />
        <Route path="/admin/shifts" element={<AdminGate><AdminShifts /></AdminGate>} />
        <Route path="/admin/users" element={<AdminGate><AdminUsers /></AdminGate>} />
        <Route path="/admin/training" element={gate("training", <AdminGate><AdminTraining /></AdminGate>)} />
        <Route path="/admin/recordings" element={gate("remote_support", <AdminGate><AdminRecordings /></AdminGate>)} />
        <Route path="/admin/metrics" element={gate("metrics", <AdminGate><AdminMetrics /></AdminGate>)} />
        <Route path="/admin/crm" element={gate("crm", <CrmGate require="admin"><RouteErrorBoundary><AdminCrmDashboard /></RouteErrorBoundary></CrmGate>)} />
        <Route path="/admin/crm/departments" element={gate("crm", <CrmGate require="admin"><AdminCrmDepartments /></CrmGate>)} />
        <Route path="/admin/crm/routing" element={gate("crm", <CrmGate require="admin"><AdminCrmRouting /></CrmGate>)} />
        <Route path="/admin/security-audit" element={<AdminGate><AdminSecurityAudit /></AdminGate>} />
        <Route path="/admin/sms-stats" element={gate("google_review", <AdminGate><AdminSmsStats /></AdminGate>)} />
        <Route path="/admin/review-sms" element={gate("google_review", <AdminGate><AdminReviewSms /></AdminGate>)} />
        <Route path="/admin/knowledge" element={gate("knowledge_guide", <AdminGate><AdminKnowledge /></AdminGate>)}>
          <Route index element={<Navigate to="payment-guide" replace />} />
          <Route path="payment-guide" element={<AdminKnowledgePaymentGuide />} />
          <Route path="ai-agent" element={<AdminKnowledgeAiAgent />} />
        </Route>
        <Route
          path="/admin/recordings/play"
          element={gate("remote_support", <AdminGate>
              <DemoRecordingPlayPage backTo="/admin/recordings" />
            </AdminGate>)}
        />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="*" element={<PageNotFound />} />
        </Routes>
        </Suspense>
      </AppMain>
      {isProductModuleEnabled('internal_chat') && <FloatingChatWidget />}
      {isProductModuleEnabled('telephony') && <SoftphoneWidget />}
      <AdminLocalhostLinksFloating />
    </div>
  );
};

function App() {
  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <LiveDataSync />
        <Router>
          <AgentSessionProvider>
            <FloatingWidgetsLayerProvider>
            <ChatPanelProvider>
              <TelephonyProvider>
                <ChatUnreadProvider>
                  <ScreenShareSessionProvider>
                    <AuthenticatedApp />
                  </ScreenShareSessionProvider>
                </ChatUnreadProvider>
              </TelephonyProvider>
            </ChatPanelProvider>
          </FloatingWidgetsLayerProvider>
          </AgentSessionProvider>
        </Router>
        <Toaster />
        <InstallAppBanner />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App
