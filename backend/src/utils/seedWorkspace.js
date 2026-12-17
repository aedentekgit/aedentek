import {
  Deal,
  Touchpoint,
  WorkspaceProject,
  InboxThread,
  CalendarTask,
  OutreachSequence,
  OutreachTemplate,
  Playbook,
  SupportTicket,
  Notice,
  TeamMember,
  WorkspacePerson,
  WorkspaceCompany,
  CommissionPayout,
  DashboardMonthlyMetric
} from '../models/Workspace.js';

export const SEED_TEAM_MEMBERS = [];
export const SEED_COMPANIES = [];
export const SEED_PEOPLE = [];
export const SEED_DEALS = [];
export const SEED_TASKS = [];
export const SEED_PROJECTS = [];
export const SEED_SEQUENCES = [];
export const SEED_TEMPLATES = [];
export const SEED_THREADS = [];
export const SEED_PLAYBOOKS = [];
export const SEED_NOTICES = [];
export const SEED_TICKETS = [];
export const SEED_PAYOUTS = [];
export const SEED_DASHBOARD_METRICS = [];

export const seedWorkspaceData = async ({ force = false } = {}) => {
  if (!force) return;
  const models = [
    TeamMember,
    WorkspaceCompany,
    WorkspacePerson,
    Deal,
    Touchpoint,
    CalendarTask,
    WorkspaceProject,
    CommissionPayout,
    OutreachSequence,
    OutreachTemplate,
    InboxThread,
    Playbook,
    Notice,
    SupportTicket,
    DashboardMonthlyMetric
  ];
  for (const Model of models) {
    await Model.deleteMany({});
  }
};
