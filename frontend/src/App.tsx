/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { RequireAuth } from "./components/RequireAuth";
import { DesktopOnlyGate } from "./components/DesktopOnlyGate";
import { ScrollToTop } from "./components/ScrollToTop";

import LandingPage from "./pages/public/LandingPage";
import VerifyPage from "./pages/public/VerifyPage";
import DevInfoPage from "./pages/public/DevInfoPage";
import DemoPage from "./pages/public/DemoPage";
import ResetPasswordPage from "./pages/public/ResetPasswordPage";
import InstitutionLoginPage from "./pages/public/InstitutionLoginPage";
import StudentLoginPage from "./pages/public/StudentLoginPage";
import RecruiterLoginPage from "./pages/public/RecruiterLoginPage";
import AdminLoginPage from "./pages/public/AdminLoginPage";

import InstitutionOverviewPage from "./pages/institution/OverviewPage";
import InstitutionStudentsPage from "./pages/institution/StudentsPage";
import InstitutionStudentDetailPage from "./pages/institution/StudentDetailPage";
import InstitutionCertificateTypesPage from "./pages/institution/CertificateTypesPage";
import InstitutionTemplatesPage from "./pages/institution/TemplatesPage";
import InstitutionNewTemplatePage from "./pages/institution/NewTemplatePage";
import InstitutionIssuePage from "./pages/institution/IssuePage";
import InstitutionBulkIssuancePage from "./pages/institution/BulkIssuancePage";
import InstitutionEligibleCandidatesPage from "./pages/institution/EligibleCandidatesPage";
import InstitutionStaffPage from "./pages/institution/StaffPage";

import StudentCertificatesPage from "./pages/student/CertificatesPage";
import StudentJobsPage from "./pages/student/JobsPage";
import StudentRequestsPage from "./pages/student/RequestsPage";
import StudentProfilePage from "./pages/student/ProfilePage";

import RecruiterJobsPage from "./pages/recruiter/JobsPage";
import RecruiterNewJobPage from "./pages/recruiter/NewJobPage";
import RecruiterJobDetailPage from "./pages/recruiter/JobDetailPage";

import AdminOverviewPage from "./pages/admin/OverviewPage";
import AdminInstitutionsPage from "./pages/admin/InstitutionsPage";
import AdminRecruitersPage from "./pages/admin/RecruitersPage";
import AdminOnboardingPage from "./pages/admin/OnboardingPage";
import AdminJobsPage from "./pages/admin/JobsPage";
import AdminApiClientsPage from "./pages/admin/ApiClientsPage";
import AdminAuditLogPage from "./pages/admin/AuditLogPage";
import AdminSettingsPage from "./pages/admin/SettingsPage";

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/verify" element={<VerifyPage />} />
          <Route path="/verify/:certificateId" element={<VerifyPage />} />
          <Route path="/dev-info" element={<DevInfoPage />} />
          <Route path="/demo" element={<DemoPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          <Route path="/institution/login" element={<InstitutionLoginPage />} />
          <Route
            path="/institution"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["INSTITUTION_ADMIN", "ACADEMIC_MANAGER", "PLACEMENT_OFFICER"]}>
                  <InstitutionOverviewPage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />
          <Route
            path="/institution/students"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["INSTITUTION_ADMIN", "ACADEMIC_MANAGER", "PLACEMENT_OFFICER"]}>
                  <InstitutionStudentsPage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />
          <Route
            path="/institution/students/:id"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["INSTITUTION_ADMIN", "ACADEMIC_MANAGER", "PLACEMENT_OFFICER"]}>
                  <InstitutionStudentDetailPage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />
          <Route
            path="/institution/certificate-types"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["INSTITUTION_ADMIN"]}>
                  <InstitutionCertificateTypesPage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />
          <Route
            path="/institution/templates"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["INSTITUTION_ADMIN"]}>
                  <InstitutionTemplatesPage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />
          <Route
            path="/institution/templates/new"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["INSTITUTION_ADMIN"]}>
                  <InstitutionNewTemplatePage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />
          <Route
            path="/institution/templates/:id/edit"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["INSTITUTION_ADMIN"]}>
                  <InstitutionNewTemplatePage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />
          <Route
            path="/institution/issue"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["INSTITUTION_ADMIN"]}>
                  <InstitutionIssuePage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />
          <Route
            path="/institution/bulk-issuance"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["INSTITUTION_ADMIN"]}>
                  <InstitutionBulkIssuancePage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />

          <Route
            path="/institution/eligible-candidates"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["PLACEMENT_OFFICER"]}>
                  <InstitutionEligibleCandidatesPage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />
          <Route
            path="/institution/staff"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["INSTITUTION_ADMIN"]}>
                  <InstitutionStaffPage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />

          <Route path="/student/login" element={<StudentLoginPage />} />
          <Route
            path="/student"
            element={
              <RequireAuth roles={["STUDENT"]}>
                <StudentCertificatesPage />
              </RequireAuth>
            }
          />
          <Route
            path="/student/jobs"
            element={
              <RequireAuth roles={["STUDENT"]}>
                <StudentJobsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/student/requests"
            element={
              <RequireAuth roles={["STUDENT"]}>
                <StudentRequestsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/student/profile"
            element={
              <RequireAuth roles={["STUDENT"]}>
                <StudentProfilePage />
              </RequireAuth>
            }
          />

          <Route path="/recruiter/login" element={<RecruiterLoginPage />} />
          <Route
            path="/recruiter"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["RECRUITER"]}>
                  <RecruiterJobsPage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />
          <Route
            path="/recruiter/jobs/new"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["RECRUITER"]}>
                  <RecruiterNewJobPage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />
          <Route
            path="/recruiter/jobs/:id"
            element={
              <DesktopOnlyGate>
                <RequireAuth roles={["RECRUITER"]}>
                  <RecruiterJobDetailPage />
                </RequireAuth>
              </DesktopOnlyGate>
            }
          />

          <Route path="/ad-login" element={<AdminLoginPage />} />
          <Route
            path="/admin"
            element={
              <RequireAuth roles={["SUPER_ADMIN"]}>
                <AdminOverviewPage />
              </RequireAuth>
            }
          />
          <Route
            path="/admin/institutions"
            element={
              <RequireAuth roles={["SUPER_ADMIN"]}>
                <AdminInstitutionsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/admin/recruiters"
            element={
              <RequireAuth roles={["SUPER_ADMIN"]}>
                <AdminRecruitersPage />
              </RequireAuth>
            }
          />
          <Route
            path="/admin/onboarding"
            element={
              <RequireAuth roles={["SUPER_ADMIN"]}>
                <AdminOnboardingPage />
              </RequireAuth>
            }
          />
          <Route
            path="/admin/jobs"
            element={
              <RequireAuth roles={["SUPER_ADMIN"]}>
                <AdminJobsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/admin/api-clients"
            element={
              <RequireAuth roles={["SUPER_ADMIN"]}>
                <AdminApiClientsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/admin/audit-log"
            element={
              <RequireAuth roles={["SUPER_ADMIN"]}>
                <AdminAuditLogPage />
              </RequireAuth>
            }
          />
          <Route
            path="/admin/settings"
            element={
              <RequireAuth roles={["SUPER_ADMIN"]}>
                <AdminSettingsPage />
              </RequireAuth>
            }
          />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
