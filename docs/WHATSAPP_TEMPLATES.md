# WhatsApp templates for CollectFlow

Create these in **WhatsApp Manager → Message templates** (or your BSP's panel) before turning on WhatsApp.
They are generated from `apps/api/src/notifications/whatsapp/templates.ts`; if you change one there, change it here and re-submit.

For every template:

| Setting | Value |
|---|---|
| Category | **Utility** |
| Language | **English** (`en`) |
| Footer | `CollectFlow by Unicorn Techlabs` |
| Button | Call to action → **Visit website**, text `Check Payment Status` |
| Button URL type | **Dynamic**: `https://YOUR-DOMAIN/s/{{1}}` (sample: `https://YOUR-DOMAIN/s/AbCdEfGhIjKlMnOpQrStUv`) |

Replace YOUR-DOMAIN with the site's domain (the same value as `APP_URL` on the API). The button's {{1}} is the customer's status-link token, filled in by CollectFlow.

## `cf_pre_debit_notice`

Sent for: **PRE_DEBIT_NOTICE**

Body:

```text
Hello {{1}},

This is an advance notice of your UPI AutoPay debit.

Amount: Rs. {{2}}
Debit date: {{3}}
Towards: {{4}}
Reference ID: {{5}}

Please keep enough balance in your bank account linked to UPI. For any questions, please contact {{6}} directly.
```

Sample values: {{1}} = `Ravi Kumar`, {{2}} = `2,000`, {{3}} = `14 Oct 2026`, {{4}} = `Monthly EMI`, {{5}} = `INV-1042`, {{6}} = `Shree Finance`

## `cf_payment_success`

Sent for: **PAYMENT_SUCCESS**

Body:

```text
Hello {{1}},

We have received your payment of Rs. {{2}} on {{3}} for {{4}}.
Reference ID: {{5}}
Paid by: {{6}}

Thank you for paying on time.
```

Sample values: {{1}} = `Ravi Kumar`, {{2}} = `2,000`, {{3}} = `14 Oct 2026`, {{4}} = `Monthly EMI`, {{5}} = `INV-1042`, {{6}} = `UPI AutoPay`

## `cf_payment_failed`

Sent for: **PAYMENT_FAILED**

Body:

```text
Hello {{1}},

Your instalment of Rs. {{2}} due on {{3}} for {{4}} could not be collected.
Reference ID: {{5}}
Reason: {{6}}

Please add funds to your bank account. We will try again automatically and you will be informed before the next attempt.
```

Sample values: {{1}} = `Ravi Kumar`, {{2}} = `2,000`, {{3}} = `14 Oct 2026`, {{4}} = `Monthly EMI`, {{5}} = `INV-1042`, {{6}} = `Insufficient balance`

## `cf_retry_scheduled`

Sent for: **RETRY_SCHEDULED**

Body:

```text
Hello {{1}},

Your missed instalment of Rs. {{2}} (originally due on {{3}}, reference ID {{4}}) is now scheduled to be debited from your bank account linked to UPI on {{5}}.

Please keep enough balance from today until the debit is processed. For any questions, please contact {{6}} directly.
```

Sample values: {{1}} = `Ravi Kumar`, {{2}} = `2,000`, {{3}} = `14 Oct 2026`, {{4}} = `INV-1042`, {{5}} = `16 Oct 2026`, {{6}} = `Shree Finance`

## `cf_payment_overdue`

Sent for: **PAYMENT_OVERDUE**

Body:

```text
Hello {{1}},

Your instalment of Rs. {{2}} for {{3}}, due on {{4}}, is now overdue because the automatic debit did not go through.
Reference ID: {{5}}

Please pay from the status page below, or contact {{6}} to pay another way.
```

Sample values: {{1}} = `Ravi Kumar`, {{2}} = `2,000`, {{3}} = `Monthly EMI`, {{4}} = `14 Oct 2026`, {{5}} = `INV-1042`, {{6}} = `Shree Finance`

## `cf_mandate_active`

Sent for: **MANDATE_ACTIVE**

Body:

```text
Hello {{1}},

Your UPI AutoPay with {{2}} is now active.

Plan: {{3}}
Amount: Rs. {{4}}, {{5}}
First debit: {{6}}

You will get a notice before every debit.
```

Sample values: {{1}} = `Ravi Kumar`, {{2}} = `Shree Finance`, {{3}} = `Monthly EMI`, {{4}} = `2,000`, {{5}} = `every month`, {{6}} = `14 Oct 2026`

## `cf_mandate_paused`

Sent for: **MANDATE_PAUSED**

Body:

```text
Hello {{1}},

Your UPI AutoPay for {{2}} with {{3}} has been paused. Upcoming payments will not be collected automatically until it is resumed.

Please contact the business to resume AutoPay or to pay another way.
```

Sample values: {{1}} = `Ravi Kumar`, {{2}} = `Monthly EMI`, {{3}} = `Shree Finance`

## `cf_mandate_cancelled`

Sent for: **MANDATE_CANCELLED**

Body:

```text
Hello {{1}},

Your UPI AutoPay for {{2}} with {{3}} has been cancelled. Upcoming payments will not be collected automatically.

Please contact the business to set up AutoPay again or to pay another way.
```

Sample values: {{1}} = `Ravi Kumar`, {{2}} = `Monthly EMI`, {{3}} = `Shree Finance`

## `cf_status_link`

Sent for: **STATUS_LINK**

Body:

```text
Hello {{1}},

Here is the payment status of your plan {{2}} with {{3}}. Tap the button below to see paid, upcoming and overdue instalments.
```

Sample values: {{1}} = `Ravi Kumar`, {{2}} = `Monthly EMI`, {{3}} = `Shree Finance`

## After approval

Set these on the API (Render dashboard, never in code):

| Variable | Value |
|---|---|
| `WHATSAPP_PROVIDER` | `meta` |
| `WHATSAPP_TOKEN` | Permanent access token of a System User with whatsapp_business_messaging permission |
| `WHATSAPP_PHONE_NUMBER_ID` | From WhatsApp Manager → Phone numbers |
| `WHATSAPP_APP_SECRET` | Meta app → Settings → Basic → App secret (checks webhook signatures) |
| `WHATSAPP_VERIFY_TOKEN` | Any long random text; type the same text in the webhook settings |
| `APP_URL` | The website's address, e.g. `https://collectflow.vercel.app` |
| `CRON_SECRET` | Long random text (24+ chars) for the daily-notice trigger |

Webhook (Meta app → WhatsApp → Configuration): callback URL `https://<api-host>/api/v1/notifications/whatsapp/webhook`, subscribe to **messages**. This records delivered and read ticks in the customer's message log.

Daily notices (pre-debit and "retry scheduled") run at 10:00 IST. Free Render instances sleep, so also add a free scheduler (cron-job.org or GitHub Actions) that calls, every day at 10:00 IST:

```text
POST https://<api-host>/api/v1/notifications/cron/daily
Header: x-cron-secret: <CRON_SECRET>
```

Running it twice is safe: each instalment is messaged once.

## Cost

Meta charges per delivered template message (Utility rate for India). To keep costs low, each business can turn off individual messages in **Settings → WhatsApp messages**. "Payment failed" is sent at most once a day per instalment, not once per retry.
