/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PortalLayout } from "../../layouts/PortalLayout";
import { Button } from "../../components/Button";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { institutionApi, type StudentRow, type SemesterRecord } from "../../api/institution";
import { getInstitutionNav } from "./nav";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { AcademicCatalogFields } from "./AcademicCatalogFields";
import { NumField } from "./NumField";
import { SemesterTable, useSemesterDrafts } from "./SemesterFields";

export default function StudentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const canEdit = user?.role === "ACADEMIC_MANAGER";

  const [student, setStudent] = useState<StudentRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmingSave, setConfirmingSave] = useState(false);
  const [loadedRecord, setLoadedRecord] = useState(false);
  const [academicRecordError, setAcademicRecordError] = useState<string | null>(null);
  const [semesters, setSemesters] = useState<SemesterRecord[]>([]);
  const { draftFor, updateDraft, resetFrom, validateSingleActive } = useSemesterDrafts(semesters);

  const [editingIdentity, setEditingIdentity] = useState(false);
  const [identityForm, setIdentityForm] = useState({ firstName: "", middleName: "", lastName: "", email: "", phone: "" });
  const [identitySaving, setIdentitySaving] = useState(false);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [confirmingIdentity, setConfirmingIdentity] = useState(false);

  const [form, setForm] = useState({
    qualificationId: "",
    courseId: "",
    specializationId: "",
    graduationYear: "",
    courseDurationYears: "",
    currentSemester: "",
    cgpa: "",
    backlogs: "0",
  });

  useEffect(() => {
    if (!id) return;
    institutionApi
      .student(id)
      .then((s) => {
        setStudent(s);
        setIdentityForm({
          firstName: s.first_name,
          middleName: s.middle_name ?? "",
          lastName: s.last_name ?? "",
          email: s.email ?? "",
          phone: s.phone ?? "",
        });
      })
      .catch((err) => setError(isApiError(err) ? err.message : "Couldn't load this student."));
    reloadAcademicRecord();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function reloadAcademicRecord() {
    if (!id) return;
    setAcademicRecordError(null);
    institutionApi
      .academicRecord(id)
      .then(({ record, semesters }) => {
        if (record) {
          setForm({
            qualificationId: record.qualification_id,
            courseId: record.course_id,
            specializationId: record.specialization_id ?? "",
            graduationYear: String(record.graduation_year),
            courseDurationYears: String(record.course_duration_years),
            currentSemester: record.current_semester != null ? String(record.current_semester) : "",
            cgpa: record.cgpa ?? "",
            backlogs: String(record.backlogs),
          });
        }
        setSemesters(semesters);
        resetFrom(semesters);
        setLoadedRecord(true);
      })
      .catch((err) => {
        // A missing record returns { record: null, semesters: [] } rather than throwing,
        // so reaching this catch means the request itself genuinely failed.
        setAcademicRecordError(isApiError(err) ? err.message : "Couldn't load this student's academic record.");
        setLoadedRecord(true);
      });
  }

  async function handleSaveIdentity() {
    setConfirmingIdentity(false);
    if (!id) return;
    setIdentityError(null);
    setIdentitySaving(true);
    try {
      const { student: updated } = await institutionApi.updateStudentName(id, {
        firstName: identityForm.firstName,
        middleName: identityForm.middleName || undefined,
        lastName: identityForm.lastName || undefined,
      });
      const withContact = await institutionApi.updateStudentContact(id, {
        email: identityForm.email || undefined,
        phone: identityForm.phone || undefined,
      });
      setStudent({ ...updated, ...withContact });
      setEditingIdentity(false);
    } catch (err) {
      setIdentityError(isApiError(err) ? err.message : "Couldn't save these changes.");
    } finally {
      setIdentitySaving(false);
    }
  }

  const totalSemesters = form.courseDurationYears ? Number(form.courseDurationYears) * 2 : 0;

  function openSaveConfirm(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaved(false);
    const validationError = validateSingleActive(totalSemesters);
    if (validationError) {
      setSaveError(validationError);
      return;
    }
    setConfirmingSave(true);
  }

  async function handleSave() {
    setConfirmingSave(false);
    if (!id) return;
    setSaving(true);
    try {
      await institutionApi.setAcademicRecord(id, {
        qualificationId: form.qualificationId,
        courseId: form.courseId,
        specializationId: form.specializationId || undefined,
        graduationYear: Number(form.graduationYear),
        courseDurationYears: Number(form.courseDurationYears),
        currentSemester: form.currentSemester ? Number(form.currentSemester) : undefined,
        cgpa: form.cgpa ? Number(form.cgpa) : undefined,
        backlogs: Number(form.backlogs || 0),
      });

      // Save every semester row that already exists or has a non-default value, so one
      // button updates the whole record at once.
      const byNumber = new Map(semesters.map((s) => [s.semester_number, s]));
      for (let num = 1; num <= totalSemesters; num++) {
        const existing = byNumber.get(num);
        const draft = draftFor(num);
        const isDefault = draft.cgpa === "" && draft.backlogs === "0" && draft.status === "INACTIVE";
        if (!existing && isDefault) continue;
        await institutionApi.setSemesterRecord(id, num, {
          cgpa: draft.cgpa ? Number(draft.cgpa) : undefined,
          backlogs: Number(draft.backlogs || 0),
          status: draft.status,
        });
      }

      setSaved(true);
      reloadAcademicRecord();
    } catch (err) {
      setSaveError(isApiError(err) ? err.message : "Couldn't save this record.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <PortalLayout
      roleLabel="Institution"
      displayName={user?.displayName ?? ""}
      navItems={getInstitutionNav(user?.role)}
      title={student ? [student.first_name, student.last_name].filter(Boolean).join(" ") : "Student"}
    >
      {error && (
        <div>
          <p className="text-sm" style={{ color: "var(--danger)" }}>{error}</p>
          <Link to="/institution/students" className="mt-2 inline-block text-xs text-accent hover:underline">
            ← Back to students
          </Link>
        </div>
      )}
      {student && (
        <>
          <div className="rounded-2xl border p-5" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
            <div className="flex items-center justify-between">
              <p className="font-display text-lg">Identity</p>
              {canEdit && !editingIdentity && (
                <button onClick={() => setEditingIdentity(true)} className="text-xs text-accent hover:underline">
                  Edit
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-ink-faint uppercase">Student ID</p>
            <p className="font-mono text-sm">{student.student_identifier}</p>

            {editingIdentity ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="First name" value={identityForm.firstName} onChange={(v) => setIdentityForm((f) => ({ ...f, firstName: v }))} required />
                <Field label="Last name" value={identityForm.lastName} onChange={(v) => setIdentityForm((f) => ({ ...f, lastName: v }))} />
                <Field label="Email" value={identityForm.email} onChange={(v) => setIdentityForm((f) => ({ ...f, email: v }))} type="email" />
                <Field label="Phone" value={identityForm.phone} onChange={(v) => setIdentityForm((f) => ({ ...f, phone: v }))} />
                {identityError && <p className="text-xs sm:col-span-2" style={{ color: "var(--danger)" }}>{identityError}</p>}
                <div className="flex gap-3 sm:col-span-2">
                  <Button size="sm" onClick={() => setConfirmingIdentity(true)} disabled={identitySaving || !identityForm.firstName.trim()}>
                    {identitySaving ? "Saving…" : "Save changes"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={identitySaving}
                    onClick={() => {
                      setEditingIdentity(false);
                      setIdentityError(null);
                      setIdentityForm({
                        firstName: student.first_name,
                        middleName: student.middle_name ?? "",
                        lastName: student.last_name ?? "",
                        email: student.email ?? "",
                        phone: student.phone ?? "",
                      });
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <p className="text-xs text-ink-faint uppercase">Name</p>
                  <p>{[student.first_name, student.last_name].filter(Boolean).join(" ")}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-faint uppercase">Status</p>
                  <p>{student.status}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-faint uppercase">Email</p>
                  <p>{student.email || "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-faint uppercase">Phone</p>
                  <p>{student.phone || "—"}</p>
                </div>
              </div>
            )}
          </div>

          {academicRecordError && (
            <div className="mt-4 rounded-2xl border p-4 text-sm" style={{ borderColor: "var(--danger)" }}>
              <p style={{ color: "var(--danger)" }}>{academicRecordError}</p>
              <button onClick={reloadAcademicRecord} className="mt-2 text-xs text-accent hover:underline">
                Retry
              </button>
            </div>
          )}

          <form onSubmit={openSaveConfirm}>
            <div
              className="mt-6 grid gap-4 rounded-2xl border p-6 sm:grid-cols-2"
              style={{ borderColor: "var(--border)", background: "var(--surface)" }}
            >
              <div className="flex items-center justify-between sm:col-span-2">
                <p className="font-display text-lg">Academic record</p>
                {!canEdit && <p className="text-xs text-ink-faint">Read-only — only an Academic Manager can edit this.</p>}
              </div>

              <AcademicCatalogFields
                value={form}
                onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
                canEdit={canEdit}
              />

              <NumField label="Graduation year" value={form.graduationYear} onChange={(v) => setForm({ ...form, graduationYear: v })} required disabled={!canEdit} />
              <NumField label="Course duration (years)" value={form.courseDurationYears} onChange={(v) => setForm({ ...form, courseDurationYears: v })} required min={1} max={5} disabled={!canEdit} />
              <NumField
                label="Current semester"
                value={form.currentSemester}
                onChange={(v) => setForm({ ...form, currentSemester: v })}
                min={1}
                max={totalSemesters || 10}
                disabled={!canEdit}
              />
              <NumField label="CGPA (overall)" value={form.cgpa} onChange={(v) => setForm({ ...form, cgpa: v })} step="0.1" min={1} max={10} disabled={!canEdit} />
              <NumField label="Backlogs (overall)" value={form.backlogs} onChange={(v) => setForm({ ...form, backlogs: v })} min={0} disabled={!canEdit} />
            </div>

            {totalSemesters > 0 && (
              <SemesterTable
                totalSemesters={totalSemesters}
                canEdit={canEdit}
                draftFor={draftFor}
                updateDraft={updateDraft}
              />
            )}

            {saveError && <p className="mt-4 text-xs" style={{ color: "var(--danger)" }}>{saveError}</p>}
            {saved && <p className="mt-4 text-xs" style={{ color: "var(--success)" }}>Saved.</p>}

            {canEdit && (
              <div className="mt-4">
                <Button type="submit" disabled={saving} size="sm">
                  {saving ? "Saving…" : loadedRecord && form.qualificationId ? "Update academic record" : "Save academic record"}
                </Button>
              </div>
            )}
          </form>
        </>
      )}

      <ConfirmDialog
        request={
          confirmingSave
            ? {
                title: "Update academic information?",
                message: "This information may be used when generating certificates and evaluating eligibility. It doesn't change any certificate already issued.",
                confirmLabel: "Save changes",
              }
            : null
        }
        busy={saving}
        onConfirm={handleSave}
        onCancel={() => setConfirmingSave(false)}
      />

      <ConfirmDialog
        request={
          confirmingIdentity
            ? {
                title: "Update this student's identity information?",
                message: "A name change may affect future certificates — existing issued certificates aren't rewritten; they'd need the usual revoke/reissue if a correction is required.",
                confirmLabel: "Save changes",
              }
            : null
        }
        busy={identitySaving}
        onConfirm={handleSaveIdentity}
        onCancel={() => setConfirmingIdentity(false)}
      />
    </PortalLayout>
  );
}

function Field({
  label,
  value,
  onChange,
  required,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  type?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
      {label}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none"
        style={{ borderColor: "var(--border-strong)" }}
      />
    </label>
  );
}
