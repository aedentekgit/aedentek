import Propagation from '../models/Propagation.js';
import Invoice from '../models/Invoice.js';
import Client from '../models/Client.js';
import { SEED_CLIENTS } from '../controllers/clientController.js';

export const livePropagations = [];
export const liveInvoices = [];

export const seedFinanceData = async () => {
  try {
    if (livePropagations.length && (await Propagation.countDocuments()) === 0) {
      for (const p of livePropagations) {
        await Propagation.create(p);
      }
    }
    if (liveInvoices.length && (await Invoice.countDocuments()) === 0) {
      for (const inv of liveInvoices) {
        await Invoice.create(inv);
      }
    }
    if (SEED_CLIENTS.length && (await Client.countDocuments()) === 0) {
      await Client.insertMany(SEED_CLIENTS);
    }
  } catch (error) {
    console.error('[Seed] Error seeding finance data:', error.message);
  }
};
