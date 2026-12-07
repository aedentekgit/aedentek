/**
 * Controls whether startup seeders populate demo/sample business records
 * (clients, invoices, staff, expenses, deals, categories, etc.).
 * Core structural setup (Admin login, Roles, Branches, Chart of Accounts) always seeds.
 *
 * Automated test suites run with NODE_ENV=test; live runtime stays clean unless
 * SEED_DEMO_DATA=true is explicitly set.
 */
export const demoSeedEnabled = () => {
  if (process.env.NODE_ENV === 'test') return true;
  const flag = String(process.env.SEED_DEMO_DATA ?? '').trim().toLowerCase();
  return flag === 'true' || flag === '1' || flag === 'yes';
};
