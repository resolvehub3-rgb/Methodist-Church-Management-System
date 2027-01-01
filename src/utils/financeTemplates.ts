import type { FinanceAccount, FinanceFund } from '../types/finance';

/** Structural Chart of Accounts metadata template (ZERO financial balances or transactions). */
export const DEFAULT_COA_TEMPLATE: Array<{
  code: string;
  name: string;
  accountType: FinanceAccount['accountType'];
  subType: string;
  description: string;
}> = [
  { code: '1010', name: 'Cash on Hand', accountType: 'Asset', subType: 'Current Asset', description: 'Main church cash float and undeposited cash' },
  { code: '1020', name: 'Petty Cash', accountType: 'Asset', subType: 'Current Asset', description: 'Small operational petty cash imprest' },
  { code: '1110', name: 'Bank Operating Account', accountType: 'Asset', subType: 'Current Asset', description: 'Primary church bank account' },
  { code: '1120', name: 'Mobile Money Wallet', accountType: 'Asset', subType: 'Current Asset', description: 'Church mobile money collection account' },
  { code: '1210', name: 'Accounts Receivable', accountType: 'Asset', subType: 'Current Asset', description: 'Confirmed receivables owed to the church' },
  { code: '2010', name: 'Accounts Payable', accountType: 'Liability', subType: 'Current Liability', description: 'Approved unpaid supplier obligations' },
  { code: '3010', name: 'General Fund Equity', accountType: 'Equity', subType: 'Net Assets', description: 'Unrestricted accumulated church reserves' },
  { code: '3020', name: 'Restricted Fund Reserves', accountType: 'Equity', subType: 'Net Assets', description: 'Restricted and designated project reserves' },
  { code: '4010', name: 'Tithes Income', accountType: 'Income', subType: 'Contributions', description: 'Member tithes posted to ledger' },
  { code: '4020', name: 'Offerings Income', accountType: 'Income', subType: 'Contributions', description: 'Sunday and service offerings' },
  { code: '4030', name: 'Donations Income', accountType: 'Income', subType: 'Contributions', description: 'General and special donations' },
  { code: '4040', name: 'Pledges Received', accountType: 'Income', subType: 'Contributions', description: 'Actual cash/bank payments received on pledges' },
  { code: '4050', name: 'Welfare Contributions', accountType: 'Income', subType: 'Designated', description: 'Welfare and benevolence inflows' },
  { code: '4060', name: 'Fundraising Income', accountType: 'Income', subType: 'Events', description: 'Approved fundraising proceeds' },
  { code: '4070', name: 'Building Project Income', accountType: 'Income', subType: 'Designated', description: 'Building fund and sanctuary contributions' },
  { code: '4090', name: 'Other Income', accountType: 'Income', subType: 'Other', description: 'Miscellaneous church receipts' },
  { code: '5010', name: 'Department Expenses', accountType: 'Expense', subType: 'Programs', description: 'Departmental operational spending' },
  { code: '5020', name: 'Ministry Expenses', accountType: 'Expense', subType: 'Programs', description: 'Fellowship and ministry activities' },
  { code: '5030', name: 'Project Expenses', accountType: 'Expense', subType: 'Capital & Projects', description: 'Capital and church project disbursements' },
  { code: '5040', name: 'Administration Expenses', accountType: 'Expense', subType: 'Operations', description: 'Office, printing, and administration' },
  { code: '5050', name: 'Utilities Expense', accountType: 'Expense', subType: 'Operations', description: 'Electricity, water, internet, and telecom' },
  { code: '5060', name: 'Maintenance & Repairs', accountType: 'Expense', subType: 'Operations', description: 'Building, equipment, and generator upkeep' },
  { code: '5070', name: 'Welfare & Benevolence', accountType: 'Expense', subType: 'Care', description: 'Direct member welfare support' },
  { code: '5080', name: 'Salaries & Allowances', accountType: 'Expense', subType: 'Personnel', description: 'Staff and pastoral allowances' },
  { code: '5090', name: 'Transport & Logistics', accountType: 'Expense', subType: 'Operations', description: 'Fuel, travel, and event logistics' },
  { code: '5190', name: 'Other Operating Expenses', accountType: 'Expense', subType: 'Other', description: 'Bank charges and miscellaneous costs' },
];

export const DEFAULT_FUND_TEMPLATE: Array<{
  code: string;
  name: string;
  fundType: FinanceFund['fundType'];
  isRestricted: boolean;
  description: string;
}> = [
  { code: 'F-GEN', name: 'General Fund', fundType: 'General', isRestricted: false, description: 'Unrestricted day-to-day church ministry and operations' },
  { code: 'F-BLD', name: 'Building Fund', fundType: 'Building', isRestricted: true, description: 'Restricted to building construction, renovation, and maintenance' },
  { code: 'F-WEL', name: 'Welfare Fund', fundType: 'Welfare', isRestricted: true, description: 'Restricted to member welfare and benevolence support' },
  { code: 'F-PRJ', name: 'Special Projects Fund', fundType: 'Project', isRestricted: true, description: 'Restricted to approved church project budgets' },
];
