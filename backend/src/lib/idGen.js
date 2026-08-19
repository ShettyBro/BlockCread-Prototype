const crypto = require('crypto');

function slugify(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// SRS §77.4 shows the convention `ac.<slug>@blockcred.in` / `po.<slug>@blockcred.in` for
// Academic Manager / Placement Officer. No explicit example is given for Institution Admin;
// treating Admin as the institution's primary/default identity (no role prefix) is the
// minimum reasonable extension of the same convention.
const LOGIN_ID_PREFIX = {
  INSTITUTION_ADMIN: '',
  ACADEMIC_MANAGER: 'ac.',
  PLACEMENT_OFFICER: 'po.',
};

// `disambiguator` is appended before the @domain when the base form (no suffix) is
// already taken by an earlier same-role user at the same institution — an institution's
// *first* Academic Manager/Placement Officer still gets the clean SRS §77.4 form
// (`ac.<slug>@blockcred.in`), and only the second one onward gets `ac.<slug>2@blockcred.in`,
// etc. Without this, the login ID was fully deterministic and a second same-role hire at
// the same institution could never be created at all (unique constraint collision).
function buildLoginId(role, institutionSlug, disambiguator) {
  return `${LOGIN_ID_PREFIX[role]}${institutionSlug}${disambiguator || ''}@blockcred.in`;
}

// Readable, high-entropy temporary password: e.g. "Bc-4f7q-Km2x-9pRt".
function generateTempPassword() {
  const part = () => crypto.randomBytes(3).toString('base64url').slice(0, 4);
  return `Bc-${part()}-${part()}-${part()}`;
}

// Short and memorable by design (first 3 letters of a slugified name + a random,
// non-sequential number) — used to build login IDs (institution staff, recruiters) that
// are actually rememberable, instead of the full slug (e.g.
// "acharya-institute-of-technology@blockcred.in").
function generateShortCode(slug) {
  const prefix = slug.replace(/-/g, '').slice(0, 3) || 'org';
  const suffix = crypto.randomInt(1000, 10000);
  return `${prefix}${suffix}`;
}

// Kept as its own name since institutions.institution_code is also embedded as the
// credential issuer identifier (ArtifactService/VerificationService) — a distinct purpose
// from just building a login ID, even though the generation logic is identical.
function generateInstitutionCode(slug) {
  return generateShortCode(slug);
}

module.exports = { slugify, buildLoginId, generateTempPassword, generateInstitutionCode, generateShortCode };
