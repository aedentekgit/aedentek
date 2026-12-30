import mongoose from 'mongoose';
import Client from '../models/Client.js';
import ProjectStage from '../models/ProjectStage.js';
import Staff from '../models/Staff.js';
import Invoice from '../models/Invoice.js';
import Expense from '../models/accounts/Expense.js';
import SalesInvoice from '../models/accounts/SalesInvoice.js';
import { paginateArray } from '../middleware/paginate.js';
import { addMonths } from '../utils/emiEngine.js';
import { clientSectionAllowed } from '../middleware/rbac.js';
import { branchScopeMongoFilter, canUserAccessBranch } from '../utils/branchHelper.js';
import { escapeRegex, qstr } from '../middleware/sanitize.js';

const findClient = (id) => Client.findOne({
  $or: [{ clientId: id }, ...(String(id).match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])]
});
const now = () => new Date().toISOString().replace('T', ' ').slice(0, 16);
const bad = (res, message, status = 400) => res.status(status).json({ success: false, message });
const log = (client, title, description, icon, operator) =>
  client.timeline.unshift({ id: `act-${Date.now()}-${Math.floor(Math.random() * 1000)}`, title, description, timestamp: now(), operator: operator || 'Account Manager', icon });

// ---------------------------------------------------------------- PROJECTS
const PROJECT_STATUSES = ['Planning', 'In Progress', 'On Hold', 'Completed'];
const WEBSITE_STATUSES = ['Live', 'Staging', 'Development', 'Maintenance'];

/** Derives 2 uppercase letters from company/client name (e.g. "Forex" -> "FO"). */
export const projectIdPrefix = (client) => {
  const letters = String(client?.company || client?.name || '').replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (!letters) return 'PR';
  return (letters.length >= 2 ? letters.slice(0, 2) : `${letters}X`);
};

/** Generates sequential project ID like "FO - 001", "FO - 002" scoped to a client. */
export const nextProjectId = (client, list) => {
  const prefix = projectIdPrefix(client);
  const projs = Array.isArray(list) ? list : (client?.projects || []);
  const rx = new RegExp(`^${prefix}\\s*-\\s*(\\d+)$`, 'i');
  let maxNum = 0;
  for (const p of projs) {
    const m = String(p?.id || '').trim().match(rx);
    if (m) {
      const n = Number(m[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix} - ${String(maxNum + 1).padStart(3, '0')}`;
};

const normalizeDomainHost = (raw) => String(raw || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');

const readProject = (b, existing = {}) => {
  const out = { ...existing };
  ['title', 'description', 'leadEngineer', 'startDate', 'targetDate', 'status'].forEach((k) => { if (b[k] !== undefined) out[k] = b[k]; });
  if (b.leadEngineerId !== undefined) out.leadEngineerId = b.leadEngineerId || null;
  if (b.contractValue !== undefined) out.contractValue = Number(b.contractValue);
  if (b.totalMilestones !== undefined) out.totalMilestones = Number(b.totalMilestones);
  if (b.milestonesCompleted !== undefined) out.milestonesCompleted = Number(b.milestonesCompleted);
  return out;
};

/** Optionally create or update a Client.websites entry from Project modal domain fields. */
const syncWebsiteFromProject = (client, b = {}, proj = {}) => {
  const webPayload = (b.website && typeof b.website === 'object') ? b.website : b;
  const rawDomain = webPayload.domain !== undefined ? webPayload.domain : undefined;
  if (rawDomain === undefined) return;
  const cleanDomain = normalizeDomainHost(rawDomain);
  if (!cleanDomain) {
    if (b.domain !== undefined && !proj.websiteId) proj.domain = '';
    return;
  }
  const rawStatus = String(webPayload.websiteStatus ?? webPayload.webStatus ?? (b.website ? webPayload.status : '') ?? '').trim();
  const status = WEBSITE_STATUSES.includes(rawStatus) ? rawStatus : '';
  const hostingProvider = webPayload.hostingProvider !== undefined ? String(webPayload.hostingProvider || '').trim() : undefined;
  const expiryRaw = webPayload.domainExpiry !== undefined ? webPayload.domainExpiry : webPayload.sslExpiry;
  const domainExpiry = expiryRaw !== undefined ? String(expiryRaw || '').trim() : undefined;

  if (!Array.isArray(client.websites)) client.websites = [];
  let webDoc = proj.websiteId ? client.websites.find((w) => w.id === proj.websiteId) : null;
  if (!webDoc) {
    webDoc = client.websites.find((w) => normalizeDomainHost(w.domain).toLowerCase() === cleanDomain.toLowerCase()) || null;
  }

  if (webDoc) {
    webDoc.domain = cleanDomain;
    if (status) webDoc.status = status;
    if (hostingProvider !== undefined) webDoc.hostingProvider = hostingProvider;
    if (domainExpiry !== undefined) {
      webDoc.domainExpiry = domainExpiry;
      webDoc.sslExpiry = domainExpiry;
    }
    proj.websiteId = webDoc.id;
    proj.domain = webDoc.domain;
    client.markModified('websites');
    return;
  }

  const newWeb = {
    id: `web-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    clientId: client.clientId,
    domain: cleanDomain,
    status: status || 'Live',
    hostingProvider: hostingProvider || '',
    sslExpiry: domainExpiry || '',
    domainExpiry: domainExpiry || '',
    hostingExpiry: ''
  };
  client.websites.push(newWeb);
  proj.websiteId = newWeb.id;
  proj.domain = newWeb.domain;
  client.markModified('websites');
  log(client, 'Domain Linked to Asset Catalog', `Domain ${newWeb.domain} added from project '${proj.title || ''}'`, 'globe', b.operator);
};

async function resolveStaffRef(target, idKey, nameKey, label) {
  if (target[idKey] && mongoose.Types.ObjectId.isValid(String(target[idKey]))) {
    const st = await Staff.findById(target[idKey]).select('_id name').lean();
    if (!st) return `Selected ${label} does not exist`;
    target[idKey] = st._id;
    target[nameKey] = st.name;
    return null;
  }
  if (target[idKey] === null || target[idKey] === '') target[idKey] = null;
  if (!target[idKey] && target[nameKey] && String(target[nameKey]).trim()) {
    const st = await Staff.findOne({ name: String(target[nameKey]).trim() }).collation({ locale: 'en', strength: 2 }).select('_id name').lean();
    if (st) {
      target[idKey] = st._id;
      target[nameKey] = st.name;
    }
  }
  return null;
}

const resolveLeadEngineerRef = (p) => resolveStaffRef(p, 'leadEngineerId', 'leadEngineer', 'lead engineer');

const validateProject = (p) => {
  if (!p.title || !String(p.title).trim()) return 'Project title is required';
  if (!Number.isFinite(p.contractValue ?? 0) || (p.contractValue ?? 0) < 0) return 'Contract value must be a non-negative number';
  const total = p.totalMilestones ?? 1;
  const done = p.milestonesCompleted ?? 0;
  if (!Number.isInteger(total) || total < 1) return 'Total milestones must be at least 1';
  if (!Number.isInteger(done) || done < 0 || done > total) return 'Completed milestones must be between 0 and total milestones';
  if (p.status && !PROJECT_STATUSES.includes(p.status)) return `Status must be one of ${PROJECT_STATUSES.join(', ')}`;
  if (p.startDate && p.targetDate && p.targetDate < p.startDate) return 'Target date cannot be before the start date';
  return null;
};

const STAGE_STATUSES = ['Pending', 'In Progress', 'Completed'];
const todayYmd = () => new Date().toISOString().slice(0, 10);

const finalizeProject = (p) => {
  if (p.stages && p.stages.length) {
    // the stage timeline drives completion when the project has one
    const done = p.stages.filter((s) => s.status === 'Completed').length;
    p.progress = Math.round((done / p.stages.length) * 100);
  } else {
    const total = p.totalMilestones || 1;
    p.progress = Math.round(((p.milestonesCompleted || 0) / total) * 100);
  }
  if (p.progress === 100) p.status = 'Completed';
  else if (p.status === 'Completed') p.status = 'In Progress';
  return p;
};

/** Replace the project's stage timeline with the chosen master stage ids (kept stages retain their progress). */
const applyStageIds = async (project, stageIds) => {
  if (!Array.isArray(stageIds)) return 'stageIds must be a list';
  const unique = [...new Set(stageIds.map(String))];
  const valid = unique.filter((x) => mongoose.isValidObjectId(x));
  if (valid.length !== unique.length) return 'One or more selected stages do not exist';
  const docs = await ProjectStage.find({ _id: { $in: valid } });
  const byId = new Map(docs.map((d) => [String(d._id), d]));
  const existing = new Map((project.stages || []).map((st) => [String(st.stageId), st]));
  const next = [];
  for (let i = 0; i < unique.length; i += 1) {
    const sid = unique[i];
    const keep = existing.get(sid);
    if (keep) { next.push({ ...(keep.toObject ? keep.toObject() : keep), order: i + 1 }); continue; }
    const d = byId.get(sid);
    if (!d) return 'One or more selected stages do not exist';
    if (d.status !== 'Active') return `Stage '${d.name}' is inactive and cannot be added`;
    next.push({ id: `pstg-${Date.now()}-${i}-${Math.floor(Math.random() * 1000)}`, stageId: sid, name: d.name, order: i + 1, status: 'Pending', startDate: '', dueDate: '', completedDate: '', notes: '' });
  }
  project.stages = next;
  return null;
};

export const addProject = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const p = readProject(req.body || {}, { contractValue: 0, milestonesCompleted: 0, totalMilestones: 1, status: 'In Progress' });
    const err = validateProject(p);
    if (err) return bad(res, err);
    const leErr = await resolveLeadEngineerRef(p);
    if (leErr) return bad(res, leErr);
    if (req.body.stageIds !== undefined) {
      const sErr = await applyStageIds(p, req.body.stageIds);
      if (sErr) return bad(res, sErr);
    }
    finalizeProject(p);
    const newProj = { ...p, id: nextProjectId(client), clientId: client.clientId };
    syncWebsiteFromProject(client, req.body || {}, newProj);
    client.projects.push(newProj);
    log(client, 'Project Created', `Project '${newProj.title}' added`, 'projects', req.body.operator);
    await client.save();
    res.status(201).json({ success: true, message: `Project '${newProj.title}' created`, data: client });
  } catch (e) { next(e); }
};

export const updateProject = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const proj = client.projects.find((p) => p.id === req.params.projId);
    if (!proj) return bad(res, 'Project not found', 404);
    const prevTitle = proj.title;
    const merged = readProject(req.body || {}, proj.toObject());
    const err = validateProject(merged);
    if (err) return bad(res, err);
    if (req.body.leadEngineerId !== undefined || req.body.leadEngineer !== undefined) {
      const leErr = await resolveLeadEngineerRef(merged);
      if (leErr) return bad(res, leErr);
    }
    if (req.body.stageIds !== undefined) {
      const sErr = await applyStageIds(merged, req.body.stageIds);
      if (sErr) return bad(res, sErr);
    }
    finalizeProject(merged);
    Object.assign(proj, merged);
    syncWebsiteFromProject(client, req.body || {}, proj);
    (client.projectEstimations || []).forEach((est) => {
      if (est.projectId === proj.id) est.projectTitle = merged.title;
    });
    (client.complaints || []).forEach((cmp) => {
      if (cmp.projectId === proj.id) {
        cmp.projectTitle = merged.title;
        cmp.assignedStaffId = merged.leadEngineerId || null;
        cmp.assignedTo = merged.leadEngineer || '';
      }
    });
    client.markModified('projects');
    client.markModified('projectEstimations');
    client.markModified('complaints');
    log(client, 'Project Updated', `Project '${merged.title}' modified`, 'edit', req.body.operator);
    await client.save();
    if (merged.title && merged.title !== prevTitle) {
      await Invoice.updateMany(
        { clientId: client.clientId, projectId: proj.id },
        { $set: { projectName: merged.title } }
      );
    }
    res.json({ success: true, message: `Project '${merged.title}' updated`, data: client });
  } catch (e) { next(e); }
};

export const deleteProject = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const proj = client.projects.find((p) => p.id === req.params.projId);
    if (!proj) return bad(res, 'Project not found', 404);
    client.projects = client.projects.filter((p) => p.id !== req.params.projId);
    client.projectEstimations = (client.projectEstimations || []).filter((e) => e.projectId !== req.params.projId);
    (client.complaints || []).forEach((cmp) => {
      if (cmp.projectId === req.params.projId) {
        cmp.projectTitle = cmp.projectTitle || proj.title;
        cmp.projectId = '';
      }
    });
    client.invoices.forEach((i) => { if (i.projectId === req.params.projId) i.projectId = ''; });
    client.markModified('projectEstimations');
    client.markModified('complaints');
    client.markModified('invoices');
    log(client, 'Project Removed', `Project '${proj.title}' deleted; linked invoices were unassigned`, 'trash', req.body?.operator);
    await client.save();
    res.json({ success: true, message: `Project '${proj.title}' deleted`, data: client });
  } catch (e) { next(e); }
};

// ---------------------------------------------------------------- INVOICE ↔ PROJECT LINK
export const updateInvoiceLink = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const projectId = req.body?.projectId ?? '';
    const proj = projectId ? client.projects.find((p) => p.id === projectId) : null;
    if (projectId && !proj) return bad(res, 'Project does not belong to this client');

    const inv = client.invoices.find((i) => i.id === req.params.invId);
    if (inv) {
      inv.projectId = projectId;
      client.markModified('invoices');
      await client.save();
      return res.json({ success: true, message: projectId ? 'Invoice linked to project' : 'Invoice unlinked from project', data: client });
    }

    if (mongoose.Types.ObjectId.isValid(req.params.invId)) {
      const finInv = await Invoice.findById(req.params.invId);
      if (finInv && (
        finInv.clientId === client.clientId ||
        finInv.clientName === client.company ||
        finInv.clientName === client.name
      )) {
        finInv.projectId = projectId || '';
        finInv.projectName = proj ? proj.title : '';
        await finInv.save();
        return res.json({ success: true, message: projectId ? 'Invoice linked to project' : 'Invoice unlinked from project', data: client });
      }
      const salesInv = await SalesInvoice.findById(req.params.invId);
      if (salesInv && salesInv.inwardType === 'Client' && (
        salesInv.clientId === client.clientId ||
        salesInv.clientId === client._id.toString() ||
        salesInv.clientName === client.company ||
        salesInv.customer === client.company ||
        salesInv.clientName === client.name ||
        salesInv.customer === client.name
      )) {
        salesInv.projectId = projectId || '';
        salesInv.projectName = proj ? proj.title : '';
        await salesInv.save();
        return res.json({ success: true, message: projectId ? 'Invoice linked to project' : 'Invoice unlinked from project', data: client });
      }
    }

    return bad(res, 'Invoice not found', 404);
  } catch (e) { next(e); }
};

// ---------------------------------------------------------------- CONTRACTS (documents)
const DOC_CATEGORIES = ['MSA', 'SOW', 'NDA', 'LOU', 'Other'];

const fmtSize = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const sizeFromData = (data) => {
  const b64 = String(data).split(',')[1] || '';
  return fmtSize(Math.floor((b64.length * 3) / 4));
};

const validateDoc = (d) => {
  if (!d.name || !String(d.name).trim()) return 'Contract name is required';
  if (d.category && !DOC_CATEGORIES.includes(d.category)) return `Category must be one of ${DOC_CATEGORIES.join(', ')}`;
  if (d.startDate && d.endDate && d.endDate < d.startDate) return 'End date cannot be before the start date';
  return null;
};

const readDoc = (b, existing = {}) => {
  const out = { ...existing };
  ['name', 'type', 'category', 'startDate', 'endDate', 'notes', 'fileName'].forEach((k) => { if (b[k] !== undefined) out[k] = b[k]; });
  if (b.data !== undefined) {
    out.data = b.data;
    if (b.data) out.size = b.size || sizeFromData(b.data);
  }
  if (b.size !== undefined && !b.data) out.size = b.size;
  if (b.fileName && !b.type) out.type = (String(b.fileName).split('.').pop() || 'PDF').toUpperCase();
  return out;
};

export const addDocument = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);

    // Support array type upload (multiple documents at once)
    const rawList = Array.isArray(req.body)
      ? req.body
      : (Array.isArray(req.body?.documents)
          ? req.body.documents
          : (Array.isArray(req.body?.files) ? req.body.files : null));

    if (rawList && Array.isArray(rawList)) {
      if (!rawList.length) return bad(res, 'At least one document is required');
      const addedDocs = [];
      const today = new Date().toISOString().slice(0, 10);
      const parentMeta = req.body || {};

      for (let i = 0; i < rawList.length; i++) {
        const item = rawList[i];
        const d = readDoc(
          {
            category: item.category || parentMeta.category || 'Other',
            startDate: item.startDate || parentMeta.startDate || '',
            endDate: item.endDate || parentMeta.endDate || '',
            notes: item.notes || parentMeta.notes || '',
            ...item
          },
          { type: 'PDF', category: 'Other', size: '—', uploadedAt: today, url: '#' }
        );
        const err = validateDoc(d);
        if (err) return bad(res, `Document ${i + 1} (${d.name || 'unnamed'}): ${err}`);
        const docRecord = {
          ...d,
          id: `doc-${Date.now()}-${i}-${Math.floor(Math.random() * 1000)}`
        };
        client.documents.push(docRecord);
        addedDocs.push(docRecord);
      }

      log(
        client,
        'Multiple Contracts Added',
        `${addedDocs.length} documents uploaded to repository: ${addedDocs.map(x => x.name).join(', ')}`,
        'note',
        req.body?.operator
      );
      await client.save();
      return res.status(201).json({
        success: true,
        message: `${addedDocs.length} documents uploaded successfully`,
        data: client,
        documents: addedDocs
      });
    }

    // Single document upload (existing flow)
    const d = readDoc(req.body || {}, { type: 'PDF', category: 'MSA', size: '—', uploadedAt: new Date().toISOString().slice(0, 10), url: '#' });
    const err = validateDoc(d);
    if (err) return bad(res, err);
    const newDoc = { ...d, id: `doc-${Date.now()}-${Math.floor(Math.random() * 1000)}` };
    client.documents.push(newDoc);
    log(client, 'Contract Added', `'${d.name}' (${d.category}) added to repository`, 'note', req.body.operator);
    await client.save();
    res.status(201).json({ success: true, message: `Contract '${d.name}' added`, data: client, document: newDoc });
  } catch (e) { next(e); }
};

export const updateDocument = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const doc = client.documents.find((d) => d.id === req.params.docId);
    if (!doc) return bad(res, 'Contract not found', 404);
    const merged = readDoc(req.body || {}, doc.toObject());
    const err = validateDoc(merged);
    if (err) return bad(res, err);
    Object.assign(doc, merged);
    client.markModified('documents');
    log(client, 'Contract Updated', `'${merged.name}' modified`, 'edit', req.body.operator);
    await client.save();
    res.json({ success: true, message: `Contract '${merged.name}' updated`, data: client });
  } catch (e) { next(e); }
};

export const deleteDocument = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const doc = client.documents.find((d) => d.id === req.params.docId);
    if (!doc) return bad(res, 'Contract not found', 404);
    client.documents = client.documents.filter((d) => d.id !== req.params.docId);
    log(client, 'Contract Removed', `'${doc.name}' deleted from repository`, 'trash', req.body?.operator);
    await client.save();
    res.json({ success: true, message: `Contract '${doc.name}' deleted`, data: client });
  } catch (e) { next(e); }
};

// ---------------------------------------------------------------- SOCIAL CHANNELS
export const addSocial = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const { name, handle = '', desc = '', href = '#', status = 'Active', kind = 'good', cta = 'View Channel', icon = 'globe', tone = 'blue' } = req.body || {};
    if (!name || !String(name).trim()) return bad(res, 'Social channel name is required');
    const newSoc = {
      id: `soc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      clientId: client.clientId,
      key: (req.body.key || String(name).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8)) || 'web',
      name: String(name).trim(),
      handle: String(handle).trim(),
      desc: String(desc).trim(),
      href: String(href).trim() || '#',
      status: String(status).trim() || 'Active',
      kind: String(kind).trim() || 'good',
      cta: String(cta).trim() || 'View Channel',
      icon: String(icon).trim() || 'globe',
      tone: String(tone).trim() || 'blue'
    };
    if (!Array.isArray(client.social)) client.social = [];
    client.social.push(newSoc);
    log(client, 'Social Channel Added', `'${newSoc.name}' added to social channels`, 'globe', req.body?.operator);
    await client.save();
    res.status(201).json({ success: true, message: `Social channel '${newSoc.name}' added`, data: client });
  } catch (e) { next(e); }
};

export const updateSocial = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    if (!Array.isArray(client.social)) client.social = [];
    const soc = client.social.find((s) => s.id === req.params.socId);
    if (!soc) return bad(res, 'Social channel not found', 404);
    const b = req.body || {};
    if ('name' in b && !String(b.name).trim()) return bad(res, 'Social channel name cannot be empty');
    ['key', 'name', 'handle', 'desc', 'href', 'status', 'kind', 'cta', 'icon', 'tone'].forEach((k) => {
      if (b[k] !== undefined) soc[k] = b[k];
    });
    client.markModified('social');
    log(client, 'Social Channel Updated', `'${soc.name}' modified`, 'edit', req.body?.operator);
    await client.save();
    res.json({ success: true, message: `Social channel '${soc.name}' updated`, data: client });
  } catch (e) { next(e); }
};

export const deleteSocial = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    if (!Array.isArray(client.social)) client.social = [];
    const idx = client.social.findIndex((s) => s.id === req.params.socId);
    if (idx === -1) return bad(res, 'Social channel not found', 404);
    const removed = client.social[idx];
    client.social.splice(idx, 1);
    client.markModified('social');
    log(client, 'Social Channel Removed', `'${removed.name}' removed`, 'trash', req.body?.operator);
    await client.save();
    res.json({ success: true, message: `Social channel '${removed.name}' deleted`, data: client });
  } catch (e) { next(e); }
};

// ---------------------------------------------------------------- PROJECT STAGE TIMELINE
const findProject = async (req, res) => {
  const client = await findClient(req.params.id);
  if (!client) { bad(res, 'Client not found', 404); return {}; }
  const proj = client.projects.find((p) => p.id === req.params.projId);
  if (!proj) { bad(res, 'Project not found', 404); return {}; }
  return { client, proj };
};

const saveProjectStages = async (client, proj) => {
  const plain = proj.toObject();
  finalizeProject(plain);
  proj.progress = plain.progress;
  proj.status = plain.status;
  client.markModified('projects');
  await client.save();
};

// POST /:id/projects/:projId/stages  { stageId }
export const addProjectStageEntry = async (req, res, next) => {
  try {
    const { client, proj } = await findProject(req, res);
    if (!client) return undefined;
    const holder = { stages: proj.stages.map((x) => x.toObject()) };
    const ids = [...holder.stages.sort((a, b) => a.order - b.order).map((x) => x.stageId), String(req.body?.stageId || '')];
    if (holder.stages.some((x) => x.stageId === String(req.body?.stageId))) return bad(res, 'Stage is already part of this project', 409);
    const err = await applyStageIds(holder, ids);
    if (err) return bad(res, err);
    proj.stages = holder.stages;
    await saveProjectStages(client, proj);
    return res.status(201).json({ success: true, message: 'Stage added to project', data: client });
  } catch (e) { return next(e); }
};

// PUT /:id/projects/:projId/stages/:entryId  { status, startDate, dueDate, notes }
export const updateProjectStageEntry = async (req, res, next) => {
  try {
    const { client, proj } = await findProject(req, res);
    if (!client) return undefined;
    const st = proj.stages.find((x) => x.id === req.params.entryId);
    if (!st) return bad(res, 'Stage not found on this project', 404);
    const b = req.body || {};
    if (b.status !== undefined && !STAGE_STATUSES.includes(b.status)) return bad(res, `Status must be one of ${STAGE_STATUSES.join(', ')}`);
    const start = b.startDate !== undefined ? b.startDate : st.startDate;
    const due = b.dueDate !== undefined ? b.dueDate : st.dueDate;
    if (start && due && due < start) return bad(res, 'Due date cannot be before the start date');
    ['startDate', 'dueDate', 'notes'].forEach((k) => { if (b[k] !== undefined) st[k] = b[k]; });
    if (b.status !== undefined) {
      st.status = b.status;
      if (b.status === 'Completed') st.completedDate = b.completedDate || st.completedDate || todayYmd();
      else st.completedDate = '';
      if (b.status === 'In Progress' && !st.startDate) st.startDate = todayYmd();
    }
    await saveProjectStages(client, proj);
    return res.json({ success: true, message: `Stage '${st.name}' updated`, data: client });
  } catch (e) { return next(e); }
};

// DELETE /:id/projects/:projId/stages/:entryId
export const deleteProjectStageEntry = async (req, res, next) => {
  try {
    const { client, proj } = await findProject(req, res);
    if (!client) return undefined;
    const st = proj.stages.find((x) => x.id === req.params.entryId);
    if (!st) return bad(res, 'Stage not found on this project', 404);
    proj.stages = proj.stages.filter((x) => x.id !== req.params.entryId).map((x, i) => ({ ...x.toObject(), order: i + 1 }));
    await saveProjectStages(client, proj);
    return res.json({ success: true, message: `Stage '${st.name}' removed from project`, data: client });
  } catch (e) { return next(e); }
};

// ---------------------------------------------------------------- AGREEMENT MONTHLY BILLING
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
export const GST_MODES = ['Without GST', 'With GST'];

const priced = (base, settings) => {
  const baseAmount = r2(base);
  const gstAmount = settings.gstMode === 'With GST' ? r2((baseAmount * (Number(settings.gstRate) || 0)) / 100) : 0;
  return { baseAmount, gstAmount, totalAmount: r2(baseAmount + gstAmount) };
};

export const validateBillingSettings = (b) => {
  if (!b || typeof b !== 'object') return null;
  if (b.amount !== undefined && b.amount !== null && b.amount !== '') {
    const a = Number(b.amount);
    if (!Number.isFinite(a) || a < 0) return 'Monthly amount must be 0 or more';
    if (a > 1e9) return 'Monthly amount is too large';
  }
  if (b.gstMode !== undefined && b.gstMode !== null) {
    const hasAmount = Number(b.amount || 0) > 0;
    if ((b.gstMode !== '' || hasAmount) && !GST_MODES.includes(b.gstMode)) {
      return `GST option must be one of ${GST_MODES.join(', ')}`;
    }
  }
  if (b.gstRate !== undefined && b.gstRate !== null && b.gstRate !== '') {
    const g = Number(b.gstRate);
    if (!Number.isFinite(g) || g < 0 || g > 100) return 'GST rate must be between 0 and 100';
  }
  return null;
};

export const agreementMonths = (from, to) => {
  const out = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(to || '') || to < from) return out;
  for (let i = 0; i < 600; i += 1) {
    const due = addMonths(from, i);
    if (!due || due > to) break;
    out.push({ month: due.slice(0, 7), dueDate: due });
  }
  return out;
};

/** Build / refresh the month-by-month schedule from the agreement From → To dates. Paid and manual rows are never touched. */
export const regenerateSchedule = (client) => {
  const settings = client.monthlyBilling ? client.monthlyBilling.toObject?.() || client.monthlyBilling : {};
  const months = agreementMonths(client.agreementFrom, client.agreementTo);
  const rows = client.monthlySchedule.map((x) => x.toObject());
  const keep = rows.filter((x) => x.manual || x.status === 'Paid');
  const byMonth = new Map(rows.filter((x) => !x.manual).map((x) => [x.month, x]));
  const next = [...keep];
  months.forEach((m, i) => {
    const existing = byMonth.get(m.month);
    if (existing && existing.status === 'Paid') return; // already in keep
    next.push({
      id: existing?.id || `bill-${Date.now()}-${i}-${Math.floor(Math.random() * 1000)}`,
      month: m.month, dueDate: m.dueDate, status: 'Pending', paidDate: '', notes: existing?.notes || '', manual: false,
      ...priced(settings.amount || 0, settings)
    });
  });
  next.sort((a, b) => (a.month === b.month ? Number(a.manual) - Number(b.manual) : a.month < b.month ? -1 : 1));
  client.monthlySchedule = next;
};

const billingKpis = (client) => {
  const rows = client.monthlySchedule || [];
  const sum = (list) => r2(list.reduce((s, x) => s + (x.totalAmount || 0), 0));
  const paid = rows.filter((x) => x.status === 'Paid');
  const pending = rows.filter((x) => x.status !== 'Paid');
  return {
    months: rows.length, paidMonths: paid.length, pendingMonths: pending.length,
    totalBase: r2(rows.reduce((s, x) => s + (x.baseAmount || 0), 0)),
    totalGst: r2(rows.reduce((s, x) => s + (x.gstAmount || 0), 0)),
    totalValue: sum(rows), totalPaid: sum(paid), totalPending: sum(pending)
  };
};

const filterRowsByQuery = (rows, q, fields) => {
  const needle = String(q || '').trim().toLowerCase();
  if (!needle || !Array.isArray(rows)) return rows;
  return rows.filter((row) => fields.some((f) => String(row?.[f] ?? '').toLowerCase().includes(needle)));
};

// GET /:id/billing?status=&q=&page=&limit=
export const getBilling = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    let rows = (client.monthlySchedule || []).map((x) => x.toObject());
    if (req.query.status && req.query.status !== 'All') rows = rows.filter((x) => x.status === req.query.status);
    rows = filterRowsByQuery(rows, req.query.q, ['month', 'dueDate', 'paidDate', 'status', 'notes']);
    return res.json({
      success: true, data: rows, kpis: billingKpis(client),
      settings: client.monthlyBilling ? client.monthlyBilling.toObject() : {},
      agreement: { from: client.agreementFrom, to: client.agreementTo }
    });
  } catch (e) { return next(e); }
};

// PUT /:id/billing  { amount, gstMode, gstRate }  → saves the settings and refreshes unpaid months
export const saveBilling = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const b = req.body || {};
    const err = validateBillingSettings(b);
    if (err) return bad(res, err);
    if (!client.agreementFrom || !client.agreementTo) return bad(res, 'Set the agreement From and To dates before configuring monthly billing');
    const cur = client.monthlyBilling ? client.monthlyBilling.toObject() : {};
    client.monthlyBilling = {
      amount: b.amount !== undefined ? Number(b.amount) : cur.amount || 0,
      gstMode: b.gstMode !== undefined ? b.gstMode : cur.gstMode || 'Without GST',
      gstRate: b.gstRate !== undefined ? Number(b.gstRate) : cur.gstRate ?? 18
    };
    regenerateSchedule(client);
    log(client, 'Monthly Billing Configured', `${client.monthlyBilling.gstMode} · ₹${client.monthlyBilling.amount}/month`, 'finance', b.operator);
    await client.save();
    return res.json({ success: true, message: 'Monthly billing saved and schedule generated', data: client, kpis: billingKpis(client) });
  } catch (e) { return next(e); }
};

// DELETE /:id/billing  → clears the settings and every unpaid, auto-generated month
export const clearBilling = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    client.monthlySchedule = client.monthlySchedule.filter((x) => x.status === 'Paid');
    client.monthlyBilling = { amount: 0, gstMode: 'Without GST', gstRate: 18 };
    await client.save();
    return res.json({ success: true, message: 'Monthly billing cleared (paid months are kept)', data: client });
  } catch (e) { return next(e); }
};

const BILL_STATUSES = ['Pending', 'Paid'];

// POST /:id/billing/rows  { month, baseAmount, notes } — extra / manual month
export const addBillingRow = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const b = req.body || {};
    if (!/^\d{4}-\d{2}$/.test(b.month || '')) return bad(res, 'Month must be in YYYY-MM format');
    const settings = client.monthlyBilling ? client.monthlyBilling.toObject() : {};
    const amount = b.baseAmount !== undefined ? Number(b.baseAmount) : settings.amount || 0;
    if (!Number.isFinite(amount) || amount < 0) return bad(res, 'Amount must be 0 or more');
    client.monthlySchedule.push({
      id: `bill-${Date.now()}-${Math.floor(Math.random() * 1000)}`, month: b.month, dueDate: b.dueDate || `${b.month}-01`,
      status: 'Pending', paidDate: '', notes: b.notes || '', manual: true, ...priced(amount, settings)
    });
    client.monthlySchedule = [...client.monthlySchedule].sort((x, y) => (x.month < y.month ? -1 : x.month > y.month ? 1 : 0));
    await client.save();
    return res.status(201).json({ success: true, message: 'Billing month added', data: client, kpis: billingKpis(client) });
  } catch (e) { return next(e); }
};

// PUT /:id/billing/rows/:rowId  { status, paidDate, baseAmount, dueDate, notes }
export const updateBillingRow = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const row = client.monthlySchedule.find((x) => x.id === req.params.rowId);
    if (!row) return bad(res, 'Billing month not found', 404);
    const b = req.body || {};
    if (b.status !== undefined && !BILL_STATUSES.includes(b.status)) return bad(res, `Status must be one of ${BILL_STATUSES.join(', ')}`);
    if (b.baseAmount !== undefined && (!Number.isFinite(Number(b.baseAmount)) || Number(b.baseAmount) < 0)) return bad(res, 'Amount must be 0 or more');
    const settings = client.monthlyBilling ? client.monthlyBilling.toObject() : {};
    if (b.baseAmount !== undefined) Object.assign(row, priced(b.baseAmount, settings));
    ['dueDate', 'notes'].forEach((k) => { if (b[k] !== undefined) row[k] = b[k]; });
    if (b.status !== undefined) {
      row.status = b.status;
      row.paidDate = b.status === 'Paid' ? b.paidDate || row.paidDate || todayYmd() : '';
    } else if (b.paidDate !== undefined && row.status === 'Paid') row.paidDate = b.paidDate;
    client.markModified('monthlySchedule');
    await client.save();
    return res.json({ success: true, message: 'Billing month updated', data: client, kpis: billingKpis(client) });
  } catch (e) { return next(e); }
};

// DELETE /:id/billing/rows/:rowId
export const deleteBillingRow = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    if (!client.monthlySchedule.some((x) => x.id === req.params.rowId)) return bad(res, 'Billing month not found', 404);
    client.monthlySchedule = client.monthlySchedule.filter((x) => x.id !== req.params.rowId);
    await client.save();
    return res.json({ success: true, message: 'Billing month removed', data: client, kpis: billingKpis(client) });
  } catch (e) { return next(e); }
};

// ---------------------------------------------------------------- PROJECT ESTIMATION (PER-PROJECT COST ENTRY)
const readEstimation = (b = {}, base = {}) => {
  const out = { ...base };
  if (b.projectId !== undefined) out.projectId = qstr(b.projectId);
  if (b.estimatedCost !== undefined) out.estimatedCost = Number(b.estimatedCost);
  if (b.gstMode !== undefined) out.gstMode = qstr(b.gstMode) || 'Without GST';
  if (b.gstRate !== undefined) out.gstRate = Number(b.gstRate);
  if (b.notes !== undefined) out.notes = qstr(b.notes);
  return out;
};

const validateEstimation = (e, client, excludeId = null) => {
  if (!e.projectId) return 'Project is required';
  const proj = (client.projects || []).find((p) => p.id === e.projectId);
  if (!proj) return 'Selected project does not belong to this client';
  if ((client.projectEstimations || []).some((x) => x.projectId === e.projectId && x.id !== excludeId)) {
    return 'An estimation entry already exists for this project';
  }
  const cost = Number(e.estimatedCost);
  if (!Number.isFinite(cost) || cost < 0) return 'Estimated cost must be 0 or more';
  if (cost > 1e9) return 'Estimated cost is too large';
  const gstMode = e.gstMode || 'Without GST';
  if (!GST_MODES.includes(gstMode)) return `GST option must be one of ${GST_MODES.join(', ')}`;
  if (gstMode === 'With GST') {
    const g = Number(e.gstRate ?? 18);
    if (!Number.isFinite(g) || g < 0 || g > 100) return 'GST rate must be between 0 and 100';
  }
  return null;
};

export const buildEstimationRows = async (client) => {
  let mergedInvoices = [];
  try {
    const m = await mergeFinanceInvoicesForClient(client);
    mergedInvoices = m.invoices || [];
  } catch (err) {
    mergedInvoices = (client.invoices || []).map((x) => (x.toObject ? x.toObject() : x));
  }
  const projById = new Map((client.projects || []).map((p) => [p.id, p]));
  const rows = (client.projectEstimations || []).map((x) => {
    const r = x.toObject ? x.toObject() : { ...x };
    const proj = projById.get(r.projectId);
    const linkedInv = mergedInvoices.filter((i) => i.projectId === r.projectId);
    const invoicedAmount = r2(linkedInv.reduce((s, i) => s + (Number(i.totalAmount) || 0), 0));
    const totalEstimation = r2(r.totalEstimation ?? ((Number(r.estimatedCost) || 0) + (Number(r.gstAmount) || 0)));
    const remainingAmount = r2(totalEstimation - invoicedAmount);
    return {
      ...r,
      projectTitle: (proj && proj.title) || r.projectTitle || 'Untitled Project',
      projectStatus: (proj && proj.status) || '',
      invoiceCount: linkedInv.length,
      invoicedAmount,
      remainingAmount
    };
  });
  const kpis = {
    count: rows.length,
    totalEstimatedCost: r2(rows.reduce((s, r) => s + (Number(r.estimatedCost) || 0), 0)),
    totalGst: r2(rows.reduce((s, r) => s + (Number(r.gstAmount) || 0), 0)),
    totalEstimation: r2(rows.reduce((s, r) => s + (Number(r.totalEstimation) || 0), 0)),
    totalInvoiced: r2(rows.reduce((s, r) => s + (Number(r.invoicedAmount) || 0), 0)),
    totalRemaining: r2(rows.reduce((s, r) => s + (Number(r.remainingAmount) || 0), 0))
  };
  return { rows, kpis };
};

export const addProjectEstimation = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const e = readEstimation(req.body || {}, { estimatedCost: 0, gstMode: 'Without GST', gstRate: 0, notes: '' });
    const err = validateEstimation(e, client);
    if (err) return res.status(err.includes('already exists') ? 409 : 400).json({ success: false, message: err });
    const proj = (client.projects || []).find((p) => p.id === e.projectId);
    const gstMode = e.gstMode || 'Without GST';
    const gstRate = gstMode === 'With GST' ? r2(req.body?.gstRate !== undefined && req.body?.gstRate !== '' ? req.body.gstRate : 18) : 0;
    const calc = priced(e.estimatedCost, { gstMode, gstRate });
    const entry = {
      id: `est-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      projectId: e.projectId,
      projectTitle: proj.title,
      estimatedCost: calc.baseAmount,
      gstMode,
      gstRate,
      gstAmount: calc.gstAmount,
      totalEstimation: calc.totalAmount,
      notes: e.notes || '',
      updatedAt: new Date().toISOString().slice(0, 10)
    };
    client.projectEstimations.push(entry);
    log(client, 'Estimation Added', `Estimation for '${proj.title}' set to ₹${calc.totalAmount.toLocaleString('en-IN')}`, 'finance', req.body?.operator);
    await client.save();
    const estList = await buildEstimationRows(client);
    return res.status(201).json({ success: true, message: `Estimation saved for '${proj.title}'`, data: client, estimations: estList.rows, kpis: estList.kpis });
  } catch (ex) { return next(ex); }
};

export const updateProjectEstimation = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const entry = (client.projectEstimations || []).find((x) => x.id === req.params.estId);
    if (!entry) return bad(res, 'Estimation entry not found', 404);
    const merged = readEstimation(req.body || {}, entry.toObject());
    const err = validateEstimation(merged, client, entry.id);
    if (err) return res.status(err.includes('already exists') ? 409 : 400).json({ success: false, message: err });
    const proj = (client.projects || []).find((p) => p.id === merged.projectId);
    const gstMode = merged.gstMode || 'Without GST';
    const rawRate = merged.gstRate !== undefined && merged.gstRate !== '' && Number.isFinite(Number(merged.gstRate)) ? merged.gstRate : 18;
    const gstRate = gstMode === 'With GST' ? r2(rawRate) : 0;
    const calc = priced(merged.estimatedCost, { gstMode, gstRate });
    Object.assign(entry, {
      projectId: merged.projectId,
      projectTitle: proj.title,
      estimatedCost: calc.baseAmount,
      gstMode,
      gstRate,
      gstAmount: calc.gstAmount,
      totalEstimation: calc.totalAmount,
      notes: merged.notes || '',
      updatedAt: new Date().toISOString().slice(0, 10)
    });
    client.markModified('projectEstimations');
    log(client, 'Estimation Updated', `Estimation for '${proj.title}' updated to ₹${calc.totalAmount.toLocaleString('en-IN')}`, 'edit', req.body?.operator);
    await client.save();
    const estList = await buildEstimationRows(client);
    return res.json({ success: true, message: `Estimation updated for '${proj.title}'`, data: client, estimations: estList.rows, kpis: estList.kpis });
  } catch (ex) { return next(ex); }
};

export const deleteProjectEstimation = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const entry = (client.projectEstimations || []).find((x) => x.id === req.params.estId);
    if (!entry) return bad(res, 'Estimation entry not found', 404);
    client.projectEstimations = client.projectEstimations.filter((x) => x.id !== req.params.estId);
    client.markModified('projectEstimations');
    log(client, 'Estimation Removed', `Estimation for '${entry.projectTitle || entry.projectId}' removed`, 'trash', req.body?.operator);
    await client.save();
    const estList = await buildEstimationRows(client);
    return res.json({ success: true, message: 'Estimation removed', data: client, estimations: estList.rows, kpis: estList.kpis });
  } catch (ex) { return next(ex); }
};

// ---------------------------------------------------------------- PROJECT-WISE COMPLAINTS
const COMPLAINT_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
const COMPLAINT_STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed'];

const normalizeComplaintImages = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw.filter(Boolean).map((img, i) => ({
    id: qstr(img.id) || `cimg-${Date.now()}-${i}-${Math.floor(Math.random() * 1000)}`,
    name: qstr(img.name) || `image-${i + 1}`,
    type: qstr(img.type) || 'IMAGE',
    size: qstr(img.size) || fmtSizeOf(img.data || ''),
    data: String(img.data || '')
  }));
};

const readComplaint = (b = {}, base = {}) => {
  const out = { ...base };
  if (b.projectId !== undefined) out.projectId = qstr(b.projectId);
  if (b.subject !== undefined) out.subject = qstr(b.subject);
  if (b.images !== undefined) out.images = normalizeComplaintImages(b.images);
  if (b.priority !== undefined) out.priority = qstr(b.priority) || 'Medium';
  if (b.status !== undefined) out.status = qstr(b.status) || 'Open';
  if (b.reportedDate !== undefined) out.reportedDate = qstr(b.reportedDate);
  if (b.resolvedDate !== undefined) out.resolvedDate = qstr(b.resolvedDate);
  if (b.resolutionNotes !== undefined) out.resolutionNotes = qstr(b.resolutionNotes);
  return out;
};

const validateComplaint = (c, client, { requireProject = true } = {}) => {
  if (!c.subject || !String(c.subject).trim()) return 'Complaint subject is required';
  if (requireProject && !c.projectId) return 'Project is required';
  if (c.projectId && !(client.projects || []).some((p) => p.id === c.projectId)) {
    return 'Selected project does not belong to this client';
  }
  if (!COMPLAINT_PRIORITIES.includes(c.priority || 'Medium')) {
    return `Priority must be one of ${COMPLAINT_PRIORITIES.join(', ')}`;
  }
  if (!COMPLAINT_STATUSES.includes(c.status || 'Open')) {
    return `Status must be one of ${COMPLAINT_STATUSES.join(', ')}`;
  }
  const imgs = Array.isArray(c.images) ? c.images : [];
  if (imgs.length > 10) return 'Maximum 10 images allowed per complaint';
  for (let i = 0; i < imgs.length; i += 1) {
    const d = String(imgs[i]?.data || '');
    if (!/^data:image\/[a-zA-Z0-9+.-]+;base64,/i.test(d)) {
      return `Attachment ${i + 1} must be a valid image file`;
    }
    const b64 = d.split(',')[1] || '';
    if (Math.floor((b64.length * 3) / 4) > 5 * 1024 * 1024) {
      return `Image "${imgs[i].name || `#${i + 1}`}" exceeds the 5 MB size limit`;
    }
  }
  return null;
};

const nextComplaintNo = (client) => {
  const maxNum = (client.complaints || []).reduce((mx, c) => {
    const m = String(c.complaintNo || '').match(/(\d+)$/);
    return m ? Math.max(mx, Number(m[1]) || 0) : mx;
  }, 0);
  return `CMP-${String(maxNum + 1).padStart(3, '0')}`;
};

export const buildComplaintRows = (client, { projectId = '', status = '', priority = '' } = {}) => {
  const projById = new Map((client.projects || []).map((p) => [p.id, p]));
  const all = (client.complaints || []).map((x) => {
    const r = x.toObject ? x.toObject() : { ...x };
    const proj = r.projectId ? projById.get(r.projectId) : null;
    return {
      ...r,
      projectTitle: (proj && proj.title) || r.projectTitle || 'Unassigned Project',
      assignedStaffId: (proj && proj.leadEngineerId) || r.assignedStaffId || null,
      assignedTo: (proj && proj.leadEngineer) || r.assignedTo || ''
    };
  });
  const kpis = {
    total: all.length,
    open: all.filter((c) => c.status === 'Open').length,
    inProgress: all.filter((c) => c.status === 'In Progress').length,
    resolved: all.filter((c) => c.status === 'Resolved' || c.status === 'Closed').length,
    urgentHigh: all.filter((c) => (c.priority === 'Urgent' || c.priority === 'High') && c.status !== 'Resolved' && c.status !== 'Closed').length
  };
  let rows = all;
  if (projectId && projectId !== 'all') {
    rows = projectId === 'none' ? rows.filter((c) => !c.projectId) : rows.filter((c) => c.projectId === projectId);
  }
  if (status && status !== 'All') rows = rows.filter((c) => c.status === status);
  if (priority && priority !== 'All') rows = rows.filter((c) => c.priority === priority);
  rows.sort((a, b) => String(a.reportedDate || '').localeCompare(String(b.reportedDate || '')) || String(a.complaintNo || '').localeCompare(String(b.complaintNo || '')));
  return { rows, kpis };
};

export const addProjectComplaint = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const c = readComplaint(req.body || {}, {
      priority: 'Medium',
      status: 'Open',
      reportedDate: todayYmd(),
      resolvedDate: '',
      images: [],
      resolutionNotes: ''
    });
    const err = validateComplaint(c, client, { requireProject: true });
    if (err) return bad(res, err);
    const proj = (client.projects || []).find((p) => p.id === c.projectId);
    const status = c.status || 'Open';
    const entry = {
      id: `cmp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      complaintNo: nextComplaintNo(client),
      projectId: c.projectId,
      projectTitle: proj ? proj.title : '',
      subject: c.subject,
      images: Array.isArray(c.images) ? c.images : [],
      priority: c.priority || 'Medium',
      status,
      assignedStaffId: proj ? (proj.leadEngineerId || null) : null,
      assignedTo: proj ? (proj.leadEngineer || '') : '',
      reportedDate: c.reportedDate || todayYmd(),
      resolvedDate: (status === 'Resolved' || status === 'Closed') ? (c.resolvedDate || todayYmd()) : (c.resolvedDate || ''),
      resolutionNotes: c.resolutionNotes || ''
    };
    client.complaints.push(entry);
    log(client, 'Complaint Logged', `${entry.complaintNo}: '${entry.subject}' logged for '${entry.projectTitle}'`, 'warn', req.body?.operator);
    await client.save();
    const cmpList = buildComplaintRows(client);
    return res.status(201).json({ success: true, message: `${entry.complaintNo} logged`, data: client, complaints: cmpList.rows, kpis: cmpList.kpis });
  } catch (ex) { return next(ex); }
};

export const updateProjectComplaint = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const entry = (client.complaints || []).find((x) => x.id === req.params.cmpId);
    if (!entry) return bad(res, 'Complaint not found', 404);
    const merged = readComplaint(req.body || {}, entry.toObject());
    const err = validateComplaint(merged, client, { requireProject: Boolean(req.body?.projectId !== undefined || entry.projectId) });
    if (err) return bad(res, err);
    const proj = merged.projectId ? (client.projects || []).find((p) => p.id === merged.projectId) : null;
    const status = merged.status || entry.status || 'Open';
    const isClosed = status === 'Resolved' || status === 'Closed';
    Object.assign(entry, {
      projectId: merged.projectId || '',
      projectTitle: proj ? proj.title : (merged.projectTitle || entry.projectTitle || ''),
      subject: merged.subject,
      images: Array.isArray(merged.images) ? merged.images : (entry.images || []),
      priority: merged.priority || 'Medium',
      status,
      assignedStaffId: proj ? (proj.leadEngineerId || null) : (entry.assignedStaffId || null),
      assignedTo: proj ? (proj.leadEngineer || '') : (entry.assignedTo || ''),
      reportedDate: merged.reportedDate || entry.reportedDate || todayYmd(),
      resolvedDate: isClosed ? (merged.resolvedDate || entry.resolvedDate || todayYmd()) : (req.body?.resolvedDate !== undefined ? merged.resolvedDate : ''),
      resolutionNotes: merged.resolutionNotes || ''
    });
    client.markModified('complaints');
    log(client, 'Complaint Updated', `${entry.complaintNo}: marked ${entry.status}`, 'edit', req.body?.operator);
    await client.save();
    const cmpList = buildComplaintRows(client);
    return res.json({ success: true, message: `${entry.complaintNo} updated`, data: client, complaints: cmpList.rows, kpis: cmpList.kpis });
  } catch (ex) { return next(ex); }
};

export const deleteProjectComplaint = async (req, res, next) => {
  try {
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    const entry = (client.complaints || []).find((x) => x.id === req.params.cmpId);
    if (!entry) return bad(res, 'Complaint not found', 404);
    client.complaints = client.complaints.filter((x) => x.id !== req.params.cmpId);
    client.markModified('complaints');
    log(client, 'Complaint Removed', `${entry.complaintNo} deleted`, 'trash', req.body?.operator);
    await client.save();
    const cmpList = buildComplaintRows(client);
    return res.json({ success: true, message: `${entry.complaintNo} deleted`, data: client, complaints: cmpList.rows, kpis: cmpList.kpis });
  } catch (ex) { return next(ex); }
};

// ---------------------------------------------------------------- PAGINATED EMBEDDED LISTS
const LISTS = {
  websites: 'websites',
  social: 'social',
  credentials: 'credentials',
  projects: 'projects',
  complaints: 'complaints',
  estimations: 'projectEstimations',
  pnl: 'pnl',
  invoices: 'invoices',
  payments: 'payments',
  expenses: 'expenses',
  documents: 'documents',
  contacts: 'contacts',
  tickets: 'tickets',
  timeline: 'timeline',
  monthlySchedule: 'monthlySchedule'
};

const LIST_SECTION_MAP = {
  websites: 'Projects',
  social: 'Social',
  credentials: 'Credentials',
  projects: 'Projects',
  complaints: 'Complaints',
  estimations: 'Estimations',
  pnl: 'Pnl',
  invoices: 'Invoices',
  payments: 'Payments',
  expenses: 'Expenses',
  documents: 'Documents',
  contacts: 'General',
  timeline: 'General',
  monthlySchedule: 'Billing'
};

const clientLedgerMatchers = (client, extraNameField = '') => {
  const idCandidates = [client.clientId, client._id ? client._id.toString() : ''].map((v) => String(v || '').trim()).filter(Boolean);
  const nameCandidates = [client.company, client.name].map((v) => String(v || '').trim()).filter(Boolean);
  const nameRxList = [...new Set(nameCandidates)].map((n) => new RegExp(`^${escapeRegex(n)}$`, 'i'));
  const orClauses = [];
  if (idCandidates.length) orClauses.push({ clientId: { $in: idCandidates } });
  if (nameRxList.length) {
    const nameMatch = extraNameField
      ? { $or: [{ clientName: { $in: nameRxList } }, { [extraNameField]: { $in: nameRxList } }] }
      : { clientName: { $in: nameRxList } };
    orClauses.push({
      $and: [
        { $or: [{ clientId: '' }, { clientId: null }, { clientId: { $exists: false } }] },
        nameMatch
      ]
    });
  }
  return { idCandidates, nameRxList, orClauses };
};

export const fetchClientExpenses = async (client, reqUser, { q = '', category = '', branch = '' } = {}) => {
  const { orClauses } = clientLedgerMatchers(client);
  if (!orClauses.length) {
    return { rows: [], kpis: { totalAmount: 0, count: 0, filteredAmount: 0, filteredCount: 0, categories: [] } };
  }

  const brCheck = branchScopeMongoFilter(reqUser, branch);
  if (brCheck.unauthorized) {
    return { rows: [], kpis: { totalAmount: 0, count: 0, filteredAmount: 0, filteredCount: 0, categories: [] } };
  }

  const baseFilter = {
    expenseType: 'Client',
    $or: orClauses,
    ...(brCheck.filter ? { branch: brCheck.filter } : {})
  };

  const allDocs = await Expense.find(baseFilter).sort({ date: 1, createdAt: 1 }).lean();
  const categories = [...new Set(allDocs.map((e) => e.category).filter(Boolean))].sort();
  const totalAmount = Math.round(allDocs.reduce((s, e) => s + (Number(e.amount) || 0), 0) * 100) / 100;

  let filtered = allDocs;
  const catFilter = qstr(category);
  if (catFilter && catFilter !== 'All') {
    filtered = filtered.filter((e) => String(e.category || '').toLowerCase() === catFilter.toLowerCase());
  }
  const search = qstr(q);
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filtered = filtered.filter((e) =>
      [e.purpose, e.name, e.category, e.paymentMode, e.branch, e.notes, e.clientName].some((v) => rx.test(String(v || '')))
    );
  }
  const filteredAmount = Math.round(filtered.reduce((s, e) => s + (Number(e.amount) || 0), 0) * 100) / 100;

  return {
    rows: filtered,
    kpis: {
      totalAmount,
      count: allDocs.length,
      filteredAmount,
      filteredCount: filtered.length,
      categories
    }
  };
};

export const mergeFinanceInvoicesForClient = async (client) => {
  const embedded = (client.invoices || []).map((x) => {
    const r = x.toObject ? x.toObject() : { ...x };
    const amt = Number(r.totalAmount ?? r.amount ?? r.total ?? 0);
    const paid = Number(r.paidAmount ?? r.paid ?? 0);
    return { ...r, totalAmount: amt, amount: amt, total: amt, paidAmount: paid, paid };
  });

  const projects = Array.isArray(client.projects) ? client.projects : [];
  const resolveProjId = (pname) => {
    if (!pname) return '';
    const hit = projects.find((p) =>
      p.id === pname || p.title === pname || String(p.title || '').toLowerCase() === String(pname).toLowerCase()
    );
    return hit ? hit.id : '';
  };
  const taxModeOf = (inv) => {
    if (inv.gstCategory === 'B2B') return 'B2B Registered';
    if (inv.gstCategory === 'B2C') return 'B2C Retail';
    if (inv.gstCategory === 'Export LUT' || inv.gstType === 'Export LUT') return 'Export LUT';
    return 'Without GST';
  };

  let mappedInvs = [];
  const matchClauses = [
    client.clientId ? { clientId: client.clientId } : null,
    client.name ? { clientName: client.name } : null,
    client.company ? { clientName: client.company } : null
  ].filter(Boolean);

  if (matchClauses.length) {
    const invList = await Invoice.find({ $or: matchClauses }).sort({ issueDate: 1, createdAt: 1 });
    mappedInvs = invList.map((inv) => {
      const totalAmt = Number(inv.totalAmount ?? inv.subtotal ?? 0);
      const paidAmt = Number(inv.paidAmount ?? 0);
      return {
        id: inv._id.toString(),
        no: inv.invoiceNumber,
        invoiceNumber: inv.invoiceNumber,
        title: inv.title || inv.projectName || 'Commercial Invoice',
        issueDate: inv.issueDate,
        date: inv.issueDate,
        dueDate: inv.dueDate,
        amount: totalAmt,
        total: totalAmt,
        totalAmount: totalAmt,
        paidAmount: paidAmt,
        paid: paidAmt,
        balance: Number(inv.balance ?? Math.max(0, totalAmt - paidAmt)),
        taxMode: taxModeOf(inv),
        gstCategory: inv.gstCategory,
        gstType: inv.gstType,
        subtotal: Number(inv.subtotal ?? totalAmt),
        gstRate: Number(inv.gstRate ?? 0),
        gstAmount: Number(inv.gstAmount ?? 0),
        items: inv.items || [],
        status: inv.status,
        paymentMode: inv.paymentMode || '',
        paymentRef: inv.paymentRef || '',
        paidDate: inv.updatedAt ? new Date(inv.updatedAt).toISOString().slice(0, 10) : (inv.issueDate || ''),
        projectName: inv.projectName || '',
        projectId: resolveProjId(inv.projectName),
        isFinanceInvoice: true
      };
    });
  }

  const existingNos = new Set(mappedInvs.map((i) => i.no || i.invoiceNumber).filter(Boolean));
  const { orClauses: inwardOr } = clientLedgerMatchers(client, 'customer');
  if (inwardOr.length) {
    const salesList = await SalesInvoice.find({
      inwardType: 'Client',
      status: { $ne: 'Cancelled' },
      $or: inwardOr
    }).sort({ invoiceDate: 1, createdAt: 1 });
    for (const s of salesList) {
      if (s.invoiceNumber && existingNos.has(s.invoiceNumber)) continue;
      const totalAmt = Number(s.grandTotal ?? s.subtotal ?? 0);
      const paidAmt = Number(s.paidAmount ?? (s.status === 'Paid' ? totalAmt : 0));
      const bal = Number(s.outstandingAmount ?? Math.max(0, totalAmt - paidAmt));
      const rawItemDesc = String((s.items && s.items[0] && s.items[0].productService) || '').trim();
      const desc = String(s.purpose || '').trim() || (rawItemDesc && !/^inward receipt$/i.test(rawItemDesc) ? rawItemDesc : '');
      mappedInvs.push({
        id: s._id.toString(),
        no: s.invoiceNumber,
        invoiceNumber: s.invoiceNumber,
        title: desc,
        issueDate: s.invoiceDate || '',
        date: s.invoiceDate || '',
        dueDate: s.dueDate || s.invoiceDate || '',
        amount: totalAmt,
        total: totalAmt,
        totalAmount: totalAmt,
        paidAmount: paidAmt,
        paid: paidAmt,
        balance: bal,
        taxMode: Number(s.tax) > 0 ? 'Inward (GST)' : (s.category || 'Accounts Inward'),
        gstCategory: Number(s.tax) > 0 ? 'Inward GST' : 'N/A',
        gstType: Number(s.tax) > 0 ? 'GST' : 'Exempted',
        subtotal: Number(s.subtotal ?? totalAmt),
        gstRate: 0,
        gstAmount: Number(s.tax ?? 0),
        items: (s.items || []).map((it, idx) => ({
          sNo: idx + 1,
          description: it.productService || desc,
          price: Number(it.rate ?? totalAmt),
          qty: Number(it.quantity ?? 1),
          total: Number(it.subtotal ?? totalAmt)
        })),
        status: s.status || 'Paid',
        paymentMode: s.paymentMode || '',
        paymentRef: [s.category, s.purpose].filter(Boolean).join(' · '),
        paidDate: s.invoiceDate || (s.updatedAt ? new Date(s.updatedAt).toISOString().slice(0, 10) : ''),
        projectName: s.projectName || '',
        projectId: s.projectId || resolveProjId(s.projectName),
        isSalesInvoice: true
      });
      if (s.invoiceNumber) existingNos.add(s.invoiceNumber);
    }
  }

  for (const r of embedded) {
    if (!existingNos.has(r.no || r.invoiceNumber)) {
      mappedInvs.push(r);
    }
  }

  mappedInvs.sort((a, b) => String(a.issueDate || a.date || '').localeCompare(String(b.issueDate || b.date || '')));

  const totalBilled = mappedInvs.reduce((s, i) => s + (Number(i.totalAmount) || 0), 0);
  const invPaid = mappedInvs.reduce((s, i) => s + (Number(i.paidAmount) || (i.status === 'Paid' ? Number(i.totalAmount) || 0 : 0)), 0);
  const paidInvCount = mappedInvs.filter((i) => (Number(i.paidAmount) || 0) > 0 || i.status === 'Paid').length;
  const paySum = (client.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const totalPaid = Math.max(invPaid, paySum);
  const totalOutstanding = Math.max(0, totalBilled - totalPaid);
  const settlementCount = Math.max(paidInvCount, (client.payments || []).length);

  return {
    invoices: mappedInvs,
    financialSummary: mappedInvs.length > 0
      ? { totalBilled, totalPaid, totalOutstanding, settlementCount }
      : (client.financialSummary && client.financialSummary.toObject
          ? client.financialSummary.toObject()
          : (client.financialSummary || { totalBilled: 0, totalPaid: 0, totalOutstanding: 0 }))
  };
};

export const buildClientPnlReport = async (client, reqUser, { branch = '' } = {}) => {
  let mergedInvoices = [];
  let summary = { totalBilled: 0, totalPaid: 0, totalOutstanding: 0 };
  try {
    const merged = await mergeFinanceInvoicesForClient(client);
    mergedInvoices = merged.invoices || [];
    summary = merged.financialSummary || summary;
  } catch (err) {
    mergedInvoices = (client.invoices || []).map((x) => (x.toObject ? x.toObject() : x));
  }

  let estRows = [];
  try {
    const estRes = await buildEstimationRows(client);
    estRows = estRes.rows || [];
  } catch (err) {}
  const estByProj = new Map(estRows.map((r) => [String(r.projectId || ''), r]));

  const expRes = await fetchClientExpenses(client, reqUser, { branch });
  const allExpenses = expRes.rows || [];

  const projects = Array.isArray(client.projects) ? client.projects : [];
  const projBuckets = new Map();
  projects.forEach((p) => {
    const pid = String(p.id || '').trim();
    if (!pid) return;
    projBuckets.set(pid, {
      id: pid,
      kind: 'project',
      title: p.title || 'Untitled Project',
      sub: p.status || 'Active',
      invoiced: 0,
      received: 0,
      expenses: 0
    });
  });

  // Include estimations even if their project was removed/renamed
  estRows.forEach((est) => {
    const pid = String(est.projectId || '').trim();
    if (pid && !projBuckets.has(pid)) {
      projBuckets.set(pid, {
        id: pid,
        kind: 'project',
        title: est.projectTitle || 'Untitled Project',
        sub: est.projectStatus || 'Estimated',
        invoiced: 0,
        received: 0,
        expenses: 0
      });
    }
  });

  let unassignedInvoiced = 0;
  let unassignedReceived = 0;
  let allocatedInvPaid = 0;

  for (const inv of mergedInvoices) {
    const amt = Number(inv.totalAmount) || 0;
    const paid = Number(inv.paidAmount) || (inv.status === 'Paid' ? amt : 0);
    allocatedInvPaid += paid;
    const pid = String(inv.projectId || '').trim();
    if (pid && projBuckets.has(pid)) {
      const b = projBuckets.get(pid);
      b.invoiced = r2(b.invoiced + amt);
      b.received = r2(b.received + paid);
    } else {
      unassignedInvoiced = r2(unassignedInvoiced + amt);
      unassignedReceived = r2(unassignedReceived + paid);
    }
  }

  // Reconcile any extra paid receipts (e.g. direct payments / paid monthly billing rows not on invoices)
  const extraPaid = Math.max(0, r2((Number(summary.totalPaid) || 0) - allocatedInvPaid));
  if (extraPaid > 0) {
    unassignedReceived = r2(unassignedReceived + extraPaid);
    if (unassignedInvoiced < unassignedReceived) {
      unassignedInvoiced = r2(unassignedInvoiced + extraPaid);
    }
  }

  // Allocate client expenses to matching project when explicitly tagged or mentioned cleanly; rest -> general client overhead
  const matchers = Array.from(projBuckets.values()).map((b) => ({
    id: b.id,
    titleLower: String(b.title || '').trim().toLowerCase()
  })).filter((m) => m.titleLower.length >= 3);

  let unassignedExpenses = 0;
  for (const ex of allExpenses) {
    const amt = Number(ex.amount) || 0;
    let targetId = ex.projectId ? String(ex.projectId).trim() : '';
    if (!targetId || !projBuckets.has(targetId)) {
      const hay = `${ex.purpose || ''} ${ex.name || ''} ${ex.notes || ''}`.toLowerCase();
      const hits = matchers.filter((m) => hay.includes(m.titleLower));
      targetId = hits.length === 1 ? hits[0].id : '';
    }
    if (targetId && projBuckets.has(targetId)) {
      const b = projBuckets.get(targetId);
      b.expenses = r2(b.expenses + amt);
    } else {
      unassignedExpenses = r2(unassignedExpenses + amt);
    }
  }

  const buildRow = (id, kind, title, sub, estimated, invoiced, received, expenses) => {
    const pending = r2(Math.max(0, invoiced - received));
    const netPnl = r2(received - expenses);
    const billedPnl = r2(invoiced - expenses);
    const estRemaining = estimated > 0 ? r2(estimated - invoiced) : 0;
    const marginPct = received > 0 ? r2((netPnl / received) * 100) : (expenses > 0 ? -100 : 0);
    return {
      id,
      kind,
      title,
      sub,
      estimated: r2(estimated),
      invoiced: r2(invoiced),
      received: r2(received),
      pending,
      expenses: r2(expenses),
      netPnl,
      billedPnl,
      estRemaining,
      marginPct
    };
  };

  const rows = [];
  projBuckets.forEach((b, pid) => {
    const est = estByProj.get(pid);
    rows.push(buildRow(
      b.id,
      b.kind,
      b.title,
      b.sub,
      Number(est?.totalEstimation || 0),
      b.invoiced,
      b.received,
      b.expenses
    ));
  });

  if (unassignedInvoiced > 0 || unassignedReceived > 0 || unassignedExpenses > 0 || rows.length === 0) {
    rows.push(buildRow(
      '__general_client__',
      'general',
      'General Client Inward & Expenses',
      'Retainers, unlinked invoices & general client overhead',
      0,
      unassignedInvoiced,
      unassignedReceived,
      unassignedExpenses
    ));
  }

  const totalEstimation = r2(rows.reduce((s, r) => s + r.estimated, 0));
  const totalInvoiced = r2(rows.reduce((s, r) => s + r.invoiced, 0));
  const totalInward = r2(rows.reduce((s, r) => s + r.received, 0));
  const totalPending = r2(rows.reduce((s, r) => s + r.pending, 0));
  const totalExpenses = r2(expRes.kpis.totalAmount || rows.reduce((s, r) => s + r.expenses, 0));
  const netProfit = r2(totalInward - totalExpenses);
  const billedNetProfit = r2(totalInvoiced - totalExpenses);
  const marginPct = totalInward > 0 ? r2((netProfit / totalInward) * 100) : (totalExpenses > 0 ? -100 : 0);

  return {
    rows,
    kpis: {
      totalEstimation,
      totalInvoiced,
      totalInward,
      totalPending,
      totalExpenses,
      netProfit,
      billedNetProfit,
      estimationGap: r2(totalInvoiced - totalEstimation),
      marginPct,
      projectCount: projects.length,
      expensesCount: expRes.kpis.count || 0
    }
  };
};

// GET /:id/lists/:name?page=&limit=&projectId=
export const getClientList = async (req, res, next) => {
  try {
    const key = LISTS[req.params.name];
    if (!key) return bad(res, 'Unknown list', 404);
    const reqSection = LIST_SECTION_MAP[req.params.name];
    if (reqSection && req.user && !clientSectionAllowed(req.user, reqSection)) {
      return res.status(403).json({
        success: false,
        code: 'CLIENT_SECTION_RESTRICTED',
        section: reqSection,
        message: `Access restricted: Your role does not permit the '${reqSection}' Client section.`
      });
    }
    const client = await findClient(req.params.id);
    if (!client) return bad(res, 'Client not found', 404);
    if (req.user && !canUserAccessBranch(req.user, client.branch)) {
      return res.status(403).json({ success: false, code: 'BRANCH_ACCESS_DENIED', message: 'Access restricted: client belongs to another branch.' });
    }
    if (key === 'expenses') {
      const expRes = await fetchClientExpenses(client, req.user, {
        q: req.query.q,
        category: req.query.category,
        branch: req.query.branch
      });
      return res.json({ success: true, data: expRes.rows, total: expRes.rows.length, kpis: expRes.kpis });
    }
    if (key === 'projectEstimations') {
      const estRes = await buildEstimationRows(client);
      const rows = filterRowsByQuery(estRes.rows, req.query.q, ['projectTitle', 'projectStatus', 'gstMode', 'notes']);
      return res.json({ success: true, data: rows, total: rows.length, kpis: estRes.kpis });
    }
    if (key === 'pnl') {
      const pnlRes = await buildClientPnlReport(client, req.user, {
        branch: req.query.branch
      });
      const rows = filterRowsByQuery(pnlRes.rows, req.query.q, ['title', 'sub', 'status']);
      return res.json({ success: true, data: rows, total: rows.length, kpis: pnlRes.kpis });
    }
    if (key === 'complaints') {
      const cmpRes = buildComplaintRows(client, {
        projectId: qstr(req.query.projectId),
        status: qstr(req.query.status),
        priority: qstr(req.query.priority)
      });
      const rows = filterRowsByQuery(cmpRes.rows, req.query.q, ['complaintNo', 'projectTitle', 'title', 'category', 'reportedBy', 'priority', 'status', 'notes']);
      return res.json({ success: true, data: rows, total: rows.length, kpis: cmpRes.kpis });
    }
    if (key === 'payments') {
      const direct = (client.payments || []).map((x) => (x.toObject ? x.toObject() : { ...x }));
      const seenRefs = new Set(direct.map((d) => String(d.receiptId || '').trim()).filter(Boolean));
      const txns = [...direct];
      try {
        const merged = await mergeFinanceInvoicesForClient(client);
        for (const inv of (merged.invoices || [])) {
          const paidAmt = Number(inv.paidAmount) || (inv.status === 'Paid' ? Number(inv.totalAmount) || 0 : 0);
          if (paidAmt <= 0) continue;
          const refKey = String(inv.invoiceNumber || '').trim();
          if (refKey && seenRefs.has(refKey)) continue;
          txns.push({
            id: `invpay-${inv.id || inv._id}`,
            receiptId: refKey || String(inv.id || inv._id),
            paymentDate: inv.paidDate || inv.issueDate || '',
            paymentChannel: inv.paymentMode || 'Invoice Settlement',
            bankReference: inv.paymentRef || inv.projectName || '—',
            amount: r2(paidAmt)
          });
        }
      } catch (err) {}
      for (const b of (client.monthlySchedule || [])) {
        if (b.status !== 'Paid' || !(Number(b.totalAmount) > 0)) continue;
        const refKey = `BILL-${b.month}`;
        if (seenRefs.has(refKey)) continue;
        txns.push({
          id: `billpay-${b.id || b.month}`,
          receiptId: refKey,
          paymentDate: b.paidDate || b.dueDate || b.month || '',
          paymentChannel: 'Monthly Billing',
          bankReference: b.notes || b.month || '—',
          amount: r2(b.totalAmount)
        });
      }
      txns.sort((a, b) => String(a.paymentDate || '').localeCompare(String(b.paymentDate || '')));
      const filteredTxns = filterRowsByQuery(txns, req.query.q, ['receiptId', 'paymentDate', 'paymentChannel', 'bankReference']);
      return res.json({ success: true, data: filteredTxns, total: filteredTxns.length });
    }
    let rows = (client[key] || []).map((x) => (x.toObject ? x.toObject() : x));
    if (key === 'invoices') {
      try {
        const merged = await mergeFinanceInvoicesForClient(client);
        rows = merged.invoices;
      } catch (err) {}

      if (req.query.projectId) {
        rows = req.query.projectId === 'none' ? rows.filter((x) => !x.projectId) : rows.filter((x) => x.projectId === req.query.projectId);
      }
    }
    const QUERY_FIELDS = {
      social: ['name', 'handle', 'desc', 'href', 'status'],
      credentials: ['serviceType', 'type', 'service', 'url', 'username', 'notes'],
      projects: ['id', 'title', 'description', 'domain', 'leadEngineer', 'status'],
      invoices: ['invoiceNumber', 'projectName', 'taxMode', 'status', 'paymentMode'],
      documents: ['name', 'category', 'type', 'notes']
    };
    if (QUERY_FIELDS[key]) rows = filterRowsByQuery(rows, req.query.q, QUERY_FIELDS[key]);
    if (key === 'documents') rows = rows.map(({ data, ...rest }) => ({ ...rest, hasFile: !!data })); // never ship file bytes in a list
    return res.json({ success: true, data: rows, total: rows.length });
  } catch (e) { return next(e); }
};

void paginateArray;

// ---------------------------------------------------------------- DOCUMENT ROWS FROM THE REGISTER / EDIT PAGE
const fmtSizeOf = (data) => {
  const b64 = String(data).split(',')[1] || '';
  const bytes = Math.floor((b64.length * 3) / 4);
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

/** Validate rows coming from the client form: [{ id?, name, data?, type?, size? }]. Returns an error string or null. */
export const validateDocumentRows = (rows) => {
  if (!Array.isArray(rows)) return 'documents must be a list';
  for (const r of rows) {
    if (!r || !String(r.name || '').trim()) return 'Every document needs a name';
    if (!r.id && !r.data && (!r.url || r.url === '#')) return `Document '${r.name}' needs an uploaded file`;
    if (r.data && !/^data:[^;]+;base64,/.test(r.data)) return `Document '${r.name}' has an invalid file`;
  }
  return null;
};

/** Make client.documents match the rows: keep + rename existing (same id), add new, drop the rest. */
export const syncDocumentRows = (client, rows) => {
  const existing = new Map(client.documents.map((d) => [d.id, d.toObject()]));
  const today = new Date().toISOString().slice(0, 10);
  client.documents = rows.map((r, i) => {
    const old = r.id ? existing.get(r.id) : null;
    if (old) {
      return {
        ...old,
        name: String(r.name).trim(),
        ...(r.fileName ? { fileName: r.fileName } : {}),
        ...(r.url && r.url !== '#' ? { url: r.url } : {}),
        ...(r.data ? { data: r.data, size: fmtSizeOf(r.data), type: r.type || old.type, uploadedAt: today } : {})
      };
    }
    return {
      id: r.id || `doc-${Date.now()}-${i}-${Math.floor(Math.random() * 1000)}`,
      name: String(r.name).trim(),
      category: r.category || 'Other',
      type: r.type || 'FILE',
      size: r.data ? fmtSizeOf(r.data) : (r.size || '—'),
      uploadedAt: today,
      url: r.url || '#',
      fileName: r.fileName || '',
      data: r.data || ''
    };
  });
};
