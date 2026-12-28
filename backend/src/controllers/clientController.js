import mongoose from 'mongoose';
import Client from '../models/Client.js';
import ServiceType from '../models/ServiceType.js';
import { regenerateSchedule, validateBillingSettings, validateDocumentRows, syncDocumentRows, mergeFinanceInvoicesForClient, fetchClientExpenses } from './clientSubController.js';
import { qstr, escapeRegex } from '../middleware/sanitize.js';
import { validateBranchSelection, parseBranchQueryFilter, branchMatchFilter, resolveUserBranchScope, canUserAccessBranch, canUserWriteBranch, resolveScopedWriteBranch } from '../utils/branchHelper.js';
import { isPageOwnOnly, clientSectionAllowed } from '../middleware/rbac.js';
import { CLIENT_SECTION_IDS } from '../config/pages.js';
import { demoSeedEnabled } from '../utils/demoSeed.js';

function scopeClientObjectByRole(obj, user) {
  if (!obj) return obj;
  const allowed = CLIENT_SECTION_IDS.filter((sec) => clientSectionAllowed(user, sec));
  const allowSet = new Set(allowed);
  obj.allowedClientSections = allowed;
  if (!allowSet.has('Projects') && !allowSet.has('Websites')) obj.websites = [];
  if (!allowSet.has('Social')) obj.social = [];
  if (!allowSet.has('Credentials')) obj.credentials = [];
  if (!allowSet.has('Projects')) obj.projects = [];
  if (!allowSet.has('Complaints')) obj.complaints = [];
  if (!allowSet.has('Invoices')) {
    obj.invoices = [];
    if (obj.financialSummary && typeof obj.financialSummary === 'object') {
      obj.financialSummary.totalBilled = null;
      obj.financialSummary.totalOutstanding = null;
    }
  }
  if (!allowSet.has('Payments')) {
    obj.payments = [];
    if (obj.financialSummary && typeof obj.financialSummary === 'object') {
      obj.financialSummary.totalPaid = null;
      obj.financialSummary.totalOutstanding = null;
    }
  }
  if (!allowSet.has('Billing')) {
    obj.monthlySchedule = [];
    obj.monthlyBilling = null;
  }
  if (!allowSet.has('Estimations')) obj.projectEstimations = [];
  if (!allowSet.has('Expenses')) {
    if (obj.financialSummary && typeof obj.financialSummary === 'object') {
      obj.financialSummary.totalExpenses = null;
      obj.financialSummary.expensesCount = null;
    }
  }
  if (!allowSet.has('Documents')) {
    obj.documents = [];
    obj.agreementDocument = {};
  }
  if (!allowSet.has('General')) {
    obj.contacts = [];
    obj.timeline = [];
    obj.email = '';
    obj.phone = '';
    obj.gstNumber = '';
    obj.panNumber = '';
    obj.address = '';
    obj.notes = '';
  }
  return obj;
}

const isOwnClient = (client, user) => {
  if (!client || !user) return false;
  if (client.createdBy && user.id && String(client.createdBy).toLowerCase() === String(user.id).toLowerCase()) {
    return true;
  }
  const mgr = String(client.accountManager || '').trim().toLowerCase();
  const candidates = [user.name, user.username, user.email].filter(Boolean).map((v) => String(v).trim().toLowerCase());
  return Boolean(mgr && candidates.includes(mgr));
};

// Default Seed Clients matching clean specification data
export const SEED_CLIENTS = [];

// GET /api/clients
export const getAllClients = async (req, res, next) => {
  try {
    const category = qstr(req.query.category);
    const brScope = resolveUserBranchScope(req.user, req.query.branch);
    if (brScope.unauthorized) {
      return res.status(200).json({
        success: true,
        message: 'Clients retrieved successfully',
        data: [],
        kpis: { totalClients: 0, activeClients: 0, retentionRate: 100, enterpriseAccounts: 0, smbAccounts: 0, totalBilled: 0, totalPaid: 0 }
      });
    }
    const branchFilter = brScope.filterBranch;
    const q = qstr(req.query.q);
    let query = {};

    if (category && category !== 'All' && category !== 'all') {
      query.category = new RegExp(`^${escapeRegex(category)}$`, 'i');
    }

    if (branchFilter) {
      const bf = branchMatchFilter(branchFilter);
      if (bf) query.branch = bf;
    }

    if (q && q.trim()) {
      const regex = new RegExp(escapeRegex(q.trim()), 'i');
      query.$or = [
        { company: regex },
        { name: regex },
        { email: regex },
        { gstNumber: regex },
        { city: regex },
        { branch: regex }
      ];
    }

    let clients = await Client.find(query).select('-documents.data -agreementDocument.data').sort({ createdAt: -1 });

    // Auto-seed only when demo seeding is explicitly enabled
    if (clients.length === 0 && !category && !q && !branchFilter && demoSeedEnabled()) {
      await Client.insertMany(SEED_CLIENTS);
      clients = await Client.find().select('-documents.data -agreementDocument.data').sort({ createdAt: -1 });
    }

    clients = clients.filter((c) => canUserAccessBranch(req.user, c.branch));
    if (isPageOwnOnly(req.user, '/clients')) {
      clients = clients.filter((c) => isOwnClient(c, req.user));
    }

    // Portfolio KPI Telemetry (scoped by active branch filter + user branch scope)
    const kpiFilter = branchFilter ? branchMatchFilter(branchFilter) : null;
    const kpiScope = kpiFilter
      ? await Client.find({ branch: kpiFilter })
      : (await Client.find()).filter((c) => canUserAccessBranch(req.user, c.branch));
    const totalCount = kpiScope.length;
    const activeCount = kpiScope.filter(c => c.status === 'Active').length;
    const enterpriseCount = kpiScope.filter(c => c.category === 'Enterprise').length;
    const smbCount = kpiScope.filter(c => c.category === 'SMB' || c.category === 'Startup').length;

    const canInv = clientSectionAllowed(req.user, 'Invoices');
    const canPay = clientSectionAllowed(req.user, 'Payments');
    const scopedClients = clients.map((c) => scopeClientObjectByRole(c.toObject ? c.toObject() : { ...c }, req.user));

    res.status(200).json({
      success: true,
      message: 'Clients retrieved successfully',
      data: scopedClients,
      kpis: {
        totalClients: totalCount,
        activeClients: activeCount,
        retentionRate: totalCount > 0 ? Math.round((activeCount / totalCount) * 100) : 100,
        enterpriseAccounts: enterpriseCount,
        smbAccounts: smbCount,
        totalBilled: canInv ? kpiScope.reduce((sum, c) => sum + ((c.financialSummary && c.financialSummary.totalBilled) || 0), 0) : null,
        totalPaid: canPay ? kpiScope.reduce((sum, c) => sum + ((c.financialSummary && c.financialSummary.totalPaid) || 0), 0) : null
      }
    });
  } catch (error) {
    next(error);
  }
};

function hydrateClientPrimaryFields(clientObj) {
  if (!clientObj || typeof clientObj !== 'object') return clientObj;
  const contacts = Array.isArray(clientObj.contacts) ? clientObj.contacts : [];
  const primaryContact = contacts.find((ct) => ct && ct.isPrimary) || contacts[0] || null;
  if (primaryContact) {
    ['name', 'email', 'phone'].forEach((k) => {
      if (!String(clientObj[k] || '').trim() && String(primaryContact[k] || '').trim()) {
        clientObj[k] = String(primaryContact[k]).trim();
      }
    });
  }
  const websites = Array.isArray(clientObj.websites) ? clientObj.websites : [];
  const primaryWebsite = websites.find((w) => w && String(w.domain || '').trim()) || null;
  if (!String(clientObj.website || '').trim() && primaryWebsite) {
    clientObj.website = String(primaryWebsite.domain).trim();
  }
  return clientObj;
}

// GET /api/clients/:id
export const getClientById = async (req, res, next) => {
  try {
    const { id } = req.params;
    let client = await Client.findOne({
      $or: [
        { clientId: id },
        ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])
      ]
    });

    if (!client) {
      return res.status(404).json({
        success: false,
        message: `Client '${id}' not found`
      });
    }
    if (!canUserAccessBranch(req.user, client.branch)) {
      return res.status(403).json({ success: false, code: 'BRANCH_ACCESS_DENIED', message: 'Access restricted: client belongs to another branch.' });
    }
    if (isPageOwnOnly(req.user, '/clients') && !isOwnClient(client, req.user)) {
      return res.status(403).json({ success: false, code: 'OWN_ONLY_RESTRICTED', message: 'Access restricted: you can only view your own clients.' });
    }

    const clientData = client.toObject();
    [
      'contacts', 'websites', 'social', 'credentials', 'projects',
      'invoices', 'payments', 'tickets', 'documents', 'timeline', 'monthlySchedule'
    ].forEach((sec) => {
      if (!Array.isArray(clientData[sec])) clientData[sec] = [];
    });

    try {
      const merged = await mergeFinanceInvoicesForClient(clientData);
      clientData.invoices = merged.invoices;
      clientData.financialSummary = merged.financialSummary;
    } catch {}
    try {
      const expSummary = await fetchClientExpenses(clientData, req.user);
      clientData.financialSummary = {
        ...(clientData.financialSummary || { totalBilled: 0, totalPaid: 0, totalOutstanding: 0 }),
        totalExpenses: expSummary.kpis.totalAmount,
        expensesCount: expSummary.kpis.count
      };
    } catch {}

    scopeClientObjectByRole(clientData, req.user);
    hydrateClientPrimaryFields(clientData);

    res.status(200).json({
      success: true,
      message: 'Client 360 profile retrieved successfully',
      data: clientData
    });
  } catch (error) {
    next(error);
  }
};

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
// Format checks shared by create + update. Returns an error message or null.
// Empty values are skipped here (required-ness is enforced separately).
// GSTIN may also be a non-registered marker such as "EXEMPT-EXPORT-LUT" / "URD".
const validateClientContact = ({ email, phone, gstNumber }) => {
  if (email !== undefined && email !== '' && !EMAIL_RE.test(String(email).trim())) return 'Email address is not valid';
  if (phone !== undefined && phone !== '') {
    const digits = String(phone).replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return 'Phone number must contain 7 to 15 digits';
  }
  if (gstNumber !== undefined && gstNumber !== '') {
    const g = String(gstNumber).trim().toUpperCase();
    if (!GSTIN_RE.test(g) && !/^(EXEMPT|URD|UNREGISTERED|NA|N\/A)/.test(g)) return 'GSTIN must be a valid 15-character GST number (or marked exempt/unregistered)';
  }
  return null;
};

// POST /api/clients
export const createClient = async (req, res, next) => {
  try {
    const {
      company,
      name = '',
      email = '',
      phone = '',
      category = '',
      branch,
      status = 'Active',
      gstNumber = '',
      panNumber = '',
      address = '',
      city = '',
      accountManager = req.user?.name || '',
      website = '',
      logo = '',
      notes = '',
      industry,
      agreementFrom = '',
      agreementTo = '',
      agreementDocument = {},
      monthlyBilling,
      documents: documentRows
    } = req.body;

    if (documentRows !== undefined) {
      const dErr = validateDocumentRows(documentRows);
      if (dErr) return res.status(400).json({ success: false, message: dErr });
    }

    if (monthlyBilling) {
      const bErr = validateBillingSettings(monthlyBilling);
      if (bErr) return res.status(400).json({ success: false, message: bErr });
    }

    if (agreementFrom && agreementTo && agreementTo < agreementFrom) {
      return res.status(400).json({ success: false, message: 'Agreement end date cannot be before the start date' });
    }

    if (!company || !String(company).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Company Legal Name is required'
      });
    }

    const contactErr = validateClientContact({ email, phone, gstNumber });
    if (contactErr) return res.status(400).json({ success: false, message: contactErr });

    if (Array.isArray(req.body.branchIds) && req.body.branchIds.length > 1) {
      return res.status(400).json({ success: false, message: 'Only 1 branch can be selected for a client.' });
    }
    const branchRes = await validateBranchSelection(resolveScopedWriteBranch(req.user, branch), { allowAll: false, allowMultiple: false, defaultToPrimary: true });
    if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
    if (!canUserWriteBranch(req.user, branchRes.branch)) {
      return res.status(403).json({ success: false, code: 'BRANCH_ACCESS_DENIED', message: `Access restricted: cannot register client in branch '${branchRes.branch}'.` });
    }

    const clientId = `client-${Date.now()}`;
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim();
    const cleanPhone = String(phone || '').trim();
    const hasPrimaryContact = Boolean(cleanName || cleanEmail || cleanPhone);
    const primaryContact = {
      id: `contact-${Date.now()}`,
      clientId,
      name: cleanName,
      role: 'Primary Contact',
      email: cleanEmail,
      phone: cleanPhone,
      isPrimary: true
    };

    const initialTimeline = [
      {
        id: `act-${Date.now()}`,
        title: 'Client Profile Created',
        description: `Direct registration for ${company} (${category})`,
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
        operator: req.body.operator || 'Admin',
        icon: 'user'
      }
    ];

    const newClient = new Client({
      clientId,
      company: String(company).trim(),
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      category,
      branch: branchRes.branch,
      status,
      gstNumber,
      panNumber,
      address,
      city,
      accountManager,
      createdBy: req.user?.id ? String(req.user.id) : '',
      website,
      logo,
      notes,
      ...(industry ? { industry } : {}),
      agreementFrom,
      agreementTo,
      agreementDocument,
      contacts: hasPrimaryContact ? [primaryContact] : [],
      websites: website ? [{
        id: `web-${Date.now()}`,
        clientId,
        domain: website.replace(/^https?:\/\//, ''),
        status: 'Live',
        hostingProvider: '',
        sslExpiry: ''
      }] : [],
      social: [],
      credentials: [],
      projects: [],
      invoices: [],
      payments: [],
      tickets: [],
      documents: [],
      timeline: initialTimeline,
      financialSummary: { totalBilled: 0, totalPaid: 0, totalOutstanding: 0 }
    });

    if (monthlyBilling && Number(monthlyBilling.amount) > 0 && agreementFrom && agreementTo) {
      newClient.monthlyBilling = { amount: Number(monthlyBilling.amount), gstMode: monthlyBilling.gstMode || 'Without GST', gstRate: monthlyBilling.gstRate !== undefined ? Number(monthlyBilling.gstRate) : 18 };
      regenerateSchedule(newClient);
    }

    if (Array.isArray(documentRows) && documentRows.length) syncDocumentRows(newClient, documentRows);

    const saved = await newClient.save();

    res.status(201).json({
      success: true,
      message: `Client '${company}' registered successfully`,
      data: saved
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/clients/:id
export const updateClient = async (req, res, next) => {
  try {
    const { id } = req.params;
    let client = await Client.findOne({
      $or: [
        { clientId: id },
        ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])
      ]
    });

    if (!client) {
      return res.status(404).json({
        success: false,
        message: `Client '${id}' not found`
      });
    }
    if (!canUserAccessBranch(req.user, client.branch)) {
      return res.status(403).json({ success: false, code: 'BRANCH_ACCESS_DENIED', message: 'Access restricted: client belongs to another branch.' });
    }
    if (isPageOwnOnly(req.user, '/clients') && !isOwnClient(client, req.user)) {
      return res.status(403).json({ success: false, code: 'OWN_ONLY_RESTRICTED', message: 'Access restricted: you can only modify your own clients.' });
    }

    const allowedUpdates = [
      'company', 'name', 'email', 'phone', 'category', 'branch', 'status',
      'industry', 'accountManager', 'gstNumber', 'panNumber',
      'address', 'city', 'website', 'logo', 'notes',
      'agreementFrom', 'agreementTo', 'agreementDocument'
    ];

    if (req.body.branch !== undefined) {
      if (Array.isArray(req.body.branchIds) && req.body.branchIds.length > 1) {
        return res.status(400).json({ success: false, message: 'Only 1 branch can be selected for a client.' });
      }
      const branchRes = await validateBranchSelection(resolveScopedWriteBranch(req.user, req.body.branch), { allowAll: false, allowMultiple: false, required: true, defaultToPrimary: false });
      if (!branchRes.ok) return res.status(400).json({ success: false, message: branchRes.message });
      if (!canUserWriteBranch(req.user, branchRes.branch)) {
        return res.status(403).json({ success: false, code: 'BRANCH_ACCESS_DENIED', message: `Access restricted: cannot move client to branch '${branchRes.branch}'.` });
      }
      req.body.branch = branchRes.branch;
    }

    const nf = req.body.agreementFrom !== undefined ? req.body.agreementFrom : client.agreementFrom;
    const nt = req.body.agreementTo !== undefined ? req.body.agreementTo : client.agreementTo;
    if (nf && nt && nt < nf) {
      return res.status(400).json({ success: false, message: 'Agreement end date cannot be before the start date' });
    }

    const contactErr = validateClientContact(req.body);
    if (contactErr) return res.status(400).json({ success: false, message: contactErr });

    allowedUpdates.forEach(field => {
      if (req.body[field] !== undefined) {
        client[field] = req.body[field];
      }
    });

    if (req.body.name !== undefined || req.body.email !== undefined || req.body.phone !== undefined) {
      if (!Array.isArray(client.contacts)) client.contacts = [];
      let pIdx = client.contacts.findIndex((ct) => ct && ct.isPrimary);
      if (pIdx < 0 && client.contacts.length > 0) pIdx = 0;
      const nextName = String(client.name || '').trim();
      const nextEmail = String(client.email || '').trim();
      const nextPhone = String(client.phone || '').trim();
      if (pIdx >= 0) {
        client.contacts[pIdx].name = nextName;
        client.contacts[pIdx].email = nextEmail;
        client.contacts[pIdx].phone = nextPhone;
        client.contacts[pIdx].isPrimary = true;
      } else if (nextName || nextEmail || nextPhone) {
        client.contacts.push({
          id: `contact-${Date.now()}`,
          clientId: client.clientId,
          name: nextName,
          role: 'Primary Contact',
          email: nextEmail,
          phone: nextPhone,
          isPrimary: true
        });
      }
    }

    if (req.body.website !== undefined) {
      const cleanDomain = String(req.body.website || '').trim().replace(/^https?:\/\//i, '');
      if (!Array.isArray(client.websites)) client.websites = [];
      if (cleanDomain) {
        if (client.websites.length === 0) {
          client.websites.push({
            id: `web-${Date.now()}`,
            clientId: client.clientId,
            domain: cleanDomain,
            status: 'Live',
            hostingProvider: '',
            sslExpiry: ''
          });
        } else if (!client.websites.some((w) => w && String(w.domain || '').trim().toLowerCase() === cleanDomain.toLowerCase())) {
          client.websites[0].domain = cleanDomain;
        }
      }
    }

    if (req.body.monthlyBilling !== undefined) {
      const bErr = validateBillingSettings(req.body.monthlyBilling);
      if (bErr) return res.status(400).json({ success: false, message: bErr });
      const cur = client.monthlyBilling ? client.monthlyBilling.toObject() : {};
      client.monthlyBilling = { ...cur, ...req.body.monthlyBilling };
    }
    if ((req.body.monthlyBilling !== undefined || req.body.agreementFrom !== undefined || req.body.agreementTo !== undefined)
        && client.monthlyBilling && client.monthlyBilling.amount > 0 && client.agreementFrom && client.agreementTo) {
      regenerateSchedule(client);
    }

    if (req.body.documents !== undefined) {
      const dErr = validateDocumentRows(req.body.documents);
      if (dErr) return res.status(400).json({ success: false, message: dErr });
      syncDocumentRows(client, req.body.documents);
    }

    // Append update audit to timeline
    client.timeline.unshift({
      id: `act-${Date.now()}`,
      title: 'Profile Details Updated',
      description: `Corporate profile modified by ${req.body.operator || 'Account Manager'}`,
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
      operator: req.body.operator || 'Account Manager',
      icon: 'edit'
    });

    const updated = await client.save();

    res.status(200).json({
      success: true,
      message: `Client '${client.company}' updated successfully`,
      data: updated
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/clients/:id
export const deleteClient = async (req, res, next) => {
  try {
    const { id } = req.params;
    const target = await Client.findOne({
      $or: [
        { clientId: id },
        ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])
      ]
    });
    if (!target) {
      return res.status(404).json({
        success: false,
        message: `Client '${id}' not found`
      });
    }
    if (!canUserAccessBranch(req.user, target.branch)) {
      return res.status(403).json({ success: false, code: 'BRANCH_ACCESS_DENIED', message: 'Access restricted: client belongs to another branch.' });
    }
    if (isPageOwnOnly(req.user, '/clients') && !isOwnClient(target, req.user)) {
      return res.status(403).json({ success: false, code: 'OWN_ONLY_RESTRICTED', message: 'Access restricted: you can only delete your own clients.' });
    }
    const deleted = await Client.findByIdAndDelete(target._id);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: `Client '${id}' not found`
      });
    }

    res.status(200).json({
      success: true,
      message: `Client '${deleted.company}' deleted successfully`,
      data: { clientId: deleted.clientId, company: deleted.company }
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/clients/:id/websites
export const addWebsite = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { domain, status = 'Live', hostingProvider = '', sslExpiry, domainExpiry, hostingExpiry } = req.body;

    if (!domain) {
      return res.status(400).json({ success: false, message: 'Domain is required' });
    }

    const client = await Client.findOne({
      $or: [
        { clientId: id },
        ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])
      ]
    });

    if (!client) return res.status(404).json({ success: false, message: 'Client not found' });

    const newWeb = {
      id: `web-${Date.now()}`,
      clientId: client.clientId,
      domain: domain.replace(/^https?:\/\//, ''),
      status,
      hostingProvider,
      sslExpiry: sslExpiry || '',
      domainExpiry: domainExpiry || '',
      hostingExpiry: hostingExpiry || ''
    };

    client.websites.push(newWeb);
    client.timeline.unshift({
      id: `act-${Date.now()}`,
      title: 'Domain Linked to Asset Catalog',
      description: `Domain ${newWeb.domain} added under ${newWeb.hostingProvider}`,
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
      operator: req.body.operator || 'Ops Admin',
      icon: 'globe'
    });

    await client.save();

    res.status(201).json({
      success: true,
      message: `Domain '${newWeb.domain}' added to client catalog`,
      data: client
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/clients/:id/websites/:webId
export const deleteWebsite = async (req, res, next) => {
  try {
    const { id, webId } = req.params;
    const client = await Client.findOne({
      $or: [
        { clientId: id },
        ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])
      ]
    });

    if (!client) return res.status(404).json({ success: false, message: 'Client not found' });

    if (!client.websites.some(w => w.id === webId)) {
      return res.status(404).json({ success: false, message: 'Domain asset not found' });
    }
    client.websites = client.websites.filter(w => w.id !== webId);
    await client.save();

    res.status(200).json({
      success: true,
      message: 'Domain asset removed',
      data: client
    });
  } catch (error) {
    next(error);
  }
};

async function resolveServiceTypeRef(serviceTypeId, typeName) {
  let st = null;
  if (serviceTypeId && mongoose.Types.ObjectId.isValid(String(serviceTypeId))) {
    st = await ServiceType.findById(serviceTypeId).lean();
    if (!st) return { error: 'Selected service type does not exist' };
  } else if (typeName && String(typeName).trim()) {
    const clean = String(typeName).trim();
    if (mongoose.Types.ObjectId.isValid(clean)) {
      st = await ServiceType.findById(clean).lean();
      if (!st) return { error: 'Selected service type does not exist' };
    } else {
      st = await ServiceType.findOne({ name: clean }).collation({ locale: 'en', strength: 2 }).lean();
    }
  }
  if (st && st.status !== 'Active') {
    return { error: `Service type '${st.name}' is inactive` };
  }
  return {
    serviceTypeId: st?._id || null,
    type: st?.name || String(typeName || 'Cloud Console').trim() || 'Cloud Console',
    error: null
  };
}

// POST /api/clients/:id/credentials
export const addCredential = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { serviceTypeId = null, type = 'Cloud Console', label = '', loginUrl, username, password, notes } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username and Password are required'
      });
    }

    const client = await Client.findOne({
      $or: [
        { clientId: id },
        ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])
      ]
    });

    if (!client) return res.status(404).json({ success: false, message: 'Client not found' });

    const stRes = await resolveServiceTypeRef(serviceTypeId, type);
    if (stRes.error) {
      return res.status(400).json({ success: false, message: stRes.error });
    }

    const newCred = {
      id: `cred-${Date.now()}`,
      clientId: client.clientId,
      serviceTypeId: stRes.serviceTypeId,
      type: stRes.type,
      label: label || '',
      loginUrl: loginUrl || '',
      username,
      password,
      notes: notes || ''
    };

    client.credentials.push(newCred);
    client.timeline.unshift({
      id: `act-${Date.now()}`,
      title: 'Secret Provisioned in Vault',
      description: `Encrypted credential for ${label || username} (${stRes.type}) added`,
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
      operator: req.body.operator || 'Security Admin',
      icon: 'lock'
    });

    await client.save();

    res.status(201).json({
      success: true,
      message: `Credential '${label || username}' vaulted successfully`,
      data: client
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/clients/:id/credentials/:credId
export const deleteCredential = async (req, res, next) => {
  try {
    const { id, credId } = req.params;
    const client = await Client.findOne({
      $or: [
        { clientId: id },
        ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])
      ]
    });

    if (!client) return res.status(404).json({ success: false, message: 'Client not found' });

    if (!client.credentials.some(c => c.id === credId)) {
      return res.status(404).json({ success: false, message: 'Credential not found' });
    }
    client.credentials = client.credentials.filter(c => c.id !== credId);
    await client.save();

    res.status(200).json({
      success: true,
      message: 'Credential removed from vault',
      data: client
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/clients/reset
export const resetClients = async (req, res, next) => {
  try {
    if (!demoSeedEnabled()) {
      return res.status(403).json({ success: false, message: 'Demo reset is disabled unless SEED_DEMO_DATA=true' });
    }
    await Client.deleteMany({});
    const inserted = await Client.insertMany(SEED_CLIENTS);

    res.status(200).json({
      success: true,
      message: 'Clients directory reset and seeded successfully',
      data: inserted
    });
  } catch (error) {
    next(error);
  }
};

// ---------------------------------------------------------------------------
// PUT /api/clients/:id/websites/:webId  |  PUT /api/clients/:id/credentials/:credId
// ---------------------------------------------------------------------------
const findClientByAnyId = (id) => Client.findOne({
  $or: [{ clientId: id }, ...(String(id).match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : [])]
});

export const updateWebsite = async (req, res, next) => {
  try {
    const { id, webId } = req.params;
    const client = await findClientByAnyId(id);
    if (!client) return res.status(404).json({ success: false, message: 'Client not found' });
    const site = client.websites.find((w) => w.id === webId);
    if (!site) return res.status(404).json({ success: false, message: 'Domain asset not found' });
    const b = req.body || {};
    if ('domain' in b && !String(b.domain || '').trim()) {
      return res.status(400).json({ success: false, message: 'Domain is required' });
    }
    ['domain', 'status', 'hostingProvider', 'sslExpiry', 'domainExpiry', 'hostingExpiry'].forEach((k) => {
      if (b[k] !== undefined) site[k] = k === 'domain' ? String(b[k]).replace(/^https?:\/\//, '') : b[k];
    });
    client.markModified('websites');
    await client.save();
    return res.status(200).json({ success: true, message: 'Domain asset updated', data: client });
  } catch (error) {
    return next(error);
  }
};

export const updateCredential = async (req, res, next) => {
  try {
    const { id, credId } = req.params;
    const client = await findClientByAnyId(id);
    if (!client) return res.status(404).json({ success: false, message: 'Client not found' });
    const cred = client.credentials.find((c) => c.id === credId);
    if (!cred) return res.status(404).json({ success: false, message: 'Credential not found' });
    const b = req.body || {};
    if (b.serviceTypeId !== undefined || (b.type !== undefined && b.type !== cred.type)) {
      const stRes = await resolveServiceTypeRef(
        b.serviceTypeId !== undefined ? b.serviceTypeId : null,
        b.type !== undefined ? b.type : cred.type
      );
      if (stRes.error) return res.status(400).json({ success: false, message: stRes.error });
      cred.serviceTypeId = stRes.serviceTypeId;
      cred.type = stRes.type;
    }
    ['username'].forEach((k) => {
      if (k in b && !String(b[k] || '').trim()) { b.__bad = k; }
    });
    if (b.__bad) return res.status(400).json({ success: false, message: `${b.__bad} cannot be empty` });
    ['label', 'loginUrl', 'username', 'password', 'notes'].forEach((k) => {
      if (b[k] !== undefined && !(k === 'password' && !b[k])) cred[k] = b[k];
    });
    client.markModified('credentials');
    await client.save();
    return res.status(200).json({ success: true, message: 'Credential updated', data: client });
  } catch (error) {
    return next(error);
  }
};
