import { BadRequestException, ForbiddenException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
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

/** Legal forms. A proprietor or individual may be paid into an account in their own (PAN) name. */
export const BUSINESS_TYPES = ['PROPRIETORSHIP', 'INDIVIDUAL', 'PARTNERSHIP', 'LLP', 'COMPANY', 'TRUST', 'OTHER'];
const PERSONAL_TYPES = ['PROPRIETORSHIP', 'INDIVIDUAL'];

/** Until an admin approves the business: each AutoPay mandate up to ₹10, and ₹100 across all of them. */
export const PRE_APPROVAL_LIMITS = { perMandate: 10, total: 100 };

type LockField = 'pan' | 'gst' | 'bank' | 'details';
export const LOCK_FIELDS: LockField[] = ['pan', 'gst', 'bank', 'details'];

export type KycData = {
  pan?: { verified: boolean; nameOnPan?: string; panLast4?: string; aadhaarLinked?: boolean; at?: string; [k: string]: unknown };
  gst?: { verified: boolean; legalName?: string; tradeName?: string; state?: string; matchesPan?: boolean; at?: string; [k: string]: unknown };
  details?: { udyam?: string; at?: string };
  bank?: { verified: boolean; ifsc: string; last4: string; nameAtBank?: string; match: 'BUSINESS' | 'PAN'; at: string };
  bankRejected?: { ifsc: string; last4: string; nameAtBank?: string; at: string };
  /** A bank lookup kept for 30 minutes while we ask for the PAN name, so it isn't paid for twice. */
  bankPending?: { key: string; ifsc: string; last4: string; nameAtBank?: string; at: string };
  review?: { needed: boolean; reason: string; at: string };
  /** Checks an admin has unlocked for one more change. */
  unlocked?: LockField[];
};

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

export type PanResult = { verified: boolean; status: string; category?: string; nameMatch: boolean; dobMatch: boolean; aadhaarLinked?: boolean; nameOnPan: string };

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
      // The name the Income Tax Department has; falls back to the name the user typed, which matched it.
      nameOnPan: (r.full_name ? String(r.full_name) : name).slice(0, 100),
    };
  }

  /**
   * A short-lived signed note that this PAN passed (with the name it matched), so a later call can
   * trust it without paying for a second check. Bound to a business or user, so it can't be reused.
   */
  panProof(pan: string, scope: string, nameOnPan?: string) {
    const payload = Buffer.from(JSON.stringify({ pan, name: nameOnPan, scope, exp: Date.now() + PROOF_TTL_MS })).toString('base64url');
    return `${payload}.${this.sign(payload)}`;
  }

  /** The proof's contents if it is genuine, unexpired and for this PAN and scope; otherwise null. */
  readProof(proof: unknown, pan: string, scope: string): { pan: string; name?: string } | null {
    const [payload, sig] = String(proof ?? '').split('.');
    if (!payload || !sig) return null;
    const want = Buffer.from(this.sign(payload));
    const got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    try {
      const p = JSON.parse(Buffer.from(payload, 'base64url').toString());
      return p.pan === pan && p.scope === scope && Number(p.exp) > Date.now() ? { pan: p.pan, name: p.name } : null;
    } catch {
      return null;
    }
  }

  proofValid(proof: unknown, pan: string, scope: string) {
    return !!this.readProof(proof, pan, scope);
  }

  private sign(payload: string) {
    const secret = this.cfg.get<string>('JWT_SECRET') || 'dev-only-secret';
    return createHmac('sha256', `kyc-proof:${secret}`).update(payload).digest('base64url');
  }

  // ─── Business KYC ──────────────────────────────────────────────────────
  private async kycOf(businessId: string) {
    const b = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { kyc: true, pan: true, gstin: true, name: true, businessType: true, status: true, owner: { select: { name: true } } },
    });
    if (!b) throw new BadRequestException('Business not found');
    return { ...b, k: ((b.kyc as Record<string, any>) ?? {}) as KycData };
  }

  async getBusinessKyc(businessId: string) {
    const b = await this.kycOf(businessId);
    const k = b.k;
    return {
      configured: this.configured,
      status: b.status,
      businessType: b.businessType ?? undefined,
      panNumber: b.pan ?? undefined,
      gstin: b.gstin ?? undefined,
      udyam: k.details?.udyam,
      panCheck: k.pan,
      gst: k.gst,
      bank: k.bank,
      bankRejected: k.bankRejected,
      review: k.review,
      unlocked: k.unlocked ?? [],
      limits: b.status === 'APPROVED' ? null : PRE_APPROVAL_LIMITS,
    };
  }

  /** Once verified, a check is locked until an admin unlocks it (after the owner asks support). */
  private assertEditable(k: KycData, field: LockField) {
    const done = field === 'details' ? !!k.bank?.verified : !!(k as any)[field]?.verified;
    if (done && !(k.unlocked ?? []).includes(field)) {
      const what = { pan: 'PAN', gst: 'GST number', bank: 'bank account', details: 'business registration details' }[field];
      throw new ForbiddenException(`Your ${what} is verified and locked. To change it, contact CollectFlow support from your registered email.`);
    }
  }

  private async save(businessId: string, patch: Partial<KycData>, opts: { relock?: LockField; extra?: Prisma.BusinessUpdateInput } = {}) {
    const b = await this.kycOf(businessId);
    const kyc: KycData = { ...b.k, ...patch };
    if (opts.relock) kyc.unlocked = (kyc.unlocked ?? []).filter((f) => f !== opts.relock);
    await this.prisma.business.update({ where: { id: businessId }, data: { kyc: kyc as Prisma.InputJsonObject, ...(opts.extra ?? {}) } });
    return this.getBusinessKyc(businessId);
  }

  async verifyBusinessPan(businessId: string, b: any) {
    const biz = await this.kycOf(businessId);
    this.assertEditable(biz.k, 'pan');
    const r = await this.checkPan(b?.pan, b?.name, b?.dob);
    if (!r.verified) throw new BadRequestException(`This PAN is not valid with the Income Tax Department (status: ${r.status}).`);
    if (!r.nameMatch || !r.dobMatch) {
      throw new BadRequestException(
        !r.nameMatch && !r.dobMatch ? 'The name and date of birth do not match this PAN.' : !r.nameMatch ? 'The name does not match this PAN. Enter it exactly as printed on the card.' : 'The date of birth does not match this PAN.',
      );
    }
    const { pan, ...rest } = r;
    // Changed after support unlocked it: with the bank account still verified, it goes back for review.
    const backToReview = biz.status === 'DOCUMENTS_REQUIRED' && !!biz.k.bank?.verified;
    const out = await this.save(
      businessId,
      {
        pan: { ...rest, verified: true, panLast4: pan.slice(-4), at: now() },
        ...(backToReview ? { review: { needed: true, reason: 'PAN was changed after support unlocked it.', at: now() } } : {}),
      },
      { relock: 'pan', extra: { pan, ...(backToReview ? { status: 'UNDER_REVIEW' as const } : {}) } },
    );
    if (backToReview) {
      await this.prisma.businessVerification.create({ data: { businessId, fromStatus: biz.status, toStatus: 'UNDER_REVIEW', note: 'PAN verified again after unlock' } });
    }
    return out;
  }

  /** Udyam and GST numbers as the owner typed them. Saved only, not checked, until we need to. */
  async saveBusinessDetails(businessId: string, b: any) {
    const biz = await this.kycOf(businessId);
    this.assertEditable(biz.k, 'details');
    const udyam = cleanUdyam(b?.udyam);
    const gstin = cleanGstin(b?.gstin);
    const type = b?.businessType === undefined ? undefined : cleanBusinessType(b.businessType);
    if (biz.k.gst?.verified && gstin !== undefined && gstin !== biz.gstin) this.assertEditable(biz.k, 'gst');
    return this.save(
      businessId,
      { details: { ...(biz.k.details ?? {}), udyam: udyam ?? undefined, at: now() } },
      { relock: 'details', extra: { ...(gstin !== undefined ? { gstin } : {}), ...(type ? { businessType: type } : {}) } },
    );
  }

  async verifyBusinessGst(businessId: string, b: any) {
    const biz = await this.kycOf(businessId);
    this.assertEditable(biz.k, 'gst');
    const gstin = String(b?.gstin ?? '').trim().toUpperCase();
    if (!GSTIN.test(gstin)) throw new BadRequestException('Enter a valid 15-character GSTIN.');
    const r = await this.call(`/api/gst/${gstin}`, { action: 'verify' }, 'GST');
    const status = String(r.status ?? '');
    const active = r.verified === true && status.toLowerCase() === 'active';
    if (!active) throw new BadRequestException(`This GSTIN is not active (status: ${status || 'unknown'}).`);
    return this.save(
      businessId,
      {
        gst: {
          verified: true,
          status,
          legalName: r.legal_name ?? undefined,
          tradeName: r.trade_name ?? undefined,
          businessType: r.business_type ?? undefined,
          state: r.state ?? undefined,
          // Characters 3–12 of a GSTIN are the PAN it was issued to.
          matchesPan: biz.pan ? gstin.slice(2, 12) === biz.pan : undefined,
          at: now(),
        },
      },
      { relock: 'gst', extra: { gstin } },
    );
  }

  /**
   * Sign-up step 4: the bank account collections are paid into, from just the account number and IFSC.
   *
   * If the PAN is not verified yet (sign-up only collects the PAN and date of birth), it is checked
   * here against the name the bank returns. When the account is in another name (say, the shop's),
   * the owner is asked for their own name as on the PAN; the bank lookup is reused, not repeated.
   *
   * Then the name at the bank must match the business:
   *  - the business name (or its verified GST legal/trade name) → accepted;
   *  - a proprietorship or individual with no Udyam number, and it matches the name on the PAN →
   *    accepted, but held for an admin to review before it can receive settlements;
   *  - anything else → rejected.
   * Accepting it completes sign-up: the business moves to UNDER_REVIEW until an admin approves it.
   */
  async verifyBusinessBank(businessId: string, b: any) {
    const biz = await this.kycOf(businessId);
    this.assertEditable(biz.k, 'bank');
    const panDone = !!biz.k.pan?.verified;
    if (!panDone && !biz.pan) throw new BadRequestException('Add your PAN first.');
    const ifsc = String(b?.ifsc ?? '').trim().toUpperCase();
    const account = String(b?.accountNumber ?? '').replace(/[\s-]/g, '');
    if (!IFSC.test(ifsc)) throw new BadRequestException('Enter a valid IFSC, like HDFC0001234.');
    if (!/^[0-9A-Z]{6,30}$/i.test(account)) throw new BadRequestException('Enter a valid account number.');
    const last4 = account.slice(-4);
    const accountKey = this.sign(`acct:${ifsc}:${account}`);

    // Reuse a lookup of this same account from the last 30 minutes (we asked for the PAN name).
    const p = biz.k.bankPending;
    let nameAtBank: string | undefined;
    if (p && p.key === accountKey && Date.now() - Date.parse(p.at) < PROOF_TTL_MS) {
      nameAtBank = p.nameAtBank;
    } else {
      const r = await this.call('/api/pennyLess', { ifsc, account_number: account }, 'bank');
      if (r.account_exists !== true) throw new BadRequestException('No active account with this number was found at this IFSC.');
      nameAtBank = r.name_at_bank ? String(r.name_at_bank).slice(0, 100) : undefined;
    }
    const pending = { key: accountKey, ifsc, last4, nameAtBank, at: p?.key === accountKey ? p.at : now() };

    // ── PAN, if sign-up left it unchecked ──
    let panPatch: KycData['pan'] | undefined;
    if (!panDone) {
      const typed = String(b?.panName ?? '').trim();
      const tryName = typed || nameAtBank;
      if (!tryName) {
        await this.save(businessId, { bankPending: pending });
        throw new BadRequestException({ message: 'Enter your name as printed on your PAN card.', errors: { code: 'PAN_NAME_NEEDED' } });
      }
      const r = await this.checkPan(biz.pan, tryName, b?.dob);
      if (!r.verified) throw new BadRequestException(`Your PAN is not valid with the Income Tax Department (status: ${r.status}). Contact support to correct it.`);
      if (!r.dobMatch) {
        await this.save(businessId, { bankPending: pending });
        throw new BadRequestException({ message: 'The date of birth does not match your PAN.', errors: { code: 'PAN_DOB_MISMATCH' } });
      }
      if (!r.nameMatch) {
        await this.save(businessId, { bankPending: pending });
        throw new BadRequestException({
          message: typed
            ? 'This name does not match your PAN. Enter it exactly as printed on the card.'
            : `This account is in the name ${nameAtBank}. Enter your own name as printed on your PAN card.`,
          errors: { code: 'PAN_NAME_NEEDED', nameAtBank },
        });
      }
      const { pan, ...rest } = r;
      panPatch = { ...rest, verified: true, panLast4: pan.slice(-4), via: 'bank', at: now() };
    }
    const nameOnPan = panPatch?.nameOnPan ?? biz.k.pan?.nameOnPan;

    // ── Bank name against the business ──
    const businessNames = [biz.name, biz.k.gst?.legalName, biz.k.gst?.tradeName];
    const personalType = PERSONAL_TYPES.includes(biz.businessType ?? '');
    const personal = personalType && !biz.k.details?.udyam;
    const match: 'BUSINESS' | 'PAN' | null = businessNames.some((n) => namesMatch(nameAtBank, n))
      ? 'BUSINESS'
      : personal && namesMatch(nameAtBank, nameOnPan)
        ? 'PAN'
        : null;

    if (!match) {
      // Keep a PAN that passed; only the account is refused.
      await this.save(businessId, { ...(panPatch ? { pan: panPatch } : {}), bankPending: undefined, bankRejected: { ifsc, last4, nameAtBank, at: now() } });
      throw new BadRequestException(
        `The name on this bank account${nameAtBank ? ` (${nameAtBank})` : ''} does not match your business name` +
          (personal ? ' or the name on your PAN.' : personalType ? '. With a Udyam number, the account must be in the business name.' : '. The account must be in the business name.'),
      );
    }

    const moveToReview = ['PENDING', 'DOCUMENTS_REQUIRED'].includes(biz.status);
    const out = await this.save(
      businessId,
      {
        ...(panPatch ? { pan: panPatch } : {}),
        bank: { verified: true, ifsc, last4, nameAtBank, match, at: now() },
        bankPending: undefined,
        bankRejected: undefined,
        review: match === 'PAN' ? { needed: true, reason: 'Bank account is in the owner’s name (matches PAN), not the business name.', at: now() } : undefined,
      },
      { relock: 'bank', extra: moveToReview ? { status: 'UNDER_REVIEW' } : {} },
    );
    // The owner never typed their name at sign-up; the PAN holder's name becomes it.
    if (panPatch?.nameOnPan) {
      const owner = await this.prisma.business.findUnique({ where: { id: businessId }, select: { ownerId: true, owner: { select: { name: true } } } });
      if (owner && !owner.owner?.name) await this.prisma.user.update({ where: { id: owner.ownerId }, data: { name: panPatch.nameOnPan } });
    }
    if (moveToReview) {
      await this.prisma.businessVerification.create({
        data: { businessId, fromStatus: biz.status, toStatus: 'UNDER_REVIEW', note: `Sign-up complete; bank name matched ${match === 'PAN' ? 'the PAN (needs admin review)' : 'the business'}` },
      });
    }
    return out;
  }
}

const now = () => new Date().toISOString();

const UDYAM = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;
function cleanUdyam(v: unknown): string | null | undefined {
  if (v === undefined) return undefined;
  const s = String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (!s) return null;
  if (!UDYAM.test(s)) throw new BadRequestException('Enter the Udyam number like UDYAM-MH-12-1234567.');
  return s;
}
function cleanGstin(v: unknown): string | null | undefined {
  if (v === undefined) return undefined;
  const s = String(v ?? '').trim().toUpperCase();
  if (!s) return null;
  if (!GSTIN.test(s)) throw new BadRequestException('Enter a valid 15-character GSTIN.');
  return s;
}
export function cleanBusinessType(v: unknown) {
  const s = String(v ?? '').trim().toUpperCase();
  if (!BUSINESS_TYPES.includes(s)) throw new BadRequestException('Choose your type of business.');
  return s;
}
