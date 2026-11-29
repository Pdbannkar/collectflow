import axios from 'axios';
import { createHash, timingSafeEqual } from 'crypto';
import {
  PaymentProvider, CustomerInput, CustomerOutput,
  MandateInput, MandateOutput, PaymentInput, PaymentOutput,
  WebhookVerificationInput, RefundInput, RefundOutput, WebhookEvent,
  PreDebitNotificationInput,
} from './types';

/**
 * PayU (PayU Payments Pvt Ltd) adapter — UPI AutoPay / Standing Instructions.
 *
 * PayU works with a merchant key + salt. Server-to-server calls go to
 * `merchant/postservice.php?form=2` with `command`, `var1` (JSON) and
 * `hash = sha512(key|command|var1|salt)`.
 *
 * IMPORTANT: command names and payload fields below follow PayU's recurring-payments
 * docs as we understand them. Confirm every one against your PayU merchant
 * documentation (and the irrevocable-mandate eligibility for your MCC) before going live.
 *
 * Without credentials the adapter runs in simulation mode so the rest of the app works.
 */
export class PayUAdapter implements PaymentProvider {
  readonly name = 'PAYU';
  readonly isSandbox: boolean;
  private readonly key: string;
  private readonly salt: string;
  private readonly paymentUrl: string;
  private readonly postServiceUrl: string;

  constructor(config: { merchantKey: string; salt: string; sandbox?: boolean }) {
    this.key = config.merchantKey;
    this.salt = config.salt;
    this.isSandbox = config.sandbox !== false;
    const host = this.isSandbox ? 'https://test.payu.in' : 'https://info.payu.in';
    this.paymentUrl = this.isSandbox ? 'https://test.payu.in/_payment' : 'https://secure.payu.in/_payment';
    this.postServiceUrl = `${host}/merchant/postservice.php?form=2`;
  }

  private get simulated() {
    return !this.key || !this.salt;
  }

  private sha512(s: string) {
    return createHash('sha512').update(s).digest('hex');
  }

  /** Calls a PayU post-service command. */
  private async command(command: string, var1: Record<string, unknown>) {
    const v = JSON.stringify(var1);
    const hash = this.sha512(`${this.key}|${command}|${v}|${this.salt}`);
    const body = new URLSearchParams({ key: this.key, command, var1: v, hash });
    const r = await axios.post(this.postServiceUrl, body.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    return r.data as Record<string, any>;
  }

  async createCustomer(input: CustomerInput): Promise<CustomerOutput> {
    // PayU has no separate customer object; the customer travels with each mandate/payment.
    return { providerId: input.externalId, raw: { name: input.name, phone: input.phone } };
  }

  /**
   * Starts a UPI AutoPay registration. Returns form fields for the hosted page; the
   * customer approves in their UPI app and PayU calls `notifyUrl` with the mandate id.
   */
  async createMandate(input: MandateInput): Promise<MandateOutput> {
    const txnid = `MND${Date.now()}`;
    if (this.simulated) {
      return { mandateId: `SIM_${txnid}`, authUrl: 'https://test.payu.in/mock-autopay', status: 'PENDING', raw: { simulated: true } };
    }
    const amount = (input.maxAmount / 100).toFixed(2);
    const productinfo = input.description || 'CollectFlow AutoPay';
    const firstname = input.customerId;
    const email = '';
    const siDetails = JSON.stringify({
      billingAmount: amount,
      billingCurrency: 'INR',
      billingCycle: input.frequency,
      billingInterval: 1,
      paymentStartDate: input.startDate,
      paymentEndDate: input.endDate,
      ...(input.irrevocable ? { revocable: false } : {}),
    });
    // Standard PayU payment hash: key|txnid|amount|productinfo|firstname|email|udf1..udf10|salt
    const hash = this.sha512(`${this.key}|${txnid}|${amount}|${productinfo}|${firstname}|${email}|||||||||||${this.salt}`);
    return {
      mandateId: txnid,
      authUrl: this.paymentUrl,
      status: 'PENDING',
      raw: {
        key: this.key, txnid, amount, productinfo, firstname, email, hash,
        api_version: 7, si: 1, si_details: siDetails, pg: 'UPI',
        surl: input.redirectUrl, furl: input.redirectUrl, notifyurl: input.notifyUrl,
      },
    };
  }

  async getMandateStatus(mandateId: string): Promise<MandateOutput> {
    if (this.simulated) return { mandateId, status: 'ACTIVE', raw: { simulated: true } };
    const data = await this.command('check_mandate_status', { authpayuid: mandateId });
    return { mandateId, status: String(data.status ?? 'UNKNOWN').toUpperCase(), raw: data };
  }

  async cancelMandate(mandateId: string): Promise<{ success: boolean }> {
    if (this.simulated) return { success: true };
    const data = await this.command('mandate_revoke', { authPayuId: mandateId });
    return { success: Number(data.status) === 1 };
  }

  /** NPCI requires a pre-debit notice at least 24h before every AutoPay debit. */
  async sendPreDebitNotification(input: PreDebitNotificationInput): Promise<{ success: boolean }> {
    if (this.simulated) return { success: true };
    const data = await this.command('pre_debit_SI', {
      authPayuId: input.mandateId,
      requestId: input.invoiceId,
      debitDate: input.debitDate,
      amount: (input.amount / 100).toFixed(2),
    });
    return { success: Number(data.status) === 1 };
  }

  async createPayment(input: PaymentInput): Promise<PaymentOutput> {
    // One-off payment link / checkout (used as fallback when AutoPay fails).
    if (this.simulated) {
      return { paymentId: `SIM_${input.orderId}`, status: 'PENDING', amount: input.amount, currency: input.currency, raw: { simulated: true } };
    }
    const amount = (input.amount / 100).toFixed(2);
    const hash = this.sha512(`${this.key}|${input.orderId}|${amount}|${input.description}||||||||||||${this.salt}`);
    return {
      paymentId: input.orderId, status: 'PENDING', amount: input.amount, currency: input.currency,
      raw: { action: this.paymentUrl, key: this.key, txnid: input.orderId, amount, productinfo: input.description, hash, surl: input.redirectUrl, furl: input.redirectUrl },
    };
  }

  /** Debits an EMI / rent / fee against an approved mandate (one attempt or retry). */
  async collectRecurringPayment(input: PaymentInput): Promise<PaymentOutput> {
    if (!input.mandateId) throw new Error('mandateId is required for a recurring debit');
    if (this.simulated) {
      return { paymentId: `SIM_${input.orderId}`, status: 'PENDING', amount: input.amount, currency: input.currency, raw: { simulated: true } };
    }
    const data = await this.command('si_transaction', {
      authpayuid: input.mandateId,
      amount: (input.amount / 100).toFixed(2),
      txnid: input.orderId,
      phone: '',
      email: '',
      udf2: '',
    });
    const s = String(data.status ?? '').toLowerCase();
    return {
      paymentId: String(data.payuId ?? data.txnid ?? input.orderId),
      status: s === 'success' ? 'SUCCESS' : s === 'failure' || s === 'failed' ? 'FAILED' : 'PENDING',
      amount: input.amount,
      currency: input.currency,
      raw: data,
    };
  }

  async getPaymentStatus(paymentId: string): Promise<PaymentOutput> {
    if (this.simulated) return { paymentId, status: 'SUCCESS', amount: 0, currency: 'INR', raw: { simulated: true } };
    const data = await this.command('verify_payment', { txnid: paymentId } as any);
    const tx = data.transaction_details?.[paymentId] ?? {};
    const s = String(tx.status ?? '').toLowerCase();
    return {
      paymentId,
      status: s === 'success' ? 'SUCCESS' : s === 'failure' ? 'FAILED' : s ? 'PENDING' : 'UNKNOWN',
      amount: Math.round(Number(tx.amt ?? 0) * 100),
      currency: 'INR',
      raw: data,
    };
  }

  async refundPayment(input: RefundInput): Promise<RefundOutput> {
    if (this.simulated) return { refundId: input.refundId, status: 'PENDING', raw: { simulated: true } };
    const data = await this.command('cancel_refund_transaction', {
      payuId: input.paymentId, tokenId: input.refundId, amount: (input.amount / 100).toFixed(2),
    } as any);
    return { refundId: input.refundId, status: Number(data.status) === 1 ? 'PENDING' : 'FAILED', raw: data };
  }

  /**
   * PayU signs callbacks with a reverse hash:
   * sha512(salt|status|udf10..udf1|email|firstname|productinfo|amount|txnid|key)
   */
  verifyWebhook(input: WebhookVerificationInput): boolean {
    const raw = typeof input.rawBody === 'string' ? input.rawBody : input.rawBody.toString('utf8');
    const p = Object.fromEntries(new URLSearchParams(raw)) as Record<string, string>;
    if (!p.hash) return false;
    const udfs = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((i) => p[`udf${i}`] ?? '').join('|');
    const base = `${input.secret}|${p.status}|${udfs}|${p.email ?? ''}|${p.firstname ?? ''}|${p.productinfo ?? ''}|${p.amount}|${p.txnid}|${p.key}`;
    const expected = this.sha512(p.additionalCharges ? `${p.additionalCharges}|${base}` : base);
    const a = Buffer.from(expected);
    const b = Buffer.from(p.hash.toLowerCase());
    return a.length === b.length && timingSafeEqual(a, b);
  }

  parseWebhookEvent(body: Record<string, unknown>): WebhookEvent {
    const status = String(body.status ?? body.mandate_status ?? 'unknown').toUpperCase();
    const isMandate = 'mandate_status' in body || 'authpayuid' in body;
    return {
      type: isMandate ? `mandate.${status.toLowerCase()}` : `payment.${status.toLowerCase()}`,
      entityId: String(body.authpayuid ?? body.mihpayid ?? body.txnid ?? ''),
      status,
      raw: body,
    };
  }
}
