import mongoose from 'mongoose';

const expenseTypeSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  names: { type: [String], default: [] },
  branch: { type: String, default: 'All Branches', trim: true, index: true },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active', index: true },
  isSystem: { type: Boolean, default: false }
}, { timestamps: true });

const AcctExpenseType = mongoose.model('AcctExpenseType', expenseTypeSchema);

export default AcctExpenseType;
