/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PortalLayout } from "../../layouts/PortalLayout";
import { StatCard } from "../../components/StatCard";
import { useAuth } from "../../contexts/AuthContext";
import { institutionApi, type InstitutionStats } from "../../api/institution";
import { recruiterApi } from "../../api/recruiter";
import { isApiError } from "../../contexts/AuthContext";
import { getInstitutionNav } from "./nav";

export default function OverviewPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "INSTITUTION_ADMIN";
  const isAcademicManager = user?.role === "ACADEMIC_MANAGER";
  const isPlacementOfficer = user?.role === "PLACEMENT_OFFICER";
  const [stats, setStats] = useState<InstitutionStats | null>(null);
  const [openJobs, setOpenJobs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    institutionApi
      .stats()
      .then(setStats)
      .catch((err) => setError(isApiError(err) ? err.message : "Couldn't load stats."));
  }, []);

  useEffect(() => {
    if (!isPlacementOfficer) return;
    recruiterApi
      .jobs()
      .then((r) => setOpenJobs(r.items.length))
      .catch(() => {});
  }, [isPlacementOfficer]);

  return (
    <PortalLayout roleLabel="Institution" displayName={user?.displayName ?? ""} navItems={getInstitutionNav(user?.role)} title="Overview">
      {error && <p className="mb-4 text-sm" style={{ color: "var(--danger)" }}>{error}</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Students" value={stats ? String(stats.students) : "—"} />
        {isPlacementOfficer ? (
          <StatCard label="Open jobs" value={openJobs != null ? String(openJobs) : "—"} />
        ) : (
          <>
            <StatCard label="Certificates issued" value={stats ? String(stats.certificatesIssued) : "—"} />
            <StatCard label="Times checked by others" value={stats ? String(stats.verifications) : "—"} />
          </>
        )}
      </div>

      <div
        className="mt-8 rounded-2xl border p-6"
        style={{ borderColor: "var(--border)", background: "var(--surface)" }}
      >
        <p className="font-display text-lg">Get started</p>
        <div className="mt-4 flex flex-wrap gap-3">
          {isAcademicManager && (
            <Link
              to="/institution/students"
              className="rounded-lg border px-4 py-2 text-xs font-medium"
              style={{ borderColor: "var(--border-strong)" }}
            >
              Add a student
            </Link>
          )}
          {isAdmin && (
            <>
              <Link
                to="/institution/templates/new"
                className="rounded-lg border px-4 py-2 text-xs font-medium"
                style={{ borderColor: "var(--border-strong)" }}
              >
                Design a certificate
              </Link>
              <Link
                to="/institution/issue"
                className="rounded-lg px-4 py-2 text-xs font-medium text-black"
                style={{ background: "var(--accent)" }}
              >
                Issue a certificate
              </Link>
            </>
          )}
          {isPlacementOfficer && (
            <Link
              to="/institution/eligible-candidates"
              className="rounded-lg px-4 py-2 text-xs font-medium text-black"
              style={{ background: "var(--accent)" }}
            >
              View eligible candidates
            </Link>
          )}
        </div>
      </div>
    </PortalLayout>
  );
}
