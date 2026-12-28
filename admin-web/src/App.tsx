import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { AuthProvider } from "./contexts/AuthContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import { NotificationProvider } from "./contexts/NotificationContext";
import Layout from "./components/layout/Layout";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import ProtectedRoute from "./components/common/ProtectedRoute";
import Loading from "./components/common/Loading";

// Every page but the first two a visitor sees is its own chunk, loaded
// when it is first opened.
const RegisterPage = lazy(() => import("./pages/RegisterPage"));
const PrivacyPage = lazy(() => import("./pages/PrivacyPage"));
const ZonePage = lazy(() => import("./pages/ZonePage"));
const OperationsDashboardPage = lazy(() => import("./pages/OperationsDashboardPage"));
const ProjectsPage = lazy(() => import("./pages/ProjectsPage"));
const ProjectPlanPage = lazy(() => import("./pages/ProjectPlanPage"));
const OrganizationPage = lazy(() => import("./pages/OrganizationPage"));
const RequestsPage = lazy(() => import("./pages/RequestsPage"));
const SkillsPage = lazy(() => import("./pages/SkillsPage"));
const PerformancePage = lazy(() => import("./pages/PerformancePage"));
const DevelopmentPage = lazy(() => import("./pages/DevelopmentPage"));
const PayPage = lazy(() => import("./pages/PayPage"));
const HrAnalyticsPage = lazy(() => import("./pages/HrAnalyticsPage"));
const TasksPage = lazy(() => import("./pages/TasksPage"));
const WorkLogsPage = lazy(() => import("./pages/WorkLogsPage"));
const FiveSPage = lazy(() => import("./pages/FiveSPage"));
const IdeasPage = lazy(() => import("./pages/IdeasPage"));
const HuddlePage = lazy(() => import("./pages/HuddlePage"));
const WallPage = lazy(() => import("./pages/WallPage"));
const AuditInsightsPage = lazy(() => import("./pages/AuditInsightsPage"));
const SetupPage = lazy(() => import("./pages/SetupPage"));
const HistoryPage = lazy(() => import("./pages/HistoryPage"));
const GembaPage = lazy(() => import("./pages/GembaPage"));
const WeeklyCheckinPage = lazy(() => import("./pages/WeeklyCheckinPage"));
const AuditTemplatesPage = lazy(() => import("./pages/AuditTemplatesPage"));
const MonthlyReportPage = lazy(() => import("./pages/MonthlyReportPage"));
const MonitoringPage = lazy(() => import("./pages/MonitoringPage"));
const PeriodReportPage = lazy(() => import("./pages/PeriodReportPage"));
const ProgressBoardPage = lazy(() => import("./pages/ProgressBoardPage"));
const MonthPlanPage = lazy(() => import("./pages/MonthPlanPage"));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage"));
const CalendarPage = lazy(() => import("./pages/CalendarPage"));
const NotesPage = lazy(() => import("./pages/NotesPage"));
const DailyGoalsPage = lazy(() => import("./pages/DailyGoalsPage"));
const PomodoroPage = lazy(() => import("./pages/PomodoroPage"));
const BadgesPage = lazy(() => import("./pages/BadgesPage"));
const TeamUsersPage = lazy(() => import("./pages/TeamUsersPage"));
const DepartmentsPage = lazy(() => import("./pages/DepartmentsPage"));
const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const AccountPage = lazy(() => import("./pages/AccountPage"));
const FeedbackPage = lazy(() => import("./pages/FeedbackPage"));
const UsabilityPage = lazy(() => import("./pages/UsabilityPage"));
const HelpPage = lazy(() => import("./pages/HelpPage"));
const ForgotPasswordPage = lazy(() => import("./pages/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage"));
const ConfirmEmailPage = lazy(() => import("./pages/ConfirmEmailPage"));
const AcceptInvitationPage = lazy(() => import("./pages/AcceptInvitationPage"));
const OrganizationsPage = lazy(() => import("./pages/OrganizationsPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const AuditLogPage = lazy(() => import("./pages/AuditLogPage"));
const AdminDashboardPage = lazy(() => import("./pages/AdminDashboardPage"));
const QuestionnairesPage = lazy(() => import("./pages/QuestionnairesPage"));
const ResponsesPage = lazy(() => import("./pages/ResponsesPage"));
const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage"));
const ExpensesPage = lazy(() => import("./pages/ExpensesPage"));

const adminRoles = ["admin", "super_admin"];
// Whoever runs other people's work.
const managerRoles = ["manager", "admin", "organization_admin", "super_admin"];

function App() {
  return (
    <ThemeProvider>
      <NotificationProvider>
        <AuthProvider>
            <Toaster position="top-right" />
            <Suspense fallback={<Loading fullscreen />}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
              <Route path="/confirm-email/:token" element={<ConfirmEmailPage />} />
              <Route path="/accept-invitation" element={<AcceptInvitationPage />} />

              {/* On a television: no menu around it. */}
              <Route
                path="/huddle/wall"
                element={
                  <ProtectedRoute permission="checkins:team">
                    <WallPage />
                  </ProtectedRoute>
                }
              />

              <Route
                element={
                  <ProtectedRoute>
                    <Layout />
                  </ProtectedRoute>
                }
              >
                <Route path="dashboard" element={<OperationsDashboardPage />} />
                {/* Where directive notifications pointed until their link was corrected; those already sent still do. */}
                <Route path="home" element={<Navigate to="/dashboard" replace />} />
                <Route path="projects" element={<ProjectsPage />} />
                <Route path="projects/:id/plan" element={<ProjectPlanPage />} />
                <Route path="organization" element={<OrganizationPage />} />
                <Route path="requests" element={<ProtectedRoute permission="requests:use"><RequestsPage /></ProtectedRoute>} />
                <Route path="skills" element={<SkillsPage />} />
                <Route path="performance" element={<PerformancePage />} />
                <Route path="development" element={<DevelopmentPage />} />
                <Route path="pay" element={<PayPage />} />
                <Route path="hr-analytics" element={<ProtectedRoute permission="workload:read"><HrAnalyticsPage /></ProtectedRoute>} />
                <Route path="tasks/:taskId?" element={<TasksPage />} />
                <Route path="progress" element={<ProtectedRoute permission="worklogs:read"><ProgressBoardPage /></ProtectedRoute>} />
                <Route path="plan" element={<MonthPlanPage />} />
                <Route path="kanban" element={<Navigate to="/tasks" replace />} />
                <Route path="calendar" element={<CalendarPage />} />
                <Route path="work-logs" element={<ProtectedRoute permission="worklogs:read"><WorkLogsPage /></ProtectedRoute>} />
                <Route path="time" element={<ProtectedRoute permission="worklogs:read"><WorkLogsPage /></ProtectedRoute>} />
                <Route path="fives" element={<FiveSPage />} />
                {/*
                  What a zone's label on the wall opens. Inside the protected
                  layout: an area's standard, its owner and what is still
                  red-tagged are the organization's, not the public's.
                */}
                <Route path="zone/:planId/:zoneId" element={<ZonePage />} />
                <Route
                  path="audit-templates"
                  element={<AuditTemplatesPage />}
                />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="reports" element={<MonthlyReportPage />} />
                <Route path="reports/period" element={<PeriodReportPage />} />
                <Route path="monitoring" element={<ProtectedRoute permission="workload:read"><MonitoringPage /></ProtectedRoute>} />
                <Route path="export" element={<Navigate to="/reports" replace />} />
                <Route path="notes" element={<NotesPage />} />
                <Route path="goals" element={<ProtectedRoute permission="goals:read"><DailyGoalsPage /></ProtectedRoute>} />
                <Route path="pomodoro" element={<PomodoroPage />} />
                <Route path="badges" element={<BadgesPage />} />
                <Route
                  path="users"
                  element={
                    <ProtectedRoute permission="users:read">
                      <TeamUsersPage />
                    </ProtectedRoute>
                  }
                />
                {/* Departments are browser-local still, so there is no server
                    permission to name for this one. */}
                <Route
                  path="departments"
                  element={
                    <ProtectedRoute roles={adminRoles}>
                      <DepartmentsPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="account" element={<AccountPage />} />
                <Route path="help" element={<HelpPage />} />
                <Route path="feedback" element={<FeedbackPage />} />
                <Route path="usability" element={<UsabilityPage />} />
                <Route
                  path="organizations"
                  element={
                    <ProtectedRoute permission="organization:update">
                      <OrganizationsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="settings"
                  element={
                    <ProtectedRoute permission="organization:update">
                      <SettingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="audit"
                  element={
                    <ProtectedRoute permission="auditlog:read">
                      <AuditLogPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="admin"
                  element={
                    <ProtectedRoute roles={adminRoles}>
                      <AdminDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="assessments" element={<QuestionnairesPage />} />
                <Route
                  path="questionnaires"
                  element={<Navigate to="/assessments" replace />}
                />
                <Route path="responses" element={<ResponsesPage />} />
                <Route path="ideas" element={<IdeasPage />} />
                <Route path="weekly" element={<ProtectedRoute permission="checkins:write"><WeeklyCheckinPage /></ProtectedRoute>} />
                <Route path="huddle" element={<HuddlePage />} />
                <Route path="audit-insights" element={<AuditInsightsPage />} />
                <Route path="history" element={<HistoryPage />} />
                <Route
                  path="gemba"
                  element={
                    <ProtectedRoute roles={managerRoles}>
                      <GembaPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="setup"
                  element={
                    <ProtectedRoute roles={adminRoles}>
                      <SetupPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="analytics" element={<AnalyticsPage />} />
                <Route path="expenses" element={<ProtectedRoute permission="expenses:read"><ExpensesPage /></ProtectedRoute>} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </Suspense>
        </AuthProvider>
      </NotificationProvider>
    </ThemeProvider>
  );
}

export default App;
