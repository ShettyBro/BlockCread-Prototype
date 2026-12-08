/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { PortalLayout } from "../../layouts/PortalLayout";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { studentApi, type StudentProfile } from "../../api/student";
import { STUDENT_NAV } from "./nav";

function Field({ label, value }: { label: string; value: string | number | null | undefined }) {
  return (
    <div className="rounded-xl border p-4" style={{ borderColor: "var(--border)" }}>
      <p className="text-xs text-ink-faint uppercase">{label}</p>
      <p className="mt-1 text-sm">{value === null || value === undefined || value === "" ? "—" : value}</p>
    </div>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    studentApi
      .profile()
      .then(setProfile)
      .catch((err) => setError(isApiError(err) ? err.message : "Couldn't load your profile."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <PortalLayout roleLabel="Student" displayName={user?.displayName ?? ""} navItems={STUDENT_NAV} title="My profile">
      <p className="mb-4 text-sm text-ink-muted">
        This is what BlockCred and recruiters see about you. It's read-only here — if
        anything needs correcting, contact your institution directly.
      </p>
      {error && <p className="text-sm" style={{ color: "var(--danger)" }}>{error}</p>}

      {loading ? (
        <p className="text-sm text-ink-faint">Loading…</p>
      ) : profile ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name" value={profile.fullName} />
          <Field label="Student ID" value={profile.studentIdentifier} />
          <Field label="Email" value={profile.email} />
          <Field label="Phone" value={profile.phone} />
          <Field label="Institution" value={profile.institutionName} />
          <Field label="Domain" value={profile.domain} />
          <Field label="Course" value={profile.course} />
          <Field label="Specialization" value={profile.specialization} />
          <Field label="Current semester" value={profile.currentSemester != null && profile.totalSemesters != null ? `${profile.currentSemester} of ${profile.totalSemesters}` : profile.currentSemester} />
          <Field label="CGPA" value={profile.cgpa} />
          <Field label="Backlogs" value={profile.backlogs} />
          <Field label="Graduation year" value={profile.graduationYear} />
        </div>
      ) : null}
    </PortalLayout>
  );
}
