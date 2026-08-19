import { apiRequest } from "./client";
import type { VerificationResult } from "./types";

export type PublicStats = {
  certificatesIssued: number;
  verificationsPerformed: number;
  verificationsLast30Days: number;
};

export const verificationApi = {
  stats: () => apiRequest<PublicStats>("/api/v1/verification/stats", { skipAuth: true }),
  verify: (certificateId: string) =>
    apiRequest<VerificationResult>(`/api/v1/verification/${encodeURIComponent(certificateId)}`, { skipAuth: true }),
};
