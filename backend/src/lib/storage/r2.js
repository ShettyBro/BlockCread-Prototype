const { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

// SRS §81.3, §97.4 (FROZEN): Cloudflare R2 hosts everything except CERTIFICATE_PDF —
// WebP, templates, bulk PDFs, all VC/VP/ZKP caches, shared credential payloads.
// R2 is a delivery/cache layer only, never the source of truth for validity (§6.4A).
//
// Live-tested against a real Cloudflare R2 account and bucket (confirmed via real object
// uploads/downloads and, most recently, a full bucket wipe/verify as part of the
// 2026-08-20 production reset — see ai/BLOCKCRED_MASTER_REPORT_DATA.md).
function getClient() {
  return new S3Client({
    endpoint: process.env.R2_ENDPOINT,
    region: 'auto',
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },
  });
}

async function upload(bucket, key, buffer, contentType) {
  const client = getClient();
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: buffer, ContentType: contentType }));
  return { key };
}

// Needed by ArtifactService to composite an institution's uploaded template background
// (§71.1) into the generated PDF/WebP server-side — presignedGetUrl below is for handing
// a client a URL to fetch bytes themselves, not for this server-side use.
async function download(bucket, key) {
  const client = getClient();
  const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const chunks = [];
  for await (const chunk of response.Body) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function deleteObject(bucket, key) {
  const client = getClient();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  return { key };
}

// SRS §18: 15-minute (900s) signed URL for WebP delivery. Never a direct public URL —
// R2 objects are private, access is only ever via short-lived signed URLs.
async function presignedGetUrl(bucket, key, expiresInSeconds = 900) {
  const client = getClient();
  const command = new GetObjectCommand({ Bucket: bucket, Key: key });
  return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
}

module.exports = { upload, download, deleteObject, presignedGetUrl };
