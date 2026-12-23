/**
 * WhatsApp utility templates for customer messages.
 *
 * Each template must be created and approved in WhatsApp Manager (Meta) or your BSP with exactly
 * this name, language, body text and button. docs/WHATSAPP_TEMPLATES.md has the copy-paste version
 * with sample values for the approval form. If you change a body here, re-submit it there too.
 *
 * Every template has one URL button. It is "Check Payment Status", {APP_URL}/s/{{1}}, where {{1}} is
 * the plan's status-link token, except for cf_mandate_request: "Approve AutoPay",
 * {APP_URL}/m/{{1}}, where {{1}} is the mandate's approval token.
 */
import type { NotificationEvent } from '@prisma/client';

export interface MessageContext {
  customerName: string;
  businessName: string;
  planName: string;
  amount: string; // already formatted, e.g. "2,000"
  dueDate?: string; // "14 Oct 2026"
  ref?: string;
  reason?: string;
  retryDate?: string;
  paidOn?: string;
  paidBy?: string; // "UPI AutoPay", "Cash", ...
  frequency?: string; // "every month"
  firstDebit?: string;
}

export interface WhatsAppTemplate {
  name: string;
  event: NotificationEvent;
  category: 'UTILITY';
  body: string;
  /** Values for {{1}}, {{2}}, ... in order */
  params: (c: MessageContext) => string[];
  /** Sample values Meta asks for when you submit the template */
  example: string[];
}

export const BUTTON_TEXT = 'Check Payment Status';
export const FOOTER_TEXT = 'CollectFlow by Unicorn Techlabs';

const v = (s: string | undefined, fallback = '-') => (s && s.trim() ? s.trim() : fallback);

export const TEMPLATES: WhatsAppTemplate[] = [
  {
    name: 'cf_mandate_request',
    event: 'MANDATE_REQUESTED',
    category: 'UTILITY',
    body:
      'Hello {{1}},\n\n{{2}} has asked you to set up UPI AutoPay for your plan.\n\nPlan: {{3}}\nAmount: Rs. {{4}}, {{5}}\nFirst debit: {{6}}\n\n' +
      'Tap the button below to check the details and approve it in your UPI app. If you do not recognise this request, please ignore this message.',
    params: (c) => [v(c.customerName, 'Customer'), v(c.businessName), v(c.planName), c.amount, v(c.frequency), v(c.firstDebit)],
    example: ['Ravi Kumar', 'Shree Finance', 'Monthly EMI', '2,000', 'every month', '14 Oct 2026'],
  },
  {
    name: 'cf_pre_debit_notice',
    event: 'PRE_DEBIT_NOTICE',
    category: 'UTILITY',
    body:
      'Hello {{1}},\n\nThis is an advance notice of your UPI AutoPay debit.\n\nAmount: Rs. {{2}}\nDebit date: {{3}}\nTowards: {{4}}\nReference ID: {{5}}\n\n' +
      'Please keep enough balance in your bank account linked to UPI. For any questions, please contact {{6}} directly.',
    params: (c) => [v(c.customerName, 'Customer'), c.amount, v(c.dueDate), v(c.planName), v(c.ref), v(c.businessName)],
    example: ['Ravi Kumar', '2,000', '14 Oct 2026', 'Monthly EMI', 'INV-1042', 'Shree Finance'],
  },
  {
    name: 'cf_payment_success',
    event: 'PAYMENT_SUCCESS',
    category: 'UTILITY',
    body:
      'Hello {{1}},\n\nWe have received your payment of Rs. {{2}} on {{3}} for {{4}}.\nReference ID: {{5}}\nPaid by: {{6}}\n\nThank you for paying on time.',
    params: (c) => [v(c.customerName, 'Customer'), c.amount, v(c.paidOn), v(c.planName), v(c.ref), v(c.paidBy)],
    example: ['Ravi Kumar', '2,000', '14 Oct 2026', 'Monthly EMI', 'INV-1042', 'UPI AutoPay'],
  },
  {
    name: 'cf_payment_failed',
    event: 'PAYMENT_FAILED',
    category: 'UTILITY',
    body:
      'Hello {{1}},\n\nYour instalment of Rs. {{2}} due on {{3}} for {{4}} could not be collected.\nReference ID: {{5}}\nReason: {{6}}\n\n' +
      'Please add funds to your bank account. We will try again automatically and you will be informed before the next attempt.',
    params: (c) => [v(c.customerName, 'Customer'), c.amount, v(c.dueDate), v(c.planName), v(c.ref), v(c.reason, 'Debit declined by bank')],
    example: ['Ravi Kumar', '2,000', '14 Oct 2026', 'Monthly EMI', 'INV-1042', 'Insufficient balance'],
  },
  {
    name: 'cf_retry_scheduled',
    event: 'RETRY_SCHEDULED',
    category: 'UTILITY',
    body:
      'Hello {{1}},\n\nYour missed instalment of Rs. {{2}} (originally due on {{3}}, reference ID {{4}}) is now scheduled to be debited ' +
      'from your bank account linked to UPI on {{5}}.\n\nPlease keep enough balance from today until the debit is processed. ' +
      'For any questions, please contact {{6}} directly.',
    params: (c) => [v(c.customerName, 'Customer'), c.amount, v(c.dueDate), v(c.ref), v(c.retryDate), v(c.businessName)],
    example: ['Ravi Kumar', '2,000', '14 Oct 2026', 'INV-1042', '16 Oct 2026', 'Shree Finance'],
  },
  {
    name: 'cf_payment_overdue',
    event: 'PAYMENT_OVERDUE',
    category: 'UTILITY',
    body:
      'Hello {{1}},\n\nYour instalment of Rs. {{2}} for {{3}}, due on {{4}}, is now overdue because the automatic debit did not go through.\n' +
      'Reference ID: {{5}}\n\nPlease pay from the status page below, or contact {{6}} to pay another way.',
    params: (c) => [v(c.customerName, 'Customer'), c.amount, v(c.planName), v(c.dueDate), v(c.ref), v(c.businessName)],
    example: ['Ravi Kumar', '2,000', 'Monthly EMI', '14 Oct 2026', 'INV-1042', 'Shree Finance'],
  },
  {
    name: 'cf_mandate_active',
    event: 'MANDATE_ACTIVE',
    category: 'UTILITY',
    body:
      'Hello {{1}},\n\nYour UPI AutoPay with {{2}} is now active.\n\nPlan: {{3}}\nAmount: Rs. {{4}}, {{5}}\nFirst debit: {{6}}\n\n' +
      'You will get a notice before every debit.',
    params: (c) => [v(c.customerName, 'Customer'), v(c.businessName), v(c.planName), c.amount, v(c.frequency), v(c.firstDebit)],
    example: ['Ravi Kumar', 'Shree Finance', 'Monthly EMI', '2,000', 'every month', '14 Oct 2026'],
  },
  {
    name: 'cf_mandate_paused',
    event: 'MANDATE_PAUSED',
    category: 'UTILITY',
    body:
      'Hello {{1}},\n\nYour UPI AutoPay for {{2}} with {{3}} has been paused. Upcoming payments will not be collected automatically until it is resumed.\n\n' +
      'Please contact the business to resume AutoPay or to pay another way.',
    params: (c) => [v(c.customerName, 'Customer'), v(c.planName), v(c.businessName)],
    example: ['Ravi Kumar', 'Monthly EMI', 'Shree Finance'],
  },
  {
    name: 'cf_mandate_cancelled',
    event: 'MANDATE_CANCELLED',
    category: 'UTILITY',
    body:
      'Hello {{1}},\n\nYour UPI AutoPay for {{2}} with {{3}} has been cancelled. Upcoming payments will not be collected automatically.\n\n' +
      'Please contact the business to set up AutoPay again or to pay another way.',
    params: (c) => [v(c.customerName, 'Customer'), v(c.planName), v(c.businessName)],
    example: ['Ravi Kumar', 'Monthly EMI', 'Shree Finance'],
  },
  {
    name: 'cf_status_link',
    event: 'STATUS_LINK',
    category: 'UTILITY',
    body:
      'Hello {{1}},\n\nHere is the payment status of your plan {{2}} with {{3}}. ' +
      'Tap the button below to see paid, upcoming and overdue instalments.',
    params: (c) => [v(c.customerName, 'Customer'), v(c.planName), v(c.businessName)],
    example: ['Ravi Kumar', 'Monthly EMI', 'Shree Finance'],
  },
];

export const templateFor = (event: NotificationEvent) => TEMPLATES.find((t) => t.event === event);

/** Fills {{n}} for logs and previews. */
export function renderBody(t: WhatsAppTemplate, params: string[]) {
  return t.body.replace(/\{\{(\d+)\}\}/g, (_, n) => params[Number(n) - 1] ?? '');
}
