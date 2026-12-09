# PayU UPI AutoPay — setup

CollectFlow uses **one PayU account (Unicorn TechLabs)**. Customers approve UPI AutoPay on PayU's page;
debits run from the API; each successful debit is split with `payment_split` so PayU pays the business
directly and CollectFlow keeps 1% + 18% GST (1.18%). CollectFlow never holds the business's money.

## 1. Database (once, before deploying this API)

Run `packages/database/prisma/sql/2026-12-07_payu_autopay.sql` on the Supabase database
(SQL editor), or `npx prisma db push` from `packages/database`. It only adds columns/tables.

## 2. Render environment (dashboard only — never commit these)

| Key | Value |
| --- | --- |
| `PAYU_MERCHANT_KEY` | test key from the PayU dashboard |
| `PAYU_SALT` | test salt (v1) from the PayU dashboard |
| `PAYU_ENV` | `test` (switch to `production` only after PayU approves live AutoPay + split) |
| `PAYU_MANDATE_REG_AMOUNT` | `1.00` (amount charged when the customer approves; confirm with PayU) |
| `APP_URL` | the CollectFlow web address, e.g. `https://collectflow.unicorntechlabs.online` |

### Change or regenerate the PayU key and salt

Do this yourself; never paste the key or salt into chat, code, or a file.

1. **PayU dashboard** → make sure the **Test mode** switch is on (top of the page) → *Developers* (or
   *Settings*) → **API Keys** → *Regenerate*. Copy the **Key** (short, about 6–8 characters) and the
   **Salt v1** (long). Don't use the Client ID / Client Secret: those are for a different PayU API.
   Regenerating stops the old salt working at once, so AutoPay links fail until step 3 is done.
2. **Render** → `collectflow-api` service → **Environment** → *Edit*:
   - `PAYU_MERCHANT_KEY` = the Key
   - `PAYU_SALT` = the Salt v1
   - `PAYU_ENV` = `test` while using test keys (`production` only with live keys)
3. Press **Save, rebuild, and deploy** (plain *Save* does not restart the API, so the old key stays in use).
   Wait until the deploy shows **Live** (2–4 minutes).
4. **Check it**: open any pending AutoPay approval link (`<APP_URL>/api/payu/mandate/<token>`).
   - PayU's payment page opens → the key works.
   - "AutoPay is not available yet" → a variable is missing or the deploy hasn't finished.
   - PayU shows an error like *invalid key* or *hash mismatch* → the key and salt are from different
     modes (one test, one live) or were copied with a space; repeat steps 1–3.
5. In the PayU test page, pay with UPI ID **`anything@payu`** to approve the test mandate.

Test keys go with `PAYU_ENV=test`; live keys go with `PAYU_ENV=production`. Mixing them always fails.

## 3. PayU dashboard

- **Webhook URL** (payment success and failure): `<APP_URL>/api/payu/webhook`
  — today that is `https://collectflow-theta.vercel.app/api/payu/webhook`.
  In the dashboard: *Settings* → *Webhooks* → add it for **Successful payment** and **Failed payment**.
- Success and failure return pages need no dashboard setting: the API sends
  `<APP_URL>/api/payu/return` with every request.
- Ask PayU to enable on the account: **UPI AutoPay / recurring (SI)**, **split settlement (aggregator)**,
  and **irrevocable mandates** if lending businesses will use locked EMIs.
- For each business, PayU creates a **child merchant** (their bank account, KYC). Save the child key
  in `businesses.payuChildKey` for that business. Until it is set, debits still succeed and the split
  waits (`splitStatus = NOT_SET`); the runner retries it every 30 minutes.

## 4. Scheduler

Render's free plan sleeps, so call the runner from cron-job.org (every 30 minutes):

```
POST <API>/api/v1/payu/cron/run
Header: x-cron-secret: <CRON_SECRET>
```

It extends open-ended plans, sends pre-debit notices (48h ahead; 24h for daily plans), sends debits in
NPCI non-peak windows (due day 7 AM and 2 PM, next day 7 AM, day after 10 PM IST — 4 attempts max),
checks pending debits with `verify_payment`, and retries pending splits.

## How a payment flows

1. Business creates a plan with AutoPay → dashboard copies the approval link
   (`<APP_URL>/api/payu/mandate/<token>`) to send on WhatsApp.
2. Customer opens it → PayU hosted page → approves in their UPI app → PayU redirects to
   `/api/payu/return` → the API confirms with `verify_payment` and stores the mandate id (`mihpayid`).
3. Runner sends `pre_debit_SI`, then `si_transaction` on the due date → result via webhook or
   `verify_payment` → instalment marked PAID, transaction stored with the 1.18% fee → `payment_split`.

Every PayU callback is re-checked with `verify_payment`; the posted status is never trusted.

## Check in the PayU test environment before going live

These follow PayU's docs but could not be confirmed without the sandbox:
- the SI request hash (`…|udf5||||||si_details|salt`) and the `si_details` keys;
- `si_transaction` on UPI followed by `payment_split` on the resulting payu id;
- the registration amount PayU expects for UPI AutoPay.
