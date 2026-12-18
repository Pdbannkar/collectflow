/**
 * PAN checks. The format check runs in the browser; the real check goes to the CollectFlow API
 * (POST /kyc/pan → APITxT), which matches the PAN against the name and date of birth.
 * There is no offline "simulated" result: a PAN is only ever shown as verified when the API says so.
 */
import { api } from '@/lib/auth';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

const ENTITY_TYPE_MAP: Record<string, string> = {
  P: 'Individual / Person',
  C: 'Company / Corporate',
  H: 'Hindu Undivided Family (HUF)',
  F: 'Partnership Firm / LLP',
  A: 'Association of Persons (AOP)',
  T: 'Trust',
  B: 'Body of Individuals (BOI)',
  L: 'Local Authority',
  J: 'Artificial Juridical Person',
  G: 'Government Agency',
};

/** Validates PAN structure and extracts the entity type from the 4th letter. */
export function validatePanFormat(pan: string): { valid: boolean; entityType?: string; error?: string } {
  const cleanPan = pan.trim().toUpperCase();
  if (!cleanPan) return { valid: false, error: 'PAN is required' };
  if (cleanPan.length !== 10) return { valid: false, error: 'PAN must be exactly 10 characters' };
  if (!PAN_REGEX.test(cleanPan)) {
    return { valid: false, error: 'Invalid PAN structure. Must be 5 letters, 4 numbers, 1 letter (e.g. ABCDE1234F)' };
  }
  return { valid: true, entityType: ENTITY_TYPE_MAP[cleanPan[3]] || 'Valid Entity' };
}

/** "2001-05-17" (date input) → "17/05/2001" (what the API wants). */
export function toDdMmYyyy(ymd: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ymd;
}

export interface PanCheck {
  /** Valid PAN and both name and date of birth match. */
  ok: boolean;
  pan: string;
  status: string;
  nameMatch: boolean;
  dobMatch: boolean;
  aadhaarLinked?: boolean;
  /** Short-lived proof to send with the form that saves this PAN. */
  proof?: string;
  message: string;
}

/** Real PAN check against the name and date of birth (DD/MM/YYYY or YYYY-MM-DD). Needs a signed-in user. */
export async function verifyPan(pan: string, name: string, dob: string): Promise<PanCheck> {
  const r = await api<Omit<PanCheck, 'message'> & { verified: boolean }>('/kyc/pan', {
    method: 'POST',
    json: { pan: pan.trim().toUpperCase(), name: name.trim(), dob: toDdMmYyyy(dob.trim()) },
  });
  const message = r.ok
    ? `PAN verified${r.aadhaarLinked === false ? ' (not linked to Aadhaar)' : ''}.`
    : !r.verified
      ? `This PAN is not valid (status: ${r.status}).`
      : !r.nameMatch && !r.dobMatch
        ? 'The name and date of birth do not match this PAN.'
        : !r.nameMatch
          ? 'The name does not match this PAN. Use the name exactly as printed on the card.'
          : 'The date of birth does not match this PAN.';
  return { ...r, message };
}
