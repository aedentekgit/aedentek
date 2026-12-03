import mongoose from 'mongoose';

const dealSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true, trim: true },
  contactId: { type: String, default: '' },
  companyId: { type: String, default: '' },
  value: { type: Number, required: true, default: 0 },
  stage: {
    type: String,
    enum: ['qualify', 'sample', 'proposal', 'negotiate', 'won', 'lost'],
    default: 'qualify',
    index: true
  },
  forecastCategory: {
    type: String,
    enum: ['', 'commit', 'best', 'pipe', 'omit'],
    default: ''
  },
  close: { type: String, default: '' },
  owner: { type: String, default: 'u1', index: true },
  line: { type: String, default: 'Terrazzo' },
  sqm: { type: Number, default: 0 },
  created: { type: String, default: '' },
  branch: { type: String, default: 'Bandra', index: true },
  tone: { type: String, default: 'cobalt' },
  team: { type: [String], default: [] },
  note: { type: String, default: '' }
}, { timestamps: true });

const touchpointSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  contactId: { type: String, required: true, index: true },
  kind: {
    type: String,
    enum: ['call', 'email', 'meeting', 'sample', 'visit', 'note'],
    default: 'note'
  },
  at: { type: String, default: '' },
  time: { type: String, default: '' },
  title: { type: String, required: true, trim: true },
  by: { type: String, default: 'u1' },
  dealId: { type: String, default: '' },
  branch: { type: String, default: 'Bandra', index: true }
}, { timestamps: true });

const workspaceProjectSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true },
  companyId: { type: String, default: '' },
  dealId: { type: String, default: '' },
  contactId: { type: String, default: '' },
  stage: {
    type: String,
    enum: ['spec', 'samples', 'ordered', 'delivery', 'installed'],
    default: 'spec',
    index: true
  },
  start: { type: String, default: '' },
  end: { type: String, default: '' },
  sqm: { type: Number, default: 0 },
  value: { type: Number, default: 0 },
  lines: { type: [String], default: [] },
  site: { type: String, default: '' },
  owner: { type: String, default: 'u7' },
  progress: { type: Number, default: 0 },
  branch: { type: String, default: 'Bandra', index: true },
  tone: { type: String, default: 'cobalt' }
}, { timestamps: true });

const inboxMessageSchema = new mongoose.Schema({
  from: { type: String, enum: ['me', 'them'], required: true },
  text: { type: String, required: true },
  at: { type: String, default: '' },
  time: { type: String, default: '' }
}, { _id: false });

const inboxThreadSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  contactId: { type: String, default: '' },
  channel: { type: String, enum: ['email', 'whatsapp'], default: 'email' },
  subject: { type: String, required: true, trim: true },
  unread: { type: Number, default: 0 },
  starred: { type: Boolean, default: false },
  archived: { type: Boolean, default: false },
  branch: { type: String, default: 'Bandra', index: true },
  messages: { type: [inboxMessageSchema], default: [] }
}, { timestamps: true });

const calendarTaskSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true, trim: true },
  due: { type: String, required: true, index: true },
  time: { type: String, default: '' },
  kind: {
    type: String,
    enum: ['call', 'email', 'meeting', 'visit', 'todo'],
    default: 'call'
  },
  owner: { type: String, default: 'u1', index: true },
  done: { type: Boolean, default: false },
  contactId: { type: String, default: '' },
  dealId: { type: String, default: '' },
  branch: { type: String, default: 'Bandra', index: true }
}, { timestamps: true });

const outreachStepSchema = new mongoose.Schema({
  day: { type: Number, required: true, default: 0 },
  kind: { type: String, enum: ['email', 'call', 'sample', 'linkedin'], default: 'email' },
  subject: { type: String, required: true, trim: true }
}, { _id: false });

const outreachSequenceSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true },
  audience: { type: String, required: true, trim: true },
  owner: { type: String, default: 'u1' },
  active: { type: Boolean, default: false },
  enrolled: { type: Number, default: 0 },
  replied: { type: Number, default: 0 },
  booked: { type: Number, default: 0 },
  branch: { type: String, default: 'Bandra', index: true },
  tone: { type: String, default: 'cobalt' },
  steps: { type: [outreachStepSchema], default: [] }
}, { timestamps: true });

const outreachTemplateSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true },
  category: { type: String, default: 'Intro' },
  subject: { type: String, required: true, trim: true },
  body: { type: String, required: true },
  uses: { type: Number, default: 0 },
  replyRate: { type: Number, default: 0 },
  updated: { type: String, default: '' },
  branch: { type: String, default: 'All Branches', index: true }
}, { timestamps: true });

const playbookSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true, trim: true },
  author: { type: String, default: '' },
  minutes: { type: Number, default: 5 },
  category: { type: String, default: 'Discovery' },
  progress: { type: Number, default: 0 },
  saved: { type: Boolean, default: false },
  tone: { type: String, default: 'cobalt' },
  summary: { type: String, default: '' },
  points: { type: [String], default: [] },
  branch: { type: String, default: 'All Branches', index: true }
}, { timestamps: true });

const supportTicketSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  subject: { type: String, required: true, trim: true },
  topic: { type: String, default: 'Getting started' },
  body: { type: String, required: true },
  at: { type: String, default: '' },
  status: { type: String, enum: ['open', 'answered', 'closed'], default: 'open' },
  createdBy: { type: String, default: '' },
  branch: { type: String, default: 'Bandra', index: true }
}, { timestamps: true });

const noticeSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  text: { type: String, required: true },
  at: { type: String, default: '' },
  time: { type: String, default: '' },
  read: { type: Boolean, default: false },
  route: { type: String, default: '/today' },
  kind: { type: String, enum: ['message', 'invoice', 'deal', 'task', 'system'], default: 'system' }
}, { timestamps: true });

const teamMemberSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true },
  role: { type: String, default: 'Account executive' },
  accessLevel: { type: String, default: 'Staff' },
  email: { type: String, required: true, trim: true, lowercase: true, index: true },
  region: { type: String, default: 'National' },
  branch: { type: String, default: 'Bandra', index: true },
  quota: { type: Number, default: 0 },
  tone: { type: String, default: 'cobalt' },
  status: { type: String, enum: ['online', 'away', 'off'], default: 'online' }
}, { timestamps: true });

const workspacePersonSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true },
  title: { type: String, default: '' },
  companyId: { type: String, default: '' },
  owner: { type: String, default: 'u1' },
  stage: { type: String, default: 'active' },
  health: { type: Number, default: 70 },
  lastContact: { type: String, default: '' },
  lastTime: { type: String, default: '' },
  tags: { type: [String], default: [] },
  tone: { type: String, default: 'cobalt' },
  since: { type: String, default: '' },
  email: { type: String, default: '' },
  phone: { type: String, default: '' },
  city: { type: String, default: '' },
  starred: { type: Boolean, default: false },
  birthday: { type: String, default: '' },
  note: { type: String, default: '' },
  branch: { type: String, default: 'Bandra', index: true }
}, { timestamps: true });

const workspaceCompanySchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true },
  kind: { type: String, default: 'Studio' },
  city: { type: String, default: '' },
  size: { type: String, default: '—' },
  site: { type: String, default: '' },
  branch: { type: String, default: 'Bandra', index: true },
  tone: { type: String, default: 'cobalt' }
}, { timestamps: true });

const commissionPayoutSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  userId: { type: String, required: true },
  period: { type: String, default: '' },
  amount: { type: Number, default: 0 },
  status: { type: String, enum: ['paid', 'scheduled'], default: 'scheduled' },
  on: { type: String, default: '' }
}, { timestamps: true });

const dashboardMetricSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  order: { type: Number, required: true, index: true },
  monthKey: { type: String, required: true },
  label: { type: String, required: true },
  wonHistorical: { type: Number, default: 0 },
  pipelineHistorical: { type: Number, default: 0 },
  targetRevenue: { type: Number, default: 0 },
  ytdPriorWon: { type: Number, default: 0 }
}, { timestamps: true });

const clean = (doc, ret) => {
  delete ret._id;
  delete ret.__v;
  delete ret.createdAt;
  delete ret.updatedAt;
  return ret;
};

for (const s of [
  dealSchema, touchpointSchema, workspaceProjectSchema, inboxThreadSchema,
  calendarTaskSchema, outreachSequenceSchema, outreachTemplateSchema,
  playbookSchema, supportTicketSchema, noticeSchema, teamMemberSchema,
  workspacePersonSchema, workspaceCompanySchema, commissionPayoutSchema,
  dashboardMetricSchema
]) {
  s.set('toJSON', { transform: clean });
  s.set('toObject', { transform: clean });
}

export const Deal = mongoose.models.Deal || mongoose.model('Deal', dealSchema);
export const Touchpoint = mongoose.models.Touchpoint || mongoose.model('Touchpoint', touchpointSchema);
export const WorkspaceProject = mongoose.models.WorkspaceProject || mongoose.model('WorkspaceProject', workspaceProjectSchema);
export const InboxThread = mongoose.models.InboxThread || mongoose.model('InboxThread', inboxThreadSchema);
export const CalendarTask = mongoose.models.CalendarTask || mongoose.model('CalendarTask', calendarTaskSchema);
export const OutreachSequence = mongoose.models.OutreachSequence || mongoose.model('OutreachSequence', outreachSequenceSchema);
export const OutreachTemplate = mongoose.models.OutreachTemplate || mongoose.model('OutreachTemplate', outreachTemplateSchema);
export const Playbook = mongoose.models.Playbook || mongoose.model('Playbook', playbookSchema);
export const SupportTicket = mongoose.models.SupportTicket || mongoose.model('SupportTicket', supportTicketSchema);
export const Notice = mongoose.models.Notice || mongoose.model('Notice', noticeSchema);
export const TeamMember = mongoose.models.TeamMember || mongoose.model('TeamMember', teamMemberSchema);
export const WorkspacePerson = mongoose.models.WorkspacePerson || mongoose.model('WorkspacePerson', workspacePersonSchema);
export const WorkspaceCompany = mongoose.models.WorkspaceCompany || mongoose.model('WorkspaceCompany', workspaceCompanySchema);
export const CommissionPayout = mongoose.models.CommissionPayout || mongoose.model('CommissionPayout', commissionPayoutSchema);
export const DashboardMonthlyMetric = mongoose.models.DashboardMonthlyMetric || mongoose.model('DashboardMonthlyMetric', dashboardMetricSchema);
