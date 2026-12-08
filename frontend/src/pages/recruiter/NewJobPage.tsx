/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PortalLayout } from "../../layouts/PortalLayout";
import { Button } from "../../components/Button";
import { useAuth } from "../../contexts/AuthContext";
import { isApiError } from "../../contexts/AuthContext";
import { recruiterApi, type Requirement, type RequirementGroup, type RequirementType, type NumericOperator } from "../../api/recruiter";
import { catalogApi, type CatalogItem } from "../../api/catalog";

const NAV = [{ label: "Job postings", to: "/recruiter" }];

const CATALOG_TYPES: RequirementType[] = ["QUALIFICATION", "COURSE", "SPECIALIZATION"];
const NUMERIC_TYPES: RequirementType[] = ["MIN_CGPA", "MAX_BACKLOGS", "GRADUATION_YEAR", "SEMESTER"];
const OPERATORS: NumericOperator[] = ["EQ", "NEQ", "GT", "GTE", "LT", "LTE"];

// Display-only relabel: the wire value stays QUALIFICATION (backend contract), but the
// catalog it now points to represents a broad domain (e.g. "Engineering") rather than a
// specific degree, so the recruiter-facing label says "domain" to match.
function requirementTypeLabel(t: RequirementType) {
  if (t === "QUALIFICATION") return "domain";
  return t.replace("_", " ").toLowerCase();
}

type DraftGroup = { name: string; logic: "ALL" | "ANY"; requirements: Requirement[] };

export default function NewJobPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [applicationUrl, setApplicationUrl] = useState("");
  const [groups, setGroups] = useState<DraftGroup[]>([{ name: "Eligibility", logic: "ALL", requirements: [] }]);
  const [qualifications, setQualifications] = useState<CatalogItem[]>([]);
  const [courses, setCourses] = useState<CatalogItem[]>([]);
  const [specializations, setSpecializations] = useState<CatalogItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    catalogApi.qualifications().then(setQualifications).catch(() => {});
    catalogApi.courses().then(setCourses).catch(() => {});
    catalogApi.specializations().then(setSpecializations).catch(() => {});
  }, []);

  function catalogOptions(type: RequirementType): CatalogItem[] {
    if (type === "QUALIFICATION") return qualifications;
    if (type === "COURSE") return courses;
    if (type === "SPECIALIZATION") return specializations;
    return [];
  }

  function addGroup() {
    setGroups((g) => [...g, { name: `Group ${g.length + 1}`, logic: "ALL", requirements: [] }]);
  }

  function updateGroup(gi: number, patch: Partial<DraftGroup>) {
    setGroups((g) => g.map((grp, i) => (i === gi ? { ...grp, ...patch } : grp)));
  }

  function addRequirement(gi: number, type: RequirementType) {
    const req: Requirement = CATALOG_TYPES.includes(type)
      ? { type: type as "QUALIFICATION" | "COURSE" | "SPECIALIZATION", operator: "IN", catalogIds: [] }
      : { type: type as "MIN_CGPA" | "MAX_BACKLOGS" | "GRADUATION_YEAR" | "SEMESTER", operator: "GTE", value: { value: 0 } };
    setGroups((g) => g.map((grp, i) => (i === gi ? { ...grp, requirements: [...grp.requirements, req] } : grp)));
  }

  function updateRequirement(gi: number, ri: number, req: Requirement) {
    setGroups((g) =>
      g.map((grp, i) => (i === gi ? { ...grp, requirements: grp.requirements.map((r, j) => (j === ri ? req : r)) } : grp)),
    );
  }

  function removeRequirement(gi: number, ri: number) {
    setGroups((g) => g.map((grp, i) => (i === gi ? { ...grp, requirements: grp.requirements.filter((_, j) => j !== ri) } : grp)));
  }

  async function handleSubmit() {
    setError(null);
    if (!title.trim() || !applicationUrl.trim()) {
      setError("Title and application link are required.");
      return;
    }
    setSubmitting(true);
    try {
      const job = await recruiterApi.createJob(title, description, applicationUrl, groups as RequirementGroup[]);
      navigate(`/recruiter/jobs/${job.id}`);
    } catch (err) {
      setError(isApiError(err) ? err.message : "Couldn't create this job posting.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PortalLayout roleLabel="Recruiter" displayName={user?.displayName ?? ""} navItems={NAV} title="New job posting">
      <div className="max-w-2xl">
        <div className="rounded-2xl border p-6" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
          <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
            Job title
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none" style={{ borderColor: "var(--border-strong)" }} />
          </label>
          <label className="mt-4 flex flex-col gap-1.5 text-xs text-ink-muted">
            Description
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none" style={{ borderColor: "var(--border-strong)" }} />
          </label>
          <label className="mt-4 flex flex-col gap-1.5 text-xs text-ink-muted">
            Where should candidates apply?
            <input value={applicationUrl} onChange={(e) => setApplicationUrl(e.target.value)} placeholder="https://…" className="rounded-lg border bg-surface-raised px-3 py-2 text-sm outline-none" style={{ borderColor: "var(--border-strong)" }} />
          </label>
        </div>

        <p className="mt-6 text-xs text-ink-faint">
          Set who's eligible. Every group below must be satisfied; within a group, choose
          whether all its conditions must match or just one.
        </p>

        {groups.map((group, gi) => (
          <div key={gi} className="mt-4 rounded-2xl border p-5" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
            <div className="flex items-center gap-3">
              <input
                value={group.name}
                onChange={(e) => updateGroup(gi, { name: e.target.value })}
                className="rounded-lg border bg-surface-raised px-3 py-1.5 text-sm font-medium outline-none"
                style={{ borderColor: "var(--border-strong)" }}
              />
              <select
                value={group.logic}
                onChange={(e) => updateGroup(gi, { logic: e.target.value as "ALL" | "ANY" })}
                className="rounded-lg border bg-surface-raised px-2 py-1.5 text-xs"
                style={{ borderColor: "var(--border-strong)" }}
              >
                <option value="ALL">Must match ALL conditions</option>
                <option value="ANY">Must match ANY condition</option>
              </select>
            </div>

            <div className="mt-4 flex flex-col gap-3">
              {group.requirements.map((req, ri) => (
                <RequirementRow
                  key={ri}
                  req={req}
                  catalogOptions={catalogOptions(req.type)}
                  onChange={(next) => updateRequirement(gi, ri, next)}
                  onRemove={() => removeRequirement(gi, ri)}
                />
              ))}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {[...CATALOG_TYPES, ...NUMERIC_TYPES].map((t) => (
                <button
                  key={t}
                  onClick={() => addRequirement(gi, t)}
                  className="rounded-full border px-3 py-1 text-[11px]"
                  style={{ borderColor: "var(--border-strong)", color: "var(--ink-muted)" }}
                >
                  + {requirementTypeLabel(t)}
                </button>
              ))}
            </div>
          </div>
        ))}

        <button onClick={addGroup} className="mt-4 text-xs" style={{ color: "var(--accent)" }}>
          + Add another group
        </button>

        {error && <p className="mt-4 text-xs" style={{ color: "var(--danger)" }}>{error}</p>}

        <Button className="mt-6" onClick={handleSubmit} disabled={submitting}>
          {submitting ? "Creating…" : "Save as draft"}
        </Button>
      </div>
    </PortalLayout>
  );
}

function RequirementRow({
  req,
  catalogOptions,
  onChange,
  onRemove,
}: {
  req: Requirement;
  catalogOptions: CatalogItem[];
  onChange: (req: Requirement) => void;
  onRemove: () => void;
}) {
  const isCatalog = req.type === "QUALIFICATION" || req.type === "COURSE" || req.type === "SPECIALIZATION";

  return (
    <div className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium capitalize">{requirementTypeLabel(req.type)}</span>
        <button onClick={onRemove} className="text-ink-faint">✕</button>
      </div>

      {isCatalog && "catalogIds" in req ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {catalogOptions.map((opt) => {
            const checked = req.catalogIds.includes(opt.id);
            return (
              <label key={opt.id} className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px]" style={{ borderColor: "var(--border-strong)" }}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    onChange({
                      ...req,
                      catalogIds: checked ? req.catalogIds.filter((id) => id !== opt.id) : [...req.catalogIds, opt.id],
                    })
                  }
                />
                {opt.name}
              </label>
            );
          })}
          {catalogOptions.length === 0 && <span className="text-[11px] text-ink-faint">No options loaded.</span>}
        </div>
      ) : "value" in req ? (
        <div className="mt-2 flex items-center gap-2">
          <select
            value={req.operator}
            onChange={(e) => onChange({ ...req, operator: e.target.value as NumericOperator })}
            className="rounded border bg-surface-raised px-2 py-1 text-xs"
            style={{ borderColor: "var(--border-strong)" }}
          >
            {OPERATORS.map((op) => <option key={op} value={op}>{op}</option>)}
          </select>
          <input
            type="number"
            value={req.value.value}
            onChange={(e) => onChange({ ...req, value: { value: Number(e.target.value) } })}
            className="w-24 rounded border bg-surface-raised px-2 py-1 text-xs outline-none"
            style={{ borderColor: "var(--border-strong)" }}
          />
        </div>
      ) : null}
    </div>
  );
}
