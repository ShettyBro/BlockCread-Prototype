import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PortalLayout } from "../../layouts/PortalLayout";
import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { CopyableValue } from "../../components/CopyableValue";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { institutionApi, type StudentRow } from "../../api/institution";
import { getInstitutionNav } from "./nav";
import { AcademicCatalogFields } from "./AcademicCatalogFields";
import { NumField } from "./NumField";
import { SemesterTable, useSemesterDrafts } from "./SemesterFields";

export default function StudentsPage() {
  const { user } = useAuth();
  // POST /institution/students is ACADEMIC_MANAGER-only on the backend — hiding the
  // button for other roles avoids a dead-end "Add student" that would just 403.
  const canCreateStudents = user?.role === "ACADEMIC_MANAGER";
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [createdCreds, setCreatedCreds] = useState<{ loginId: string; tempPassword: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<{ id: string; loginId: string; tempPassword: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [confirmingCreate, setConfirmingCreate] = useState(false);

  const [form, setForm] = useState({
    studentIdentifier: "",
    firstName: "",
    lastName: "",
    email: "",
    qualificationId: "",
    courseId: "",
    specializationId: "",
    graduationYear: "",
    courseDurationYears: "",
    currentSemester: "",
    cgpa: "",
    backlogs: "0",
  });
  const { draftFor, updateDraft, validateSingleActive } = useSemesterDrafts([]);
  const totalSemesters = form.courseDurationYears ? Number(form.courseDurationYears) * 2 : 0;
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function reload() {
    setLoading(true);
    institutionApi
      .students()
      .then(setStudents)
      .catch((err) => setError(isApiError(err) ? err.message : "Couldn't load students."))
      .finally(() => setLoading(false));
  }

  useEffect(reload, []);

  // One form, one save: creates the student, their academic record, and their
  // semester-wise record together in a single submit — no second trip to the student
  // detail page afterward just to fill in what course/semester they're on.
  function openCreateConfirm(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const validationError = validateSingleActive(totalSemesters);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setConfirmingCreate(true);
  }

  async function handleCreate() {
    setConfirmingCreate(false);
    setSubmitting(true);
    try {
      const result = await institutionApi.createStudent({
        studentIdentifier: form.studentIdentifier,
        firstName: form.firstName,
        lastName: form.lastName || undefined,
        email: form.email,
      });
      await institutionApi.setAcademicRecord(result.id, {
        qualificationId: form.qualificationId,
        courseId: form.courseId,
        specializationId: form.specializationId || undefined,
        graduationYear: Number(form.graduationYear),
        courseDurationYears: Number(form.courseDurationYears),
        currentSemester: form.currentSemester ? Number(form.currentSemester) : undefined,
        cgpa: form.cgpa ? Number(form.cgpa) : undefined,
        backlogs: Number(form.backlogs || 0),
      });
      for (let num = 1; num <= totalSemesters; num++) {
        const draft = draftFor(num);
        if (draft.cgpa === "" && draft.backlogs === "0" && draft.status === "INACTIVE") continue;
        await institutionApi.setSemesterRecord(result.id, num, {
          cgpa: draft.cgpa ? Number(draft.cgpa) : undefined,
          backlogs: Number(draft.backlogs || 0),
          status: draft.status,
        });
      }
      setCreatedCreds({ loginId: result.loginId, tempPassword: result.tempPassword });
      setForm({
        studentIdentifier: "",
        firstName: "",
        lastName: "",
        email: "",
        qualificationId: "",
        courseId: "",
        specializationId: "",
        graduationYear: "",
        courseDurationYears: "",
        currentSemester: "",
        cgpa: "",
        backlogs: "0",
      });
      reload();
    } catch (err) {
      setFormError(isApiError(err) ? err.message : "Couldn't add this student.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetPassword(student: StudentRow) {
    setActionError(null);
    setBusyId(student.id);
    try {
      const result = await institutionApi.resetStudentPassword(student.id);
      setResetResult({ id: student.id, ...result });
    } catch (err) {
      setActionError(isApiError(err) ? err.message : "Couldn't reset this student's password.");
    } finally {
      setBusyId(null);
    }
  }

  // Suspend is reversible (ACTIVE <-> SUSPENDED) — a temporary hold, e.g. a fee dispute
  // or a records check, with no certificate impact.
  async function handleToggleSuspend(student: StudentRow) {
    setActionError(null);
    setBusyId(student.id);
    try {
      await institutionApi.setStudentStatus(student.id, student.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED");
      reload();
    } catch (err) {
      setActionError(isApiError(err) ? err.message : "Couldn't update this student's status.");
    } finally {
      setBusyId(null);
    }
  }

  // Remove is permanent and one-directional, unlike Suspend — the student's row itself
  // can't be hard-deleted once they have an academic record or any certificate (both
  // reference students.id with ON DELETE RESTRICT, and certificates/their blockchain
  // anchors must never become deletable), so "remove" here means: revoke every
  // certificate this student holds (permanent, same as the existing revoke flow) and
  // disable their login for good. There is deliberately no "re-enable" for this action.
  async function handleRemove(student: StudentRow) {
    setActionError(null);
    setBusyId(student.id);
    try {
      await institutionApi.removeStudent(student.id);
      setConfirmRemoveId(null);
      reload();
    } catch (err) {
      setActionError(isApiError(err) ? err.message : "Couldn't remove this student.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PortalLayout roleLabel="Institution" displayName={user?.displayName ?? ""} navItems={getInstitutionNav(user?.role)} title="Students">
      <div className="mb-5 flex items-center justify-between">
        <p className="text-sm text-ink-muted">{students.length} student{students.length === 1 ? "" : "s"}</p>
        {canCreateStudents && (
          <Button size="sm" onClick={() => setShowForm((v) => !v)}>
            {showForm ? "Close" : "Add a student"}
          </Button>
        )}
      </div>

      {showForm && canCreateStudents && (
        <form
          onSubmit={openCreateConfirm}
          className="mb-6 grid gap-3 rounded-2xl border p-5 sm:grid-cols-2"
          style={{ borderColor: "var(--border)", background: "var(--surface)" }}
        >
          <p className="sm:col-span-2 font-display text-lg">Student details</p>
          <Field label="Student ID (roll number)" value={form.studentIdentifier} onChange={(v) => setForm({ ...form, studentIdentifier: v })} required />
          <Field label="First name" value={form.firstName} onChange={(v) => setForm({ ...form, firstName: v })} required />
          <Field label="Last name" value={form.lastName} onChange={(v) => setForm({ ...form, lastName: v })} />
          <Field label="Email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} type="email" required />

          <p className="sm:col-span-2 mt-2 font-display text-lg">Academic record</p>
          <AcademicCatalogFields
            value={form}
            onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
            canEdit
          />
          <NumField label="Graduation year" value={form.graduationYear} onChange={(v) => setForm({ ...form, graduationYear: v })} required />
          <NumField label="Course duration (years)" value={form.courseDurationYears} onChange={(v) => setForm({ ...form, courseDurationYears: v })} required min={1} max={5} />
          <NumField
            label="Current semester"
            value={form.currentSemester}
            onChange={(v) => setForm({ ...form, currentSemester: v })}
            min={1}
            max={totalSemesters || 10}
          />
          <NumField label="CGPA (overall)" value={form.cgpa} onChange={(v) => setForm({ ...form, cgpa: v })} step="0.1" min={1} max={10} />
          <NumField label="Backlogs (overall)" value={form.backlogs} onChange={(v) => setForm({ ...form, backlogs: v })} min={0} />

          {totalSemesters > 0 && (
            <div className="sm:col-span-2">
              <SemesterTable totalSemesters={totalSemesters} canEdit draftFor={draftFor} updateDraft={updateDraft} />
            </div>
          )}

          {formError && <p className="sm:col-span-2 text-xs" style={{ color: "var(--danger)" }}>{formError}</p>}
          <div className="sm:col-span-2">
            <Button type="submit" disabled={submitting} size="sm">
              {submitting ? "Adding…" : "Add student"}
            </Button>
          </div>
        </form>
      )}

      {createdCreds && (
        <div
          className="mb-6 rounded-2xl border p-5 text-sm"
          style={{ borderColor: "var(--gold)", background: "color-mix(in srgb, var(--gold) 8%, transparent)" }}
        >
          <p className="font-semibold" style={{ color: "var(--gold)" }}>Student added — save these credentials now</p>
          <p className="mt-2 text-ink-muted">This is the only time the temporary password is shown.</p>
          <div className="mt-2 flex flex-col gap-1.5">
            <CopyableValue label="Login ID" value={createdCreds.loginId} />
            <CopyableValue label="Temporary password" value={createdCreds.tempPassword} />
          </div>
          <button onClick={() => setCreatedCreds(null)} className="mt-3 text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {error && <p className="text-sm" style={{ color: "var(--danger)" }}>{error}</p>}
      {actionError && <p className="mb-3 text-sm" style={{ color: "var(--danger)" }}>{actionError}</p>}
      {loading ? (
        <p className="text-sm text-ink-faint">Loading…</p>
      ) : students.length === 0 ? (
        <p className="text-sm text-ink-faint">No students yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border" style={{ borderColor: "var(--border)" }}>
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead>
              <tr className="border-b text-xs text-ink-faint uppercase" style={{ borderColor: "var(--border)" }}>
                <th className="px-4 py-3 font-medium">Student ID</th>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Status</th>
                {canCreateStudents && <th className="px-4 py-3 font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <>
                  <tr key={s.id} className="border-b last:border-0" style={{ borderColor: "var(--border)" }}>
                    <td className="px-4 py-3 font-mono text-xs">{s.student_identifier}</td>
                    <td className="px-4 py-3">
                      <Link to={`/institution/students/${s.id}`} className="text-accent hover:underline">
                        {[s.first_name, s.last_name].filter(Boolean).join(" ")}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{s.status}</td>
                    {canCreateStudents && (
                      <td className="px-4 py-3">
                        {s.status === "DISABLED" ? (
                          <span className="text-xs text-ink-faint">Removed</span>
                        ) : (
                          <div className="flex gap-3 text-xs">
                            <button
                              onClick={() => handleResetPassword(s)}
                              disabled={busyId === s.id}
                              className="text-accent hover:underline disabled:opacity-50"
                            >
                              Reset password
                            </button>
                            <button
                              onClick={() => handleToggleSuspend(s)}
                              disabled={busyId === s.id}
                              style={{ color: s.status === "SUSPENDED" ? "var(--success)" : "var(--warning)" }}
                              className="hover:underline disabled:opacity-50"
                            >
                              {s.status === "SUSPENDED" ? "Unsuspend" : "Suspend"}
                            </button>
                            <button
                              onClick={() => setConfirmRemoveId(s.id)}
                              disabled={busyId === s.id}
                              style={{ color: "var(--danger)" }}
                              className="hover:underline disabled:opacity-50"
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                  {resetResult?.id === s.id && (
                    <tr style={{ borderColor: "var(--border)" }}>
                      <td colSpan={4} className="px-4 pb-3">
                        <div
                          className="rounded-lg border p-3 text-xs"
                          style={{ borderColor: "var(--gold)", background: "color-mix(in srgb, var(--gold) 8%, transparent)" }}
                        >
                          <p className="font-semibold" style={{ color: "var(--gold)" }}>Password reset — save this now, it won't be shown again</p>
                          <div className="mt-2 flex flex-col gap-1.5">
                            <CopyableValue label="Login ID" value={resetResult.loginId} />
                            <CopyableValue label="Temporary password" value={resetResult.tempPassword} />
                          </div>
                          <button onClick={() => setResetResult(null)} className="mt-2 underline">Dismiss</button>
                        </div>
                      </td>
                    </tr>
                  )}
                  {confirmRemoveId === s.id && (
                    <tr style={{ borderColor: "var(--border)" }}>
                      <td colSpan={4} className="px-4 pb-3">
                        <div className="rounded-lg border p-3 text-xs" style={{ borderColor: "var(--danger)" }}>
                          <p style={{ color: "var(--danger)" }}>
                            This permanently revokes every certificate {[s.first_name, s.last_name].filter(Boolean).join(" ")} holds and
                            disables their login. This can't be undone. Are you sure?
                          </p>
                          <div className="mt-2 flex gap-3">
                            <button onClick={() => handleRemove(s)} disabled={busyId === s.id} style={{ color: "var(--danger)" }} className="underline">
                              {busyId === s.id ? "Removing…" : "Yes, remove permanently"}
                            </button>
                            <button onClick={() => setConfirmRemoveId(null)} className="underline text-ink-faint">Cancel</button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        request={
          confirmingCreate
            ? {
                title: "Add this student?",
                message: "This creates a student account and academic record. This information may be used for future certificate issuance and eligibility.",
                confirmLabel: "Add student",
              }
            : null
        }
        busy={submitting}
        onConfirm={handleCreate}
        onCancel={() => setConfirmingCreate(false)}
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
