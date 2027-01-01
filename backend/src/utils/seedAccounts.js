import Account from '../models/accounts/Account.js';
import ExpenseType from '../models/accounts/ExpenseType.js';
import { CHART_OF_ACCOUNTS } from './accountsEngine.js';

export const SEED_ASSET_CATEGORIES = [];
export const SEED_EXPENSE_CATEGORIES = [];
export const SEED_BANK_ACCOUNTS = [];
export const SYSTEM_EXPENSE_TYPES = ['Normal', 'Client', 'Employee'];

export const ensureSystemExpenseTypes = async () => {
  for (const name of SYSTEM_EXPENSE_TYPES) {
    await ExpenseType.updateOne(
      { name },
      { $setOnInsert: { name, names: [], branch: 'All Branches', status: 'Active', isSystem: true } },
      { upsert: true }
    );
  }
};

/**
 * Seed structural Chart of Accounts and default system Expense Types when missing.
 * No demo bank accounts, categories, expenses, EMIs, or sample ledger entries are seeded.
 */
export const seedAccountsData = async () => {
  try {
    if ((await Account.countDocuments()) === 0) {
      await Account.insertMany(CHART_OF_ACCOUNTS.map((a) => ({ ...a, active: true })));
      console.log(`[Seed] Seeded ${CHART_OF_ACCOUNTS.length} chart-of-accounts entries.`);
    }
    await ensureSystemExpenseTypes();
  } catch (error) {
    console.error('[Seed] Error seeding accounts data:', error.message);
  }
};
