import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mapFinanceIncomeCategory,
  mergeFinanceExpensesIntoExpenses,
  mergeFinanceIncomeIntoDonations,
} from './financeAdminSync.ts';
import type { Donation, Expense } from '../types/gracehub.ts';

test('mergeFinanceIncomeIntoDonations includes posted income live and excludes reversed/duplicates', () => {
  const existing: Donation[] = [
    {
      id: 'don-1',
      donorName: 'Ama Mensah',
      category: 'Tithes',
      paymentMethod: 'Mobile Money',
      amount: 100,
      currency: 'GHS',
      referenceNo: 'NZ-INC-2027-100001',
      date: '2027-01-01',
      createdAt: '2027-01-01T10:00:00.000Z',
      verificationStatus: 'Verified',
    },
  ];

  const merged = mergeFinanceIncomeIntoDonations(existing, [
    {
      id: '111',
      reference_no: 'NZ-INC-2027-100001', // duplicate ref — must NOT double-count
      contributor_name: 'Ama Mensah',
      category: 'Tithes',
      payment_method: 'Mobile Money',
      amount_pesewas: 10000,
      transaction_date: '2027-01-01',
      status: 'Posted',
      created_at: '2027-01-01T10:00:00.000Z',
    },
    {
      id: '222',
      reference_no: 'NZ-INC-2027-100002',
      contributor_name: 'Kwame Boateng',
      category: 'Building Project',
      payment_method: 'Bank Transfer',
      amount_pesewas: 55050,
      transaction_date: '2027-01-02',
      status: 'Posted',
      created_by: 'Finance Officer',
      created_at: '2027-01-02T09:00:00.000Z',
    },
    {
      id: '333',
      reference_no: 'NZ-INC-2027-100003',
      contributor_name: 'Reversed Entry',
      category: 'Offerings',
      payment_method: 'Cash',
      amount_pesewas: 20000,
      transaction_date: '2027-01-02',
      status: 'Reversed',
      created_at: '2027-01-02T11:00:00.000Z',
    },
    {
      id: '444',
      reference_no: 'NZ-INC-2027-100004',
      legacy_donation_id: 'don-1', // linked legacy donation — must NOT double-count
      contributor_name: 'Ama Mensah',
      category: 'Tithes',
      payment_method: 'Mobile Money',
      amount_pesewas: 10000,
      transaction_date: '2027-01-01',
      status: 'Posted',
      created_at: '2027-01-01T10:05:00.000Z',
    },
  ]);

  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'fin-inc-222');
  assert.equal(merged[0].amount, 550.5);
  assert.equal(merged[0].category, 'Building Fund');
  assert.equal(merged[0].verificationStatus, 'Verified');
  assert.equal(merged[0].verifiedBy, 'Finance Officer');
  assert.equal(mapFinanceIncomeCategory('Donations'), 'General Donations');
  assert.equal(mapFinanceIncomeCategory('Pledges Received'), 'Special Projects');
});

test('mergeFinanceExpensesIntoExpenses includes only Paid expenses and deduplicates by ref', () => {
  const existing: Expense[] = [
    {
      id: 'exp-1',
      title: 'Electricity',
      category: 'Utilities',
      amount: 300,
      paymentMethod: 'Bank Transfer',
      date: '2027-01-01',
      referenceNo: 'NZ-EXP-2027-0001',
      approvedBy: 'Admin',
      createdAt: '2027-01-01T08:00:00.000Z',
    },
  ];

  const merged = mergeFinanceExpensesIntoExpenses(existing, [
    {
      id: 'e1',
      reference_no: 'NZ-EXP-2027-0001',
      title: 'Electricity',
      category: 'Utilities',
      amount_pesewas: 30000,
      status: 'Paid',
      created_at: '2027-01-01T08:00:00.000Z',
    },
    {
      id: 'e2',
      reference_no: 'NZ-EXP-2027-0002',
      title: 'Pending Sound Repair',
      category: 'Maintenance',
      amount_pesewas: 45000,
      status: 'Pending Approval',
      created_at: '2027-01-02T08:00:00.000Z',
    },
    {
      id: 'e3',
      reference_no: 'NZ-EXP-2027-0003',
      title: 'Fuel',
      category: 'Transport & Logistics',
      payee_name: 'Shell Station',
      payment_method: 'Cash',
      amount_pesewas: 25000,
      paid_at: '2027-01-02T14:00:00.000Z',
      status: 'Paid',
      final_approved_by_name: 'Finance Manager',
      created_at: '2027-01-02T10:00:00.000Z',
    },
  ]);

  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'fin-exp-e3');
  assert.equal(merged[0].amount, 250);
  assert.equal(merged[0].date, '2027-01-02');
  assert.equal(merged[0].approvedBy, 'Finance Manager');
});
