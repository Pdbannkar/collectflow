import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { createHash } from 'crypto';

/**
 * Thin PayU client for UPI AutoPay (recurring payments) and split settlement.
 *
 * - Hosted checkout: POST form to /_payment (customer approves the mandate in their UPI app).
 * - Server calls: POST key, command, var1, hash to merchant/postservice.php?form=2,
 *   hash = sha512(key|command|var1|salt).
 *
 * Every payment result is confirmed with verify_payment before we act on it, so a forged
 * callback cannot mark anything paid.
 *
 * Env: PAYU_MERCHANT_KEY, PAYU_SALT (secrets, Render dashboard only), PAYU_ENV=test|production.
 */
@Injectable()
export class PayuClient {
  private readonly logger = new Logger('PayU');
  readonly key: string;
  private readonly salt: string;
  readonly live: boolean;

  constructor(cfg: ConfigService) {
    this.key = (cfg.get<string>('PAYU_MERCHANT_KEY') || '').trim();
    this.salt = (cfg.get<string>('PAYU_SALT') || '').trim();
    this.live = (cfg.get<string>('PAYU_ENV') || 'test').trim().toLowerCase() === 'production';
  }

  get configured() {
    return !!this.key && !!this.salt;
  }

  get checkoutUrl() {
    return this.live ? 'https://secure.payu.in/_payment' : 'https://test.payu.in/_payment';
  }

  private get postServiceUrl() {
    return this.live ? 'https://info.payu.in/merchant/postservice.php?form=2' : 'https://test.payu.in/merchant/postservice.php?form=2';
  }

  private ensure() {
    if (!this.configured) throw new ServiceUnavailableException('PayU is not set up yet (PAYU_MERCHANT_KEY / PAYU_SALT).');
  }

  private sha512(s: string) {
    return createHash('sha512').update(s).digest('hex');
  }

  /** Calls a postservice command. Never logs var1 values that could identify a customer. */
  async command<T = Record<string, any>>(command: string, var1: Record<string, unknown> | string): Promise<T> {
    this.ensure();
    const v = typeof var1 === 'string' ? var1 : JSON.stringify(var1);
    const hash = this.sha512(`${this.key}|${command}|${v}|${this.salt}`);
    const body = new URLSearchParams({ key: this.key, command, var1: v, hash });
    const r = await axios.post(this.postServiceUrl, body.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      timeout: 30_000,
    });
    return r.data as T;
  }

  /**
   * Form fields for the hosted UPI AutoPay registration.
   * Request hash for SI: key|txnid|amount|productinfo|firstname|email|udf1..udf5||||||si_details|salt
   * (si_details is appended last, per PayU's hashing guide).
   */
  mandateForm(p: {
    txnid: string;
    amount: string; // "1.00"
    productinfo: string;
    firstname: string;
    email: string;
    phone: string;
    udf1: string;
    siDetails: Record<string, unknown>;
    surl: string;
    furl: string;
  }) {
    this.ensure();
    const si_details = JSON.stringify(p.siDetails);
    const udf = [p.udf1, '', '', '', ''].join('|');
    const hash = this.sha512(`${this.key}|${p.txnid}|${p.amount}|${p.productinfo}|${p.firstname}|${p.email}|${udf}||||||${si_details}|${this.salt}`);
    return {
      key: this.key,
      txnid: p.txnid,
      amount: p.amount,
      productinfo: p.productinfo,
      firstname: p.firstname,
      email: p.email,
      phone: p.phone,
      udf1: p.udf1,
      surl: p.surl,
      furl: p.furl,
      api_version: '7',
      si: '1',
      si_details,
      enforce_paymethod: 'upi',
      hash,
    };
  }

  /** Authoritative status of one of our txnids. */
  async verifyPayment(txnid: string) {
    const data = await this.command<any>('verify_payment', txnid);
    const tx = data?.transaction_details?.[txnid] ?? {};
    return {
      status: String(tx.status ?? '').toLowerCase(), // success | failure | pending | not found
      mihpayid: tx.mihpayid ? String(tx.mihpayid) : undefined,
      amount: tx.amt ?? tx.transaction_amount,
      error: tx.error_Message || tx.field9 || undefined,
      raw: data,
    };
  }

  /** NPCI pre-debit notice. Must reach PayU 48h before the debit (24h for daily plans). */
  async preDebit(p: { authpayuid: string; requestId: string; debitDate: string; amount: string }) {
    const data = await this.command<any>('pre_debit_SI', p);
    return { ok: Number(data?.status) === 1, message: String(data?.message ?? data?.msg ?? ''), raw: data };
  }

  /** One AutoPay debit. UPI results usually come back "pending" and settle within ~10 minutes. */
  async debit(p: { authpayuid: string; amount: string; txnid: string; phone?: string; email?: string }) {
    const data = await this.command<any>('si_transaction', { ...p, phone: p.phone ?? '', email: p.email ?? '' });
    const d = data?.details?.[p.txnid] ?? {};
    const s = String(d.status ?? '').toLowerCase();
    const state: 'SUCCESS' | 'FAILED' | 'PENDING' =
      s === 'captured' || s === 'success' ? 'SUCCESS' : s === 'pending' || s === 'in-progress' ? 'PENDING' : 'FAILED';
    return {
      state,
      payuId: d.payuid ? String(d.payuid) : d.transactionid ? String(d.transactionid) : undefined,
      reason: state === 'FAILED' ? String(d.field9 || data?.message || data?.msg || 'Debit declined') : undefined,
      raw: data,
    };
  }

  async mandateStatus(authpayuid: string) {
    return this.command<any>('check_mandate_status', { authpayuid });
  }

  /**
   * Whether PayU really registered a UPI AutoPay mandate for this payu id. A plain one-time payment
   * (e.g. when SI is not enabled on the account) also comes back "success" from verify_payment,
   * so that alone is not proof. `summary` holds only status words, for the logs.
   */
  async mandateRegistered(authpayuid: string): Promise<{ active: boolean; summary: string }> {
    const data = await this.mandateStatus(authpayuid).catch((e: any) => ({ error: String(e?.message ?? e) }));
    const words: string[] = [];
    const walk = (v: any, depth = 0) => {
      if (v == null || depth > 3) return;
      if (typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) {
          if (/status|state|msg|message|error/i.test(k) && (typeof x === 'string' || typeof x === 'number')) words.push(`${k}=${String(x).slice(0, 60)}`);
          else walk(x, depth + 1);
        }
      }
    };
    walk(data);
    const summary = words.join(', ').slice(0, 300) || 'no status in response';
    const active = words.some((w) => /=(active|registered|success|authorized|authorised)$/i.test(w))
      && !words.some((w) => /=(failed|failure|not found|invalid|inactive|revoked|cancelled)/i.test(w));
    return { active, summary };
  }

  async revokeMandate(authpayuid: string) {
    const data = await this.command<any>('mandate_revoke', { authpayuid });
    return { ok: Number(data?.status) === 1, raw: data };
  }

  /**
   * Splits a captured payment: the whole amount goes to the business's child key, and CollectFlow's
   * fee is taken from it as aggregatorCharges. Amounts must be 2-decimal strings.
   */
  async split(p: { payuId: string; childKey: string; subTxnId: string; amount: string; fee: string }) {
    const data = await this.command<any>('payment_split', {
      type: 'absolute',
      payuId: p.payuId,
      splitInfo: { [p.childKey]: { aggregatorSubTxnId: p.subTxnId, aggregatorSubAmt: p.amount, aggregatorCharges: p.fee } },
    });
    const status = Number(data?.status);
    return { state: status === 1 ? 'DONE' : status === 2 ? 'PENDING' : 'FAILED', raw: data } as const;
  }

  log(msg: string) {
    this.logger.log(msg);
  }
}
