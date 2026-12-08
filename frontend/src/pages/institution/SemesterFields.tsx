/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useState } from "react";
import type { SemesterRecord } from "../../api/institution";

export type SemesterStatus = "ACTIVE" | "INACTIVE" | "COMPLETED";
export type SemesterDraft = { cgpa: string; backlogs: string; status: SemesterStatus };

// Defaults to INACTIVE, never ACTIVE, so an unset semester never silently reads as the
// student's current one; multiple semesters defaulting to ACTIVE would all show as
// "Currently in" at once, which can't be true since a student is in at most one at a time.
export function defaultSemesterDraft(existing?: SemesterRecord): SemesterDraft {
  return { cgpa: existing?.cgpa ?? "", backlogs: String(existing?.backlogs ?? 0), status: existing?.status ?? "INACTIVE" };
}

export function useSemesterDrafts(semesters: SemesterRecord[]) {
  const [semesterDrafts, setSemesterDrafts] = useState<Record<number, SemesterDraft>>({});

  function draftFor(num: number): SemesterDraft {
    return semesterDrafts[num] ?? defaultSemesterDraft(semesters.find((s) => s.semester_number === num));
  }

  function updateDraft(num: number, patch: Partial<SemesterDraft>) {
    setSemesterDrafts((prev) => ({ ...prev, [num]: { ...draftFor(num), ...patch } }));
  }

  function resetFrom(nextSemesters: SemesterRecord[]) {
    setSemesterDrafts(Object.fromEntries(nextSemesters.map((s) => [s.semester_number, defaultSemesterDraft(s)])));
  }

  // Checked at save time, not blocked live in the UI, since filling the table top-to-bottom
  // passes through invalid intermediate states (more than one ACTIVE) on the way to a valid one.
  function validateSingleActive(totalSemesters: number): string | null {
    const activeCount = Array.from({ length: totalSemesters }, (_, i) => i + 1).filter(
      (num) => draftFor(num).status === "ACTIVE",
    ).length;
    if (activeCount > 1) {
      return "Only one semester can be marked \"Currently in\" at a time — a student can be Passed in earlier semesters, currently in exactly one, and Not yet in the rest.";
    }
    return null;
  }

  return { semesterDrafts, draftFor, updateDraft, resetFrom, validateSingleActive };
}

export function SemesterTable({
  totalSemesters,
  canEdit,
  draftFor,
  updateDraft,
  title = "Semester-wise record",
  hint = 'Fill in whichever semesters apply, then use the single "Update academic record" button below to save everything at once.',
}: {
  totalSemesters: number;
  canEdit: boolean;
  draftFor: (num: number) => SemesterDraft;
  updateDraft: (num: number, patch: Partial<SemesterDraft>) => void;
  title?: string;
  hint?: string;
}) {
  return (
    <div className="mt-6 rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
      <p className="font-display text-lg">{title}</p>
      <p className="mt-1 text-xs text-ink-faint">{hint}</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-xs">
          <thead>
            <tr className="border-b text-ink-faint" style={{ borderColor: "var(--border)" }}>
              <th className="py-2 pr-3 font-medium">Semester</th>
              <th className="py-2 pr-3 font-medium">Status</th>
              <th className="py-2 pr-3 font-medium">CGPA</th>
              <th className="py-2 pr-3 font-medium">Backlogs</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: totalSemesters }, (_, i) => i + 1).map((num) => {
              const draft = draftFor(num);
              return (
                <tr key={num} className="border-b last:border-0" style={{ borderColor: "var(--border)" }}>
                  <td className="py-2 pr-3">Semester {num}</td>
                  <td className="py-2 pr-3">
                    <select
                      disabled={!canEdit}
                      value={draft.status}
                      onChange={(e) => updateDraft(num, { status: e.target.value as SemesterStatus })}
                      className="rounded border bg-surface-raised px-2 py-1 disabled:opacity-60"
                      style={{ borderColor: "var(--border-strong)" }}
                    >
                      <option value="INACTIVE">Not yet</option>
                      <option value="ACTIVE">Currently in</option>
                      <option value="COMPLETED">Passed</option>
                    </select>
                  </td>
                  <td className="py-2 pr-3">
                    <input
                      type="number"
                      step="0.1"
                      min={1}
                      max={10}
                      disabled={!canEdit}
                      value={draft.cgpa}
                      onChange={(e) => updateDraft(num, { cgpa: e.target.value })}
                      className="w-20 rounded border bg-surface-raised px-2 py-1 disabled:opacity-60"
                      style={{ borderColor: "var(--border-strong)" }}
                    />
                  </td>
                  <td className="py-2 pr-3">
                    <input
                      type="number"
                      min={0}
                      disabled={!canEdit}
                      value={draft.backlogs}
                      onChange={(e) => updateDraft(num, { backlogs: e.target.value })}
                      className="w-16 rounded border bg-surface-raised px-2 py-1 disabled:opacity-60"
                      style={{ borderColor: "var(--border-strong)" }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
