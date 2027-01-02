import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { Loading } from "./components/ui";
import { useAuth } from "./contexts/AuthContext";
import AppLayout, { MorePage } from "./layouts/AppLayout";
import { ForgotPage, InviteCodePage, InvitePage, LoginPage, RegisterPage, ResetPage } from "./pages/auth";
import Dashboard from "./pages/Dashboard";
import { ExpensesPage, IncomesPage, MovementsPage, SettlementPage } from "./pages/Money";
import { AssistantPage, CalendarPage, LearnPage, NotificationsPage, ReportsPage, ReviewPage, SettingsPage, SimulatorPage } from "./pages/More";
import Onboarding from "./pages/Onboarding";
import { BudgetPage, DebtsPage, GoalsPage } from "./pages/Planning";

function RequireAuth() {
  const { me, loading } = useAuth();
  if (loading) return <Loading />;
  return me ? <Outlet /> : <Navigate to="/entrar" replace />;
}
function RequireCouple() {
  const { me } = useAuth();
  return me?.couple ? <Outlet /> : <Navigate to="/boas-vindas" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/entrar" element={<LoginPage />} />
      <Route path="/cadastro" element={<RegisterPage />} />
      <Route path="/recuperar-senha" element={<ForgotPage />} />
      <Route path="/redefinir-senha" element={<ResetPage />} />
      <Route path="/convite" element={<InviteCodePage />} />
      <Route path="/convite/:token" element={<InvitePage />} />
      <Route element={<RequireAuth />}>
        <Route path="/boas-vindas" element={<Onboarding />} />
        <Route element={<RequireCouple />}>
          <Route element={<AppLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="/movimentacoes" element={<MovementsPage />} />
            <Route path="/receitas" element={<IncomesPage />} />
            <Route path="/despesas" element={<ExpensesPage />} />
            <Route path="/divisao" element={<SettlementPage />} />
            <Route path="/dividas" element={<DebtsPage />} />
            <Route path="/metas" element={<GoalsPage />} />
            <Route path="/planejamento" element={<BudgetPage />} />
            <Route path="/calendario" element={<CalendarPage />} />
            <Route path="/notificacoes" element={<NotificationsPage />} />
            <Route path="/aprender" element={<LearnPage />} />
            <Route path="/revisao" element={<ReviewPage />} />
            <Route path="/simulador" element={<SimulatorPage />} />
            <Route path="/relatorios" element={<ReportsPage />} />
            <Route path="/assistente" element={<AssistantPage />} />
            <Route path="/configuracoes" element={<SettingsPage />} />
            <Route path="/mais" element={<MorePage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
