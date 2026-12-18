import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import axios from 'axios';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';

/**
 * KYC checks through APITxT (same APITXT_AUTH_KEY as login codes). Each check costs one wallet credit.
 *  - PAN against name + date of birth  (POST /api/panVerify)
 *  - GSTIN                              (POST /api/gst/:gstin)
 *  - Bank account, penny-less           (POST /api/pennyLess)
 * We keep only results, never a date of birth or a full bank account number.
 */
const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6,7}$/;
const DOB = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const PROOF_TTL_MS = 30 * 60 * 1000;

/** APITxT error codes we can explain to the user; anything else is a generic failure. */
const APITXT_ERRORS: Record<string, string> = {
  '206': 'This PAN does not look right. It should be like ABCDE1234F.',
  '207': 'Enter the date of birth as DD/MM/YYYY.',
  '202': 'This GSTIN does not look right. It has 15 characters.',
  '208': 'This IFSC does not look right. It should be like HDFC0001234.',
  '210': 'This account number does not look right.',
  '212': 'No account with this number was found at this IFSC.',
  '213': 'This bank cannot be checked instantly. Please contact support.',
};

export type PanResult = { verified: boolean; status: string; category?: string; nameMatch: boolean; dobMatch: boolean; aadhaarLinked?: boolean };

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\b(MR|MRS|MS|SHRI|SMT|M\/S)\b/g, ' ').replace(/\s+/g, ' ').trim();

/** Loose name check for bank names: every word of the shorter name appears in the longer one. */
export function namesMatch(a?: string | null, b?: string | null) {
  if (!a || !b) return false;
  const [x, y] = [norm(a), norm(b)].sort((p, q) => p.length - q.length);
  if (!x) return false;
  const words = new Set(y.split(' '));
  return x.split(' ').every((w) => words.has(w) || (w.length === 1 && [...words].some((v) => v.startsWith(w))));
}

@Injectable()
export class KycService {
  private readonly logger = new Logger(KycService.name);

  constructor(private cfg: ConfigService, private prisma: PrismaService) {}

  get configured() {
    return !!this.cfg.get<string>('APITXT_AUTH_KEY')?.trim();
  }

  private async call(path: string, body: Record<string, string>, what: string) {
    const authkey = this.cfg.get<string>('APITXT_AUTH_KEY')?.trim();
    if (!authkey) throw new ServiceUnavailableException('Verification is not set up yet. Please try again later.');
    let data: any;
    try {
      const r = await axios.post(`https://apitxt.com${path}`, { authkey, ...body }, {
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        timeout: 20_000,
        validateStatus: () => true,
      });
      data = r.data;
    } catch (e: any) {
      this.logger.error(`APITxT ${what} request failed: ${e?.message}`);
      throw new ServiceUnavailableException('Verification is not responding. Please try again in a minute.');
    }
    const code = String(data?.status ?? '');
    if (code === '200' && data?.data) return data.data;
    this.logger.warn(`APITxT ${what} answered ${code}: ${String(data?.message ?? '').slice(0, 160)}`);
    if (APITXT_ERRORS[code]) throw new BadRequestException(APITXT_ERRORS[code]);
    if (code === '301' || code === '304') {
      this.logger.error(`APITxT ${what}: ${code === '301' ? 'wallet balance is empty' : 'auth key rejected'}`);
      throw new ServiceUnavailableException('Verification is temporarily unavailable. Please try again later.');
    }
    throw new ServiceUnavailableException('Could not verify right now. Please try again in a minute.');
  }

  // ─── PAN ───────────────────────────────────────────────────────────────
  cleanPan(v: unknown) {
    const pan = String(v ?? '').trim().toUpperCase();
    if (!PAN.test(pan)) throw new BadRequestException('Enter a valid PAN, like ABCDE1234F.');
    return pan;
  }

  async checkPan(panIn: unknown, nameIn: unknown, dobIn: unknown): Promise<PanResult & { pan: string }> {
    const pan = this.cleanPan(panIn);
    const name = String(nameIn ?? '').trim().slice(0, 100);
    if (name.length < 2) throw new BadRequestException('Enter the name exactly as printed on the PAN card.');
    const dob = String(dobIn ?? '').trim();
    const m = DOB.exec(dob);
    const d = m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])) : null;
    if (!m || !d || d.getUTCDate() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || +m[3] < 1900 || d > new Date()) {
      throw new BadRequestException('Enter the date of birth (or date of registration) as DD/MM/YYYY.');
    }
    const r = await this.call('/api/panVerify', { pan, name, dob }, 'PAN');
    const status = String(r.status ?? '').toLowerCase();
    return {
      pan,
      verified: r.verified === true && status === 'valid',
      status: status || 'unknown',
      category: r.category ?? undefined,
      nameMatch: r.name_match === true,
      dobMatch: r.dob_match === true,
      aadhaarLinked: r.aadhaar_seeding_status ? String(r.aadhaar_seeding_status).toLowerCase() === 'y' : undefined,
    };
  }

  /**
   * A short-lived signed note that this PAN passed, so the "add customer" call can trust it without
   * paying for a second check. Bound to the business, so it can't be reused elsewhere.
   */
  panProof(pan: string, scope: string) {
    const payload = Buffer.from(JSON.stringify({ pan, scope, exp: Date.now() + PROOF_TTL_MS })).toString('base64url');
    return `${payload}.${this.sign(payload)}`;
  }

  proofValid(proof: unknown, pan: string, scope: string) {
    const [payload, sig] = String(proof ?? '').split('.');
    if (!payload || !sig) return false;
    const want = Buffer.from(this.sign(payload));
    const got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return false;
    try {
      const p = JSON.parse(Buffer.from(payload, 'base64url').toString());
      return p.pan === pan && p.scope === scope && Number(p.exp) > Date.now();
    } catch {
      return false;
    }
  }

  private sign(payload: string) {
    const secret = this.cfg.get<string>('JWT_SECRET') || 'dev-only-secret';
    return createHmac('sha256', `kyc-proof:${secret}`).update(payload).digest('base64url');
  }

  // ─── Business KYC ──────────────────────────────────────────────────────
  private async kycOf(businessId: string) {
    const b = await this.prisma.business.findUnique({ where: { id: businessId }, select: { kyc: true, pan: true, gstin: true, name: true, owner: { select: { name: true } } } });
    if (!b) throw new BadRequestException('Business not found');
    return b;
  }

  async getBusinessKyc(businessId: string) {
    const b = await this.kycOf(businessId);
    const k = (b.kyc as Record<string, any>) ?? {};
    return { configured: this.configured, panNumber: b.pan ?? undefined, gstin: b.gstin ?? undefined, panCheck: k.pan, gst: k.gst, bank: k.bank };
  }

  private async saveKyc(businessId: string, key: 'pan' | 'gst' | 'bank', value: object, extra: { pan?: string; gstin?: string } = {}) {
    const b = await this.kycOf(businessId);
    const kyc = { ...((b.kyc as Record<string, unknown>) ?? {}), [key]: { ...value, at: new Date().toISOString() } } as Prisma.InputJsonObject;
    await this.prisma.business.update({ where: { id: businessId }, data: { kyc, ...extra } });
    return this.getBusinessKyc(businessId);
  }

  async verifyBusinessPan(businessId: string, b: any) {
    const r = await this.checkPan(b?.pan, b?.name, b?.dob);
    if (!r.verified) throw new BadRequestException(`This PAN is not valid with the Income Tax Department (status: ${r.status}).`);
    if (!r.nameMatch || !r.dobMatch) {
      throw new BadRequestException(
        !r.nameMatch && !r.dobMatch ? 'The name and date of birth do not match this PAN.' : !r.nameMatch ? 'The name does not match this PAN. Enter it exactly as printed on the card.' : 'The date of birth does not match this PAN.',
      );
    }
    const { pan, ...rest } = r;
    return this.saveKyc(businessId, 'pan', { ...rest, verified: true, panLast4: pan.slice(-4) }, { pan });
  }

  async verifyBusinessGst(businessId: string, b: any) {
    const gstin = String(b?.gstin ?? '').trim().toUpperCase();
    if (!GSTIN.test(gstin)) throw new BadRequestException('Enter a valid 15-character GSTIN.');
    const r = await this.call(`/api/gst/${gstin}`, { action: 'verify' }, 'GST');
    const status = String(r.status ?? '');
    const active = r.verified === true && status.toLowerCase() === 'active';
    if (!active) throw new BadRequestException(`This GSTIN is not active (status: ${status || 'unknown'}).`);
    const biz = await this.kycOf(businessId);
    return this.saveKyc(businessId, 'gst', {
      verified: true,
      status,
      legalName: r.legal_name ?? undefined,
      tradeName: r.trade_name ?? undefined,
      businessType: r.business_type ?? undefined,
      state: r.state ?? undefined,
      // Characters 3–12 of a GSTIN are the PAN it was issued to.
      matchesPan: biz.pan ? gstin.slice(2, 12) === biz.pan : undefined,
    }, { gstin });
  }

  async verifyBusinessBank(businessId: string, b: any) {
    const ifsc = String(b?.ifsc ?? '').trim().toUpperCase();
    const account = String(b?.accountNumber ?? '').replace(/[\s-]/g, '');
    if (!IFSC.test(ifsc)) throw new BadRequestException('Enter a valid IFSC, like HDFC0001234.');
    if (!/^[0-9A-Z]{6,30}$/i.test(account)) throw new BadRequestException('Enter a valid account number.');
    const holder = String(b?.holderName ?? '').trim().slice(0, 100);
    const r = await this.call('/api/pennyLess', { ifsc, account_number: account, ...(holder ? { name: holder } : {}) }, 'bank');
    if (r.account_exists !== true) throw new BadRequestException('No active account with this number was found at this IFSC.');
    const biz = await this.kycOf(businessId);
    const gstName = ((biz.kyc as any)?.gst?.legalName as string | undefined) ?? undefined;
    const nameAtBank = r.name_at_bank ? String(r.name_at_bank) : undefined;
    const nameMatch = [holder, biz.name, biz.owner?.name, gstName].some((n) => namesMatch(nameAtBank, n));
    return this.saveKyc(businessId, 'bank', { verified: true, ifsc, last4: account.slice(-4), nameAtBank, nameMatch });
  }
}
