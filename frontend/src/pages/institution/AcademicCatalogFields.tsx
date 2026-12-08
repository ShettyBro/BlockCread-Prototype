/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { Button } from "../../components/Button";
import { catalogApi, type CatalogItem } from "../../api/catalog";

const OTHER = "__OTHER__";

export type AcademicCatalogValue = {
  qualificationId: string;
  courseId: string;
  specializationId: string;
  courseDurationYears: string;
};

// Qualification/Course/Specialization pickers, each with a "type your own" option that
// creates a real catalog row on the fly, since qualificationId/courseId are NOT NULL
// foreign keys. Shared by the student-creation form and the student detail page's editor.
export function AcademicCatalogFields({
  value,
  onChange,
  canEdit,
}: {
  value: AcademicCatalogValue;
  onChange: (patch: Partial<AcademicCatalogValue>) => void;
  canEdit: boolean;
}) {
  const [qualifications, setQualifications] = useState<CatalogItem[]>([]);
  const [courses, setCourses] = useState<CatalogItem[]>([]);
  const [specializations, setSpecializations] = useState<CatalogItem[]>([]);

  const [addingQualification, setAddingQualification] = useState(false);
  const [newQualificationName, setNewQualificationName] = useState("");
  const [addingCourse, setAddingCourse] = useState(false);
  const [newCourseName, setNewCourseName] = useState("");
  const [newCourseYears, setNewCourseYears] = useState("");
  const [addingSpecialization, setAddingSpecialization] = useState(false);
  const [newSpecializationName, setNewSpecializationName] = useState("");
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogSaving, setCatalogSaving] = useState(false);

  useEffect(() => {
    catalogApi.qualifications().then(setQualifications).catch(() => {});
  }, []);

  useEffect(() => {
    if (value.qualificationId) catalogApi.courses(value.qualificationId).then(setCourses).catch(() => {});
    else setCourses([]);
  }, [value.qualificationId]);

  useEffect(() => {
    if (value.courseId) catalogApi.specializations(value.courseId).then(setSpecializations).catch(() => {});
    else setSpecializations([]);
  }, [value.courseId]);

  async function handleCreateQualification() {
    const name = newQualificationName.trim();
    if (!name) return;
    setCatalogError(null);
    setCatalogSaving(true);
    try {
      const created = await catalogApi.createQualification(name);
      setQualifications((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      onChange({ qualificationId: created.id, courseId: "", specializationId: "" });
      setNewQualificationName("");
      setAddingQualification(false);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : "Couldn't add this qualification.");
    } finally {
      setCatalogSaving(false);
    }
  }

  async function handleCreateCourse() {
    const name = newCourseName.trim();
    const years = Number(newCourseYears);
    if (!name || !value.qualificationId || !Number.isInteger(years) || years < 1 || years > 5) return;
    setCatalogError(null);
    setCatalogSaving(true);
    try {
      const created = await catalogApi.createCourse(value.qualificationId, name, years);
      setCourses((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      onChange({ courseId: created.id, specializationId: "", courseDurationYears: String(years) });
      setNewCourseName("");
      setNewCourseYears("");
      setAddingCourse(false);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : "Couldn't add this course.");
    } finally {
      setCatalogSaving(false);
    }
  }

  async function handleCreateSpecialization() {
    const name = newSpecializationName.trim();
    if (!name || !value.courseId) return;
    setCatalogError(null);
    setCatalogSaving(true);
    try {
      const created = await catalogApi.createSpecialization(value.courseId, name);
      setSpecializations((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      onChange({ specializationId: created.id });
      setNewSpecializationName("");
      setAddingSpecialization(false);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : "Couldn't add this specialization.");
    } finally {
      setCatalogSaving(false);
    }
  }

  return (
    <>
      <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
        Domain
        <select
          required={!addingQualification}
          disabled={!canEdit}
          value={addingQualification ? OTHER : value.qualificationId}
          onChange={(e) => {
            if (e.target.value === OTHER) {
              setAddingQualification(true);
            } else {
              setAddingQualification(false);
              onChange({ qualificationId: e.target.value, courseId: "", specializationId: "" });
            }
          }}
          className="rounded-lg border bg-surface-raised px-3 py-2 text-sm disabled:opacity-60"
          style={{ borderColor: "var(--border-strong)" }}
        >
          <option value="">Select…</option>
          {qualifications.map((q) => (
            <option key={q.id} value={q.id}>{q.name}</option>
          ))}
          <option value={OTHER}>Other (type your own)…</option>
        </select>
        {addingQualification && canEdit && (
          <div className="mt-1 flex gap-2">
            <input
              type="text"
              placeholder="e.g. Design"
              value={newQualificationName}
              onChange={(e) => setNewQualificationName(e.target.value)}
              className="flex-1 rounded-lg border bg-surface-raised px-3 py-2 text-sm"
              style={{ borderColor: "var(--border-strong)" }}
            />
            <Button type="button" size="sm" disabled={catalogSaving || !newQualificationName.trim()} onClick={handleCreateQualification}>
              {catalogSaving ? "Adding…" : "Add"}
            </Button>
          </div>
        )}
      </label>

      <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
        Course
        <select
          required={!addingCourse}
          disabled={!canEdit || !value.qualificationId}
          value={addingCourse ? OTHER : value.courseId}
          onChange={(e) => {
            if (e.target.value === OTHER) {
              setAddingCourse(true);
            } else {
              setAddingCourse(false);
              onChange({ courseId: e.target.value, specializationId: "" });
            }
          }}
          className="rounded-lg border bg-surface-raised px-3 py-2 text-sm disabled:opacity-60"
          style={{ borderColor: "var(--border-strong)" }}
        >
          <option value="">Select…</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
          {value.qualificationId && <option value={OTHER}>Other (type your own)…</option>}
        </select>
        {addingCourse && canEdit && (
          <div className="mt-1 flex gap-2">
            <input
              type="text"
              placeholder="Course name"
              value={newCourseName}
              onChange={(e) => setNewCourseName(e.target.value)}
              className="flex-1 rounded-lg border bg-surface-raised px-3 py-2 text-sm"
              style={{ borderColor: "var(--border-strong)" }}
            />
            <input
              type="number"
              min={1}
              max={5}
              placeholder="Years"
              value={newCourseYears}
              onChange={(e) => setNewCourseYears(e.target.value)}
              className="w-20 rounded-lg border bg-surface-raised px-3 py-2 text-sm"
              style={{ borderColor: "var(--border-strong)" }}
            />
            <Button
              type="button"
              size="sm"
              disabled={catalogSaving || !newCourseName.trim() || !newCourseYears}
              onClick={handleCreateCourse}
            >
              {catalogSaving ? "Adding…" : "Add"}
            </Button>
          </div>
        )}
      </label>

      <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
        Specialization (optional)
        <select
          disabled={!canEdit || !value.courseId}
          value={addingSpecialization ? OTHER : value.specializationId}
          onChange={(e) => {
            if (e.target.value === OTHER) {
              setAddingSpecialization(true);
            } else {
              setAddingSpecialization(false);
              onChange({ specializationId: e.target.value });
            }
          }}
          className="rounded-lg border bg-surface-raised px-3 py-2 text-sm disabled:opacity-60"
          style={{ borderColor: "var(--border-strong)" }}
        >
          <option value="">None</option>
          {specializations.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
          {value.courseId && <option value={OTHER}>Other (type your own)…</option>}
        </select>
        {addingSpecialization && canEdit && (
          <div className="mt-1 flex gap-2">
            <input
              type="text"
              placeholder="e.g. Artificial Intelligence & Machine Learning"
              value={newSpecializationName}
              onChange={(e) => setNewSpecializationName(e.target.value)}
              className="flex-1 rounded-lg border bg-surface-raised px-3 py-2 text-sm"
              style={{ borderColor: "var(--border-strong)" }}
            />
            <Button
              type="button"
              size="sm"
              disabled={catalogSaving || !newSpecializationName.trim()}
              onClick={handleCreateSpecialization}
            >
              {catalogSaving ? "Adding…" : "Add"}
            </Button>
          </div>
        )}
      </label>

      {catalogError && <p className="sm:col-span-2 text-xs" style={{ color: "var(--danger)" }}>{catalogError}</p>}
    </>
  );
}
