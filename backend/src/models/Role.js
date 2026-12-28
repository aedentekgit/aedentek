import mongoose from 'mongoose';

const roleSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  slug: { type: String, required: true, unique: true, lowercase: true, index: true },
  key: { type: String, lowercase: true, trim: true, index: true },
  baseRole: { type: String, enum: ['Admin', 'Manager', 'Staff'], default: 'Staff' },
  isSystem: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true, index: true },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active', index: true },
  color: { type: String, enum: ['primary', 'cobalt', 'teal', 'amber', 'good', 'slate'], default: 'primary' },
  accessScope: { type: String, enum: ['global', 'branch'], default: 'global', index: true },
  branchIds: { type: [mongoose.Schema.Types.ObjectId], ref: 'Branch', default: [], index: true },
  allBranches: { type: Boolean, default: false, index: true },
  branches: { type: [String], default: ['All Branches'], index: true },
  branchUniversalAccess: { type: Boolean, default: true },
  hasFullAccess: { type: Boolean, default: false },
  permissionTokens: { type: [String], default: [] },
  access: { type: mongoose.Schema.Types.Mixed, default: {} },
  allowedPages: { type: [String], default: [] },
  allowedClientSections: {
    type: [String],
    default: ['General', 'Projects', 'Credentials', 'Social', 'Complaints', 'Invoices', 'Payments', 'Billing', 'Estimations', 'Pnl', 'Documents']
  },
  permissions: {
    workspace: {
      read: { type: Boolean, default: true },
      write: { type: Boolean, default: true },
      delete: { type: Boolean, default: false }
    },
    finance: {
      read: { type: Boolean, default: false },
      write: { type: Boolean, default: false },
      delete: { type: Boolean, default: false },
      settings: { type: Boolean, default: false }
    },
    accounts: {
      read: { type: Boolean, default: false },
      write: { type: Boolean, default: false },
      delete: { type: Boolean, default: false },
      reports: { type: Boolean, default: false }
    },
    hr: {
      read: { type: Boolean, default: false },
      write: { type: Boolean, default: false },
      delete: { type: Boolean, default: false },
      payroll: { type: Boolean, default: false },
      salary: { type: Boolean, default: false }
    },
    masters: {
      read: { type: Boolean, default: false },
      write: { type: Boolean, default: false },
      delete: { type: Boolean, default: false }
    },
    settings: {
      read: { type: Boolean, default: false },
      write: { type: Boolean, default: false },
      reset: { type: Boolean, default: false }
    },
    team: {
      read: { type: Boolean, default: false },
      write: { type: Boolean, default: false }
    }
  }
}, { timestamps: true });

roleSchema.pre('validate', async function (next) {
  if (this.name && !this.slug) {
    this.slug = String(this.name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }
  if (!this.key && this.name) {
    const base = String(this.name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '') || 'role';
    let candidate = base;
    let i = 2;
    while (await mongoose.models.Role.exists({ key: candidate, _id: { $ne: this._id } })) {
      candidate = `${base}${i}`;
      i += 1;
    }
    this.key = candidate;
  }
  // Keep status and isActive synchronized
  if (this.isModified('isActive') && !this.isModified('status')) {
    this.status = this.isActive ? 'Active' : 'Inactive';
  } else if (this.isModified('status') && !this.isModified('isActive')) {
    this.isActive = this.status !== 'Inactive';
  } else {
    this.isActive = this.status !== 'Inactive';
  }
  // Keep accessScope aligned with branches
  const brs = Array.isArray(this.branches) ? this.branches : [];
  if (!brs.length || brs.some((b) => /^all(\s+branches)?$/i.test(String(b || '')))) {
    this.accessScope = 'global';
  } else {
    this.accessScope = 'branch';
  }
  next();
});

roleSchema.pre('save', function (next) {
  const tokens = new Set(Array.isArray(this.permissionTokens) ? this.permissionTokens : []);
  if (this.hasFullAccess) {
    tokens.add('*');
  } else {
    tokens.delete('*');
  }
  this.permissionTokens = [...tokens];
  next();
});

export default mongoose.model('Role', roleSchema);
