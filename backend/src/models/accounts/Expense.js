import mongoose from 'mongoose';
import { attachmentSubSchema } from './attachmentSchema.js';

const expenseSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  purpose: { type: String, default: '', trim: true },
  description: { type: String, default: '', trim: true },
  expenseType: {
    type: String,
    enum: ['Normal', 'Client', 'Employee'],
    default: 'Normal',
    index: true
  },
  clientId: { type: String, default: '', trim: true, index: true },
  clientName: { type: String, default: '', trim: true },
  staffId: { type: String, default: '', trim: true, index: true },
  staffName: { type: String, default: '', trim: true },
  staffRole: { type: String, default: '', trim: true },
  categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcctExpenseCategory', default: null, index: true },
  category: { type: String, required: true, index: true },
  amount: { type: Number, required: true, min: 0.01 },
  paymentMode: {
    type: String,
    enum: ['Cash', 'Bank Transfer', 'Cheque', 'Credit Card', 'UPI', ''],
    default: 'Cash'
  },
  branch: { type: String, default: 'All Branches', index: true },
  date: { type: String, required: true, index: true },
  color: { type: String, default: '', trim: true },
  notes: { type: String, default: '' },
  accountCode: { type: String, default: '5000' },
  attachments: { type: [attachmentSubSchema], default: [] }
}, { timestamps: true });

const AcctExpense = mongoose.model('AcctExpense', expenseSchema);

export const migrateExpenseTitleToName = async () => {
  const col = AcctExpense.collection;
  // Rename `title` -> `name` on any legacy documents that don't yet have `name`
  const renamed = await col.updateMany(
    { title: { $exists: true }, $or: [{ name: { $exists: false } }, { name: null }, { name: '' }] },
    { $rename: { title: 'name' } }
  );
  // Remove leftover `title` field on any documents that already have `name`
  const cleaned = await col.updateMany(
    { title: { $exists: true }, name: { $exists: true } },
    { $unset: { title: '' } }
  );
  if (renamed.modifiedCount || cleaned.modifiedCount) {
    console.log(`[Migration] AcctExpense title -> name: renamed=${renamed.modifiedCount}, cleaned=${cleaned.modifiedCount}`);
  }
};

export default AcctExpense;
