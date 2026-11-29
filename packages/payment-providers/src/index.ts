export * from './types';
export * from './payu.adapter';

import { PaymentProvider } from './types';
import { PayUAdapter } from './payu.adapter';

/** CollectFlow uses a single payment gateway: PayU. */
export function createPaymentProvider(config: {
  merchantKey?: string;
  salt?: string;
  sandbox?: boolean;
}): PaymentProvider {
  return new PayUAdapter({
    merchantKey: config.merchantKey || '',
    salt: config.salt || '',
    sandbox: config.sandbox !== false,
  });
}
