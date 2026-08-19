const { S3Client, PutObjectCommand, HeadObjectCommand, DeleteObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');

// SRS §81.3, §97.4 (FROZEN): Filebase/IPFS is used exclusively for CERTIFICATE_PDF —
// the canonical individual certificate artifact. Never Pinata (hard rule). Key pattern:
// certificate/<certificate-id>/certificate.pdf.
//
// Live-tested against a real Filebase account and bucket (confirmed via real object
// uploads/downloads and, most recently, a full bucket wipe/verify as part of the
// 2026-08-20 production reset — see ai/BLOCKCRED_MASTER_REPORT_DATA.md). Implemented per
// Filebase's documented S3-compatible API + IPFS CID metadata behavior.
function getClient() {
  return new S3Client({
    endpoint: 'https://s3.filebase.com',
    region: 'us-east-1',
    credentials: {
      accessKeyId: process.env.FILEBASE_API_KEY,
      secretAccessKey: process.env.FILEBASE_API_SECRET,
    },
    forcePathStyle: true,
  });
}

// Uploads the canonical certificate PDF and returns its IPFS CID. Filebase exposes the
// pinned object's CID via the `cid` object-metadata key, readable through a HeadObject
// call after the PutObject completes (Filebase's documented pattern — the CID is not
// reliably present in the PutObject response itself).
async function uploadCertificatePdf(bucket, certificateId, pdfBuffer) {
  const key = `certificate/${certificateId}/certificate.pdf`;
  const client = getClient();

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: pdfBuffer,
      ContentType: 'application/pdf',
    }),
  );

  const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  const cid = head.Metadata?.cid;
  if (!cid) {
    throw new Error(`Filebase upload for ${key} did not return an IPFS CID in object metadata.`);
  }

  return { key, cid };
}

// SRS §11 (GC — M10): unpins an artifact after the 48h revocation retention window.
// Filebase's S3-compatible API has no direct "unpin" verb; unpinning is achieved by
// deleting the object (Filebase's IPFS pinning is tied to object lifecycle).
async function unpinCertificatePdf(bucket, certificateId) {
  const key = `certificate/${certificateId}/certificate.pdf`;
  const client = getClient();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  return { key };
}

// SRS §83 step 8: re-fetches the canonical PDF for independent artifact-hash
// recomputation during verification. Throws on any network/availability error — callers
// distinguish this from an actual hash mismatch (STORAGE_UNAVAILABLE vs TAMPERED).
async function downloadCertificatePdf(bucket, certificateId) {
  const key = `certificate/${certificateId}/certificate.pdf`;
  const client = getClient();
  const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const chunks = [];
  for await (const chunk of response.Body) chunks.push(chunk);
  return Buffer.concat(chunks);
}

module.exports = { uploadCertificatePdf, unpinCertificatePdf, downloadCertificatePdf };
