import mongoose from 'mongoose';

const salarySnapshotSchema = new mongoose.Schema(
  {
    basic: { type: Number, default: 0 },
    hra: { type: Number, default: 0 },
    transportAllowance: { type: Number, default: 0 },
    telephoneAllowance: { type: Number, default: 0 },
    foodAllowance: { type: Number, default: 0 },
    specialAllowance: { type: Number, default: 0 },
    otherEarnings: { type: Number, default: 0 },
    otherDeductions: { type: Number, default: 0 }
  },
  { _id: false }
);

const salaryIncrementSchema = new mongoose.Schema(
  {
    staffRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
    staffId: { type: String, default: '', index: true },
    staffName: { type: String, default: '', trim: true },
    branch: { type: String, default: '', trim: true, index: true },

    mode: { type: String, enum: ['percentage', 'flat', 'components'], default: 'percentage' },
    targetComponent: { type: String, default: 'basic' },
    incrementPercent: { type: Number, default: 0 },
    incrementAmount: { type: Number, default: 0 },

    previousComponents: { type: salarySnapshotSchema, default: () => ({}) },
    previousGross: { type: Number, default: 0 },
    previousNet: { type: Number, default: 0 },

    newComponents: { type: salarySnapshotSchema, default: () => ({}) },
    newGross: { type: Number, default: 0 },
    newNet: { type: Number, default: 0 },

    effectiveDate: { type: String, required: true, index: true }, // YYYY-MM-DD
    reason: { type: String, default: '', trim: true, maxlength: 500 },

    appliedById: { type: String, default: '' },
    appliedByName: { type: String, default: '' }
  },
  { timestamps: true }
);

salaryIncrementSchema.index({ staffRef: 1, effectiveDate: -1, createdAt: -1 });

export default mongoose.models.SalaryIncrement ||
  mongoose.model('SalaryIncrement', salaryIncrementSchema);
