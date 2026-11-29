import type { Frequency } from './engine';

export type Industry = 'LENDING' | 'RENT' | 'MESS' | 'EDUCATION' | 'SUBSCRIPTION';

export interface IndustryConfig {
  label: string;
  hint: string;
  /** What one payment is called: "EMI", "Rent", "Fee"… */
  due: string;
  /** Same word inside a sentence ("EMI", "fee") */
  dueLower: string;
  /** What a customer is called */
  customer: string;
  customers: string;
  /** Label for the customer reference field */
  ref: string;
  refPlaceholder: string;
  presets: string[];
  defaultFrequency: Frequency;
  /** Fixed number of payments (EMI, course fee) vs runs until cancelled (rent, gym) */
  defaultOpenEnded: boolean;
  /** Irrevocable mandates are only for lending / EMI collection (MCC 7322). */
  lockedMandate: boolean;
}

export const INDUSTRIES: Record<Industry, IndustryConfig> = {
  LENDING: {
    label: 'Loans & EMI',
    hint: 'Finance companies, mobile & electronics EMI',
    due: 'EMI',
    dueLower: 'EMI',
    customer: 'Borrower',
    customers: 'Borrowers',
    ref: 'Loan A/c no.',
    refPlaceholder: 'LN-1042',
    presets: ['Personal Loan EMI', 'Phone EMI', 'Gold Loan EMI', 'Two-wheeler EMI'],
    defaultFrequency: 'MONTHLY',
    defaultOpenEnded: false,
    lockedMandate: true,
  },
  RENT: {
    label: 'Rent & PG',
    hint: 'Room rent, PG, flats, shops, hotels (long stay)',
    due: 'Rent',
    dueLower: 'rent',
    customer: 'Tenant',
    customers: 'Tenants',
    ref: 'Room / Flat no.',
    refPlaceholder: 'A-204',
    presets: ['Monthly Rent', 'PG Rent', 'Maintenance', 'Parking'],
    defaultFrequency: 'MONTHLY',
    defaultOpenEnded: true,
    lockedMandate: false,
  },
  MESS: {
    label: 'Mess, Hostel & Tiffin',
    hint: 'Mess bills, hostel fees, tiffin services',
    due: 'Bill',
    dueLower: 'bill',
    customer: 'Member',
    customers: 'Members',
    ref: 'Room / Bed no.',
    refPlaceholder: 'R12-B',
    presets: ['Monthly Mess', 'Tiffin', 'Hostel Fee', 'Weekly Mess'],
    defaultFrequency: 'MONTHLY',
    defaultOpenEnded: true,
    lockedMandate: false,
  },
  EDUCATION: {
    label: 'School & Coaching',
    hint: 'Schools, tuition, coaching classes',
    due: 'Fee',
    dueLower: 'fee',
    customer: 'Student',
    customers: 'Students',
    ref: 'Roll no.',
    refPlaceholder: 'STU-09',
    presets: ['Monthly Tuition', 'Term Fee', 'Bus Fee', 'Exam Fee'],
    defaultFrequency: 'MONTHLY',
    defaultOpenEnded: false,
    lockedMandate: false,
  },
  SUBSCRIPTION: {
    label: 'Gym, Clubs & Subscriptions',
    hint: 'Gyms, clubs, memberships, any subscription',
    due: 'Subscription',
    dueLower: 'subscription',
    customer: 'Member',
    customers: 'Members',
    ref: 'Member ID',
    refPlaceholder: 'GYM-311',
    presets: ['Gym Membership', 'Club Fee', 'Monthly Box', 'Software Plan'],
    defaultFrequency: 'MONTHLY',
    defaultOpenEnded: true,
    lockedMandate: false,
  },
};

/** Sample data per business type (names, plan names, amounts). */
export const SAMPLE: Record<Industry, { business: string; refs: string[]; plans: { name: string; amount: number }[] }> = {
  LENDING: {
    business: 'Shree Finance',
    refs: ['LN-1001', 'LN-1002', 'LN-1003', 'LN-1004', 'LN-1005', 'LN-1006'],
    plans: [
      { name: 'Personal Loan EMI', amount: 4500 },
      { name: 'Phone EMI', amount: 2100 },
      { name: 'Gold Loan EMI', amount: 6200 },
      { name: 'Two-wheeler EMI', amount: 3300 },
      { name: 'Phone EMI', amount: 2400 },
      { name: 'Personal Loan EMI', amount: 5200 },
    ],
  },
  RENT: {
    business: 'Green Nest PG',
    refs: ['A-101', 'A-102', 'B-201', 'B-204', 'C-301', 'Shop-2'],
    plans: [
      { name: 'PG Rent', amount: 9000 },
      { name: 'PG Rent', amount: 8500 },
      { name: 'Monthly Rent', amount: 14000 },
      { name: 'Monthly Rent', amount: 12500 },
      { name: 'PG Rent', amount: 8000 },
      { name: 'Shop Rent', amount: 22000 },
    ],
  },
  MESS: {
    business: 'Annapurna Mess',
    refs: ['R1-A', 'R1-B', 'R2-A', 'R3-C', 'R4-A', 'R5-B'],
    plans: [
      { name: 'Monthly Mess', amount: 3200 },
      { name: 'Monthly Mess', amount: 3200 },
      { name: 'Tiffin', amount: 2600 },
      { name: 'Hostel Fee', amount: 6500 },
      { name: 'Monthly Mess', amount: 3200 },
      { name: 'Tiffin', amount: 2600 },
    ],
  },
  EDUCATION: {
    business: 'Sunrise Public School',
    refs: ['STU-081', 'STU-092', 'STU-114', 'STU-150', 'STU-188', 'STU-201'],
    plans: [
      { name: 'Monthly Tuition', amount: 3500 },
      { name: 'Bus & Lab Fee', amount: 4200 },
      { name: 'Monthly Tuition', amount: 3000 },
      { name: 'Activity Fee', amount: 2500 },
      { name: 'Monthly Tuition', amount: 3500 },
      { name: 'Monthly Tuition', amount: 3200 },
    ],
  },
  SUBSCRIPTION: {
    business: 'IronFit Gym',
    refs: ['GYM-301', 'GYM-302', 'GYM-303', 'GYM-304', 'GYM-305', 'GYM-306'],
    plans: [
      { name: 'Gym Membership', amount: 1800 },
      { name: 'Personal Training', amount: 4500 },
      { name: 'Gym Membership', amount: 1800 },
      { name: 'Couple Membership', amount: 3200 },
      { name: 'Gym Membership', amount: 1800 },
      { name: 'Gym Membership', amount: 1800 },
    ],
  },
};
