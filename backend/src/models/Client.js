import mongoose from 'mongoose';
import { encryptSecret, decryptSecret, isEncrypted } from '../utils/secretBox.js';

const contactSubSchema = new mongoose.Schema({
  id: { type: String, default: () => `contact-${Date.now()}-${Math.random().toString(36).substr(2, 4)}` },
  clientId: { type: String },
  name: { type: String, required: true },
  role: { type: String, default: '' },
  email: { type: String, required: true },
  phone: { type: String },
  isPrimary: { type: Boolean, default: false }
}, { _id: false });

const websiteSubSchema = new mongoose.Schema({
  id: { type: String, default: () => `web-${Date.now()}-${Math.random().toString(36).substr(2, 4)}` },
  clientId: { type: String },
  domain: { type: String, required: true },
  status: { type: String, default: '' }, // Live | Staging | Development | Maintenance
  hostingProvider: { type: String, default: '' },
  sslExpiry: { type: String },
  domainExpiry: { type: String },
  hostingExpiry: { type: String }
}, { _id: false });

const socialSubSchema = new mongoose.Schema({
  id: { type: String, default: () => `soc-${Date.now()}-${Math.random().toString(36).substr(2, 4)}` },
  clientId: { type: String },
  key: { type: String, default: '' },
  name: { type: String, required: true },
  handle: { type: String, default: '' },
  desc: { type: String, default: '' },
  status: { type: String, default: '' }, // Active | Connected | Verified
  kind: { type: String, default: '' }, // good | info | warn
  href: { type: String, default: '' },
  cta: { type: String, default: '' },
  icon: { type: String, default: '' },
  tone: { type: String, default: '' } // blue | ink | violet | amber | green
}, { _id: false });

const credentialSubSchema = new mongoose.Schema({
  id: { type: String, default: () => `cred-${Date.now()}-${Math.random().toString(36).substr(2, 4)}` },
  clientId: { type: String },
  serviceTypeId: { type: mongoose.Schema.Types.ObjectId, ref: 'ServiceType', default: null },
  type: { type: String, default: '' }, // AWS Cloud | GitHub | Vercel | MySQL | cPanel | API Key
  label: { type: String, default: '' },
  loginUrl: { type: String },
  username: { type: String, required: true },
  // Encrypted at rest (AES-256-GCM); the getter returns plaintext to the API layer.
  password: { type: String, required: true, set: encryptSecret, get: decryptSecret },
  notes: { type: String }
}, { _id: false, toJSON: { getters: true }, toObject: { getters: true } });

const projectStageEntrySchema = new mongoose.Schema({
  id: { type: String },
  stageId: { type: String }, // ProjectStage _id (master)
  name: { type: String, required: true },
  order: { type: Number, default: 0 },
  status: { type: String, default: 'Pending' }, // Pending | In Progress | Completed
  startDate: { type: String, default: '' },
  dueDate: { type: String, default: '' },
  completedDate: { type: String, default: '' },
  notes: { type: String, default: '' }
}, { _id: false });

const projectSubSchema = new mongoose.Schema({
  id: { type: String, default: () => `proj-${Date.now()}-${Math.random().toString(36).substr(2, 4)}` },
  clientId: { type: String },
  title: { type: String, required: true },
  contractValue: { type: Number, default: 0 },
  milestonesCompleted: { type: Number, default: 0 },
  totalMilestones: { type: Number, default: 1 },
  progress: { type: Number, default: 0 },
  targetDate: { type: String },
  leadEngineerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  leadEngineer: { type: String, default: '' },
  description: { type: String, default: '' },
  startDate: { type: String, default: '' },
  status: { type: String, default: '' }, // Planning | In Progress | On Hold | Completed
  websiteId: { type: String, default: '' },
  domain: { type: String, default: '' },
  stages: { type: [projectStageEntrySchema], default: [] } // completion timeline picked per project
}, { _id: false });

const invoiceRefSubSchema = new mongoose.Schema({
  id: { type: String, default: () => `inv-${Date.now()}-${Math.random().toString(36).substr(2, 4)}` },
  invoiceNumber: { type: String, required: true },
  projectId: { type: String, default: '' },
  issueDate: { type: String },
  dueDate: { type: String },
  subtotal: { type: Number, default: 0 },
  taxAmount: { type: Number, default: 0 },
  totalAmount: { type: Number, default: 0 },
  status: { type: String, default: 'Sent' }, // Draft | Sent | Partially Paid | Paid | Overdue
  taxMode: { type: String, default: 'B2B Registered' } // B2B Registered | B2C Retail | Export LUT
}, { _id: false });

const paymentSubSchema = new mongoose.Schema({
  id: { type: String, default: () => `pay-${Date.now()}-${Math.random().toString(36).substr(2, 4)}` },
  receiptId: { type: String, required: true },
  paymentDate: { type: String },
  amount: { type: Number, required: true },
  paymentChannel: { type: String, default: '' },
  bankReference: { type: String }
}, { _id: false });

const ticketSubSchema = new mongoose.Schema({
  id: { type: String, default: () => `tkt-${Date.now()}-${Math.random().toString(36).substr(2, 4)}` },
  ticketId: { type: String, required: true },
  subject: { type: String, required: true },
  priority: { type: String, default: 'Medium' }, // Urgent | High | Medium | Low
  status: { type: String, default: 'Open' }, // Open | In Progress | Resolved | Closed
  assignedEngineer: { type: String, default: '' },
  createdAt: { type: String }
}, { _id: false });

const documentSubSchema = new mongoose.Schema({
  id: { type: String, default: () => `doc-${Date.now()}-${Math.random().toString(36).substr(2, 4)}` },
  name: { type: String, required: true },
  type: { type: String, default: 'PDF' }, // PDF | DOCX | ZIP
  size: { type: String, default: '1.2 MB' },
  uploadedAt: { type: String },
  url: { type: String, default: '#' },
  category: { type: String, default: 'MSA' }, // MSA | SOW | NDA | LOU | Other
  startDate: { type: String, default: '' },
  endDate: { type: String, default: '' },
  notes: { type: String, default: '' },
  fileName: { type: String, default: '' },
  data: { type: String, default: '' } // base64 data URL of the uploaded file
}, { _id: false });

const agreementDocSchema = new mongoose.Schema({
  name: { type: String, default: '' },
  type: { type: String, default: '' },
  size: { type: String, default: '' },
  uploadedAt: { type: String, default: '' },
  data: { type: String, default: '' }
}, { _id: false });

const timelineSubSchema = new mongoose.Schema({
  id: { type: String, default: () => `act-${Date.now()}-${Math.random().toString(36).substr(2, 4)}` },
  title: { type: String, required: true },
  description: { type: String },
  timestamp: { type: String },
  operator: { type: String, default: 'System' },
  icon: { type: String, default: 'activity' }
}, { _id: false });

const complianceSubSchema = new mongoose.Schema({
  gstinValid: { type: Boolean, default: false },
  stateCode: { type: String, default: '' },
  taxRegime: { type: String, default: '' },
  lutReference: { type: String, default: '' },
  tdsRate: { type: String, default: '' },
  itcEligible: { type: Boolean, default: false }
}, { _id: false });

const billingRowSchema = new mongoose.Schema({
  id: { type: String },
  month: { type: String }, // YYYY-MM
  dueDate: { type: String, default: '' },
  baseAmount: { type: Number, default: 0 },
  gstAmount: { type: Number, default: 0 },
  totalAmount: { type: Number, default: 0 },
  status: { type: String, default: 'Pending' }, // Pending | Paid
  paidDate: { type: String, default: '' },
  notes: { type: String, default: '' },
  manual: { type: Boolean, default: false }
}, { _id: false });

const billingSettingsSchema = new mongoose.Schema({
  amount: { type: Number, default: 0 },
  gstMode: { type: String, default: '' }, // Without GST | With GST
  gstRate: { type: Number, default: null }
}, { _id: false });

const projectEstimationSubSchema = new mongoose.Schema({
  id: { type: String, default: () => `est-${Date.now()}-${Math.random().toString(36).substr(2, 4)}` },
  projectId: { type: String, required: true },
  projectTitle: { type: String, default: '' },
  estimatedCost: { type: Number, default: 0 },
  gstMode: { type: String, default: 'Without GST' }, // Without GST | With GST
  gstRate: { type: Number, default: 0 },
  gstAmount: { type: Number, default: 0 },
  totalEstimation: { type: Number, default: 0 },
  notes: { type: String, default: '' },
  updatedAt: { type: String, default: '' }
}, { _id: false });

const complaintImageSchema = new mongoose.Schema({
  id: { type: String, default: () => `cimg-${Date.now()}-${Math.random().toString(36).substr(2, 4)}` },
  name: { type: String, default: '' },
  type: { type: String, default: '' },
  size: { type: String, default: '' },
  data: { type: String, required: true }
}, { _id: false });

const complaintSubSchema = new mongoose.Schema({
  id: { type: String, default: () => `cmp-${Date.now()}-${Math.random().toString(36).substr(2, 4)}` },
  complaintNo: { type: String, required: true },
  projectId: { type: String, required: true },
  projectTitle: { type: String, default: '' },
  subject: { type: String, required: true },
  images: { type: [complaintImageSchema], default: [] },
  priority: { type: String, default: 'Medium' }, // Urgent | High | Medium | Low
  status: { type: String, default: 'Open' }, // Open | In Progress | Resolved | Closed
  assignedStaffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
  assignedTo: { type: String, default: '' },
  reportedDate: { type: String, default: '' },
  resolvedDate: { type: String, default: '' },
  resolutionNotes: { type: String, default: '' }
}, { _id: false });

const clientSchema = new mongoose.Schema({
  clientId: { type: String, unique: true, index: true }, // e.g. client-1730528400000 or custom ID
  name: { type: String, required: true }, // Primary Contact Person
  company: { type: String, required: true, index: true }, // Corporate Business Name
  email: { type: String, required: true }, // Official Corporate Email
  phone: { type: String, required: true }, // Primary Contact Phone
  category: { type: String, default: '' }, // Enterprise | Startup | SMB
  branch: { type: String, default: '', index: true },
  status: { type: String, default: 'Active' }, // Active | Pending | Inactive
  industry: { type: String, default: '' },
  accountManager: { type: String, default: '' },
  createdBy: { type: String, default: '' },
  gstNumber: { type: String, default: '' },
  panNumber: { type: String, default: '' },
  address: { type: String, default: '' },
  city: { type: String, default: '' },
  website: { type: String, default: '' },
  logo: { type: String, default: '' },
  notes: { type: String, default: '' },
  agreementFrom: { type: String, default: '' },
  agreementTo: { type: String, default: '' },
  agreementDocument: { type: agreementDocSchema, default: () => ({}) },
  monthlyBilling: { type: billingSettingsSchema, default: () => ({}) },
  monthlySchedule: { type: [billingRowSchema], default: [] },
  createdDate: { type: Date, default: Date.now },

  // 12 Sub-Module Embedded Datasets (guaranteed array form collections)
  contacts: { type: [contactSubSchema], default: [] },
  websites: { type: [websiteSubSchema], default: [] },
  social: { type: [socialSubSchema], default: [] },
  credentials: { type: [credentialSubSchema], default: [] },
  projects: { type: [projectSubSchema], default: [] },
  projectEstimations: { type: [projectEstimationSubSchema], default: [] },
  complaints: { type: [complaintSubSchema], default: [] },
  invoices: { type: [invoiceRefSubSchema], default: [] },
  payments: { type: [paymentSubSchema], default: [] },
  tickets: { type: [ticketSubSchema], default: [] },
  documents: { type: [documentSubSchema], default: [] },
  timeline: { type: [timelineSubSchema], default: [] },
  monthlySchedule: { type: [billingRowSchema], default: [] },
  compliance: { type: complianceSubSchema, default: () => ({}) },

  // Live Financial Summary
  financialSummary: {
    totalBilled: { type: Number, default: 0 },
    totalPaid: { type: Number, default: 0 },
    totalOutstanding: { type: Number, default: 0 }
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true, getters: true },
  toObject: { virtuals: true, getters: true }
});

// Auto-recalculate financial telemetry before saving
clientSchema.pre('save', function(next) {
  if (this.invoices && this.invoices.length > 0) {
    this.financialSummary.totalBilled = this.invoices.reduce((sum, inv) => sum + (inv.totalAmount || 0), 0);
  }
  if (this.payments && this.payments.length > 0) {
    this.financialSummary.totalPaid = this.payments.reduce((sum, pay) => sum + (pay.amount || 0), 0);
  }
  this.financialSummary.totalOutstanding = Math.max(0, (this.financialSummary.totalBilled || 0) - (this.financialSummary.totalPaid || 0));
  next();
});

const Client = mongoose.model('Client', clientSchema);

/**
 * One-time, idempotent migration: encrypt any credential passwords still stored in plaintext.
 * Works on the raw collection so getters/setters cannot double-process values.
 */
export const encryptLegacyClientCredentials = async () => {
  let updated = 0;
  const cursor = Client.collection.find({ 'credentials.password': { $exists: true } }, { projection: { credentials: 1 } });
  for await (const doc of cursor) {
    const creds = Array.isArray(doc.credentials) ? doc.credentials : [];
    if (!creds.some((c) => c && c.password && !isEncrypted(c.password))) continue;
    const next = creds.map((c) => (c && c.password && !isEncrypted(c.password) ? { ...c, password: encryptSecret(c.password) } : c));
    await Client.collection.updateOne({ _id: doc._id }, { $set: { credentials: next } });
    updated += 1;
  }
  if (updated) console.log(`[Security] Encrypted plaintext credentials on ${updated} client record(s)`);
  return updated;
};

export default Client;

