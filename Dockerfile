FROM node:24.18.0-bookworm-slim

# Prisma's query engine needs libssl at runtime to talk to PostgreSQL; the bookworm-slim
# base image doesn't include it, which otherwise produces "Prisma failed to detect the
# libssl/openssl version to use... Defaulting to openssl-1.1.x" and unreliable behavior
# (Prisma's own suggested fix). fontconfig + fonts-liberation are for WebPService.js's
# SVG-based certificate-preview text rendering (sharp/libvips shells out to librsvg,
# which needs a real installed font to rasterize <text> at all) — the bookworm-slim base
# has zero fonts installed, so every dynamic text field silently rendered as empty
# "tofu" glyph boxes at a fixed fallback size (font-size was effectively ignored too,
# since there was no real font to size against). Liberation Sans/Serif are
# metric-compatible with Arial/Helvetica and Times New Roman/Georgia respectively — the
# exact families this project's template editor already offers. PDFService.js's PDF
# output is unaffected by any of this: PDFKit embeds its own standard-14 font outlines
# and never depends on system-installed fonts.
RUN apt-get update && apt-get install -y --no-install-recommends openssl fontconfig fonts-liberation \
    && fc-cache -f \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY backend/package.json backend/package-lock.json ./
RUN npm ci

COPY backend/prisma ./prisma
COPY backend/src ./src

# prisma generate parses the datasource block's env("DATABASE_URL") reference
# at schema-parse time even though generation itself makes no live DB
# connection. This placeholder is not a real secret and is never used to
# connect to a database.
RUN DATABASE_URL="postgresql://placeholder:placeholder@localhost:5432/placeholder" npx prisma generate

# backend/src/lib/zkp/prover.js locates circuit artifacts by walking 4 directories up
# from its own location, matching this
# repo's local layout where circuits/ is a sibling of backend/. Since only backend/src is
# copied into this image (not the whole repo tree), that same walk from
# /app/src/lib/zkp lands at the filesystem root, not /app -- so the artifacts must be
# copied to /circuits/build here, not /app/circuits/build, or proof generation would
# still fail with ZKP_UNAVAILABLE despite the files being present in the image somewhere.
# Only the exact 3 files per circuit prover.js/verifier.js read at runtime are tracked in
# git (see .gitignore) and therefore present in this build context.
COPY circuits/build /circuits/build

# Build-time integrity gate: fails the build (not just at runtime) if any ZKP artifact is
# missing, empty, or doesn't match its recorded SHA-256 —
# catching a bad artifact/build-context problem here instead of silently shipping a
# broken image that only fails once someone actually requests a proof.
RUN set -e; \
    for pair in \
      "cgpa_at_least/circuit.wasm:8a920c073a8564f56cf8bff7370ff950775e348cb2bd7e6bd54a2adff6eb9683" \
      "cgpa_at_least/circuit_final.zkey:b07c3194d0c816d141fc1dacaafcdfc9466f2b6a153cd6d0260d07e7bd92b44b" \
      "cgpa_at_least/verification_key.json:f2c2033305719542a8e5d5ed7e2d38a0dc8c9f84b2dd16a348244c1c36abaf8c" \
      "qualification_match/circuit.wasm:30f6ad6fc74d324e45a4a540f1f264763f34dc9ac786c67b7ff5172f6c118fb8" \
      "qualification_match/circuit_final.zkey:f389baa3ce3c127818dffe3f8fcb529b80106cfcb7fa44beec64cc5d2633b7ea" \
      "qualification_match/verification_key.json:4c92a7c412b69768326478c02759faa9c5e12a2414222fb447aa6c1ee542e66e" \
      "academic_eligibility/circuit.wasm:83dfa241f65fccf57d980617ef5dfa16e71d15582ea9d8e7b9580424873e57c9" \
      "academic_eligibility/circuit_final.zkey:2a6ff111b471066f67c5d315781661914ba791884607d72cb60681e3fe8e1a1c" \
      "academic_eligibility/verification_key.json:a5b63409a9ab763263046fe6fa9d200316a417090118d2db78262ea429d8e152" \
      "backlogs_at_most/circuit.wasm:f09f77fad15b455f9789d225aa537abbdb5d65534743881f57233a966a9dfce6" \
      "backlogs_at_most/circuit_final.zkey:304643d778cb4670653020cae9a424028357ac8464eed3d9ee3dc10f40f88d23" \
      "backlogs_at_most/verification_key.json:8c6b7af3a20f958d4c9bffe88970f1cb9ebc8083549b1aa17d74212d57b0acbd" \
      "semester_at_least/circuit.wasm:8094e3338bda9e2e5d3125a83105ea05e64b3b765c9de1ae0cf1ba3b2b1e9dab" \
      "semester_at_least/circuit_final.zkey:b893ec77dcb8104ddc80cd007906a665f01f0ba8275c7a232f4f962500f97876" \
      "semester_at_least/verification_key.json:195abc7a5ea07b204cef10b472ed8872c6df4fd79981b8939356edb25dc7ed6f" \
    ; do \
      f="/circuits/build/${pair%%:*}"; \
      expected="${pair##*:}"; \
      if [ ! -s "$f" ]; then echo "ZKP artifact missing or empty: $f" >&2; exit 1; fi; \
      actual=$(sha256sum "$f" | cut -d' ' -f1); \
      if [ "$actual" != "$expected" ]; then echo "ZKP artifact hash mismatch: $f (expected $expected, got $actual)" >&2; exit 1; fi; \
    done; \
    echo "All 15 ZKP circuit artifacts present and hash-verified."

# The node:*-bookworm-slim base image ships a pre-created, unprivileged `node` user
# (uid/gid 1000) specifically for this purpose. Running as root inside the container is
# unnecessary privilege the process never needs — switching here is a pure hardening
# step with no effect on application behavior.
RUN chown -R node:node /app /circuits
USER node

ENV PORT=3000
EXPOSE 3000

# Uses Node's built-in fetch (no curl/wget in bookworm-slim) against the unauthenticated
# GET /health route (src/routes/health.js). start-period gives the ZKP prover/verifier
# lib and Prisma client time to initialize on cold start before failures count.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/index.js"]
# fix deploymnet 