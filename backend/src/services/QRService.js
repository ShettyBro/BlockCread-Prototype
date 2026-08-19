const QRCode = require('qrcode');

// SRS roadmap M5: QR encodes https://<DOMAIN>/verify/<certificateId>. No env var in the
// frozen 21-variable namespace (MASTER_CONTEXT §19 / SRS §95.2) carries a public app
// domain — CORS_ORIGINS is the only configured-origin information available, so its
// first entry is used as the verification domain.
function verificationUrl(certificateId) {
  const origins = (process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
  const domain = origins[0] || 'http://localhost:5173';
  return `${domain.replace(/\/$/, '')}/verify/${certificateId}`;
}

// Returns a PNG Buffer of the QR code.
async function generateQrPng(certificateId) {
  return QRCode.toBuffer(verificationUrl(certificateId), {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 1,
  });
}

module.exports = { verificationUrl, generateQrPng };
