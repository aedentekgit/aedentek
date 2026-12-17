import Account from '../models/accounts/Account.js';
import { CHART_OF_ACCOUNTS } from './accountsEngine.js';

export const SEED_ASSET_CATEGORIES = [];
export const SEED_EXPENSE_CATEGORIES = [];
export const SEED_BANK_ACCOUNTS = [];

/**
 * Seed structural Chart of Accounts only when the Account collection is empty.
 * No demo bank accounts, categories, expenses, EMIs, or sample ledger entries are seeded.
 */
export const seedAccountsData = async () => {
  try {
    if ((await Account.countDocuments()) === 0) {
      await Account.insertMany(CHART_OF_ACCOUNTS.map((a) => ({ ...a, active: true })));
      console.log(`[Seed] Seeded ${CHART_OF_ACCOUNTS.length} chart-of-accounts entries.`);
    }
  } catch (error) {
    console.error('[Seed] Error seeding accounts data:', error.message);
  }
};
