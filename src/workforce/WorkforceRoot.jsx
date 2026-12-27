import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "./workforce.css";
import "./manager.css";
import "./employee.css";
import LiveDataSync from "@/components/LiveDataSync";
import { AgentSessionProvider } from "@/hooks/useAgentSession";
import { useAgentModules } from "@/hooks/useAgentModules";
import { queryClientInstance } from "@/lib/query-client";
import { ShieldOff } from "lucide-react";
import AppShell from "./AppShell";
import CrashBoundary from "./CrashBoundary";
import Entrance from "./Entrance";
import EmployeeHome from "./EmployeeHome";
import EmployeeBreaks from "./EmployeeBreaks";
import EmployeeShifts from "./EmployeeShifts";
import ManagerHome from "./ManagerHome";
import ManagerAudit from "./ManagerAudit";
import ManagerBreaks from "./ManagerBreaks";
import ManagerShifts from "./ManagerShifts";
import ManagerTeam from "./ManagerTeam";
import Profile from "./Profile";
import { useMe } from "./data";
import { EmptyState, Toaster } from "./ui";
import { followUpdates, trackKeyboard } from "./platform";

trackKeyboard();
followUpdates();

function Module({ id, children }) {
  const { hasModule } = useAgentModules();
  if (hasModule(id)) return children;
  return (
    <EmptyState icon={ShieldOff} title="האזור הזה לא פתוח עבורך">
      מנהל המוקד יכול לפתוח את הגישה באזור הצוות.
    </EmptyState>
  );
}

function Screens() {
  const { name, isManager, likelySignedIn } = useMe();
  // One gate for every route: without a session nothing but the entrance renders.
  if (!likelySignedIn) return <Entrance />;

  return (
    // Remounts on a role or persona change, so no screen state crosses between roles.
    <AppShell key={`${isManager}:${name}`}>
      <CrashBoundary>
        {isManager ? (
          <Routes>
            <Route path="/" element={<ManagerHome />} />
            <Route path="/admin" element={<ManagerBreaks />} />
            <Route path="/admin/shifts" element={<ManagerShifts />} />
            <Route path="/admin/users" element={<ManagerTeam />} />
            <Route path="/admin/security-audit" element={<ManagerAudit />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/breaks" element={<Navigate to="/admin" replace />} />
            <Route path="/shifts" element={<Navigate to="/admin/shifts" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        ) : (
          <Routes>
            <Route path="/" element={<EmployeeHome />} />
            <Route path="/breaks" element={<Module id="breaks"><EmployeeBreaks /></Module>} />
            <Route path="/shifts" element={<Module id="shifts"><EmployeeShifts /></Module>} />
            <Route path="/profile" element={<Profile />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </CrashBoundary>
    </AppShell>
  );
}

/** Root of the workforce demo edition. Replaces src/App.jsx through a build alias (vite.config.js). */
export default function WorkforceRoot() {
  return (
    <QueryClientProvider client={queryClientInstance}>
      <LiveDataSync />
      <BrowserRouter>
        <AgentSessionProvider>
          <Screens />
        </AgentSessionProvider>
      </BrowserRouter>
      <Toaster />
    </QueryClientProvider>
  );
}
