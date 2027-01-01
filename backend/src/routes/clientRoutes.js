import express from 'express';
import { hasFullAccessGrant, isSuperAdminUser, normalizeRole, requireRole, requireSuperAdmin, checkPage, checkClientSection, ROLES } from '../middleware/rbac.js';
import {
  getAllClients,
  getClientById,
  createClient,
  updateClient,
  deleteClient,
  addWebsite,
  deleteWebsite,
  updateWebsite,
  updateCredential,
  addCredential,
  deleteCredential,
  resetClients
} from '../controllers/clientController.js';
import {
  addProject, updateProject, deleteProject, updateInvoiceLink,
  addProjectStageEntry, updateProjectStageEntry, deleteProjectStageEntry,
  addProjectEstimation, updateProjectEstimation, deleteProjectEstimation,
  addProjectComplaint, updateProjectComplaint, deleteProjectComplaint,
  getBilling, saveBilling, clearBilling, addBillingRow, updateBillingRow, deleteBillingRow, getClientList,
  addDocument, updateDocument, deleteDocument,
  addSocial, updateSocial, deleteSocial
} from '../controllers/clientSubController.js';
import {
  getClientSocialApis,
  saveClientSocialApiConfig,
  testClientSocialApiConfig
} from '../controllers/socialApiConfigController.js';

const router = express.Router();

// Client login credentials (hosting / CMS / cloud passwords) are only revealed to Admin and Manager.
// For every other role the password field is blanked in all /api/clients responses. Blank is safe to
// round-trip: updateCredential ignores an empty password, so a Staff edit never overwrites it.
const CREDENTIAL_VIEWER_ROLES = new Set([ROLES.ADMIN, ROLES.MANAGER, 'Branch Admin']);
const canViewClientCredentials = (user) => {
  if (!user) return false;
  if (isSuperAdminUser(user) || hasFullAccessGrant(user)) return true;
  const norm = normalizeRole(user.role);
  return CREDENTIAL_VIEWER_ROLES.has(user.role) || CREDENTIAL_VIEWER_ROLES.has(norm);
};
const stripCredentialPasswords = (node) => {
  if (Array.isArray(node)) { node.forEach(stripCredentialPasswords); return; }
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node.credentials)) {
    node.credentials.forEach((c) => { if (c && typeof c === 'object' && 'password' in c) c.password = ''; });
  }
  for (const v of Object.values(node)) if (v && typeof v === 'object') stripCredentialPasswords(v);
};
router.use((req, res, next) => {
  if (canViewClientCredentials(req.user)) return next();
  const json = res.json.bind(res);
  res.json = (body) => {
    if (!body || typeof body !== 'object') return json(body);
    const plain = JSON.parse(JSON.stringify(body));
    stripCredentialPasswords(plain);
    return json(plain);
  };
  next();
});

router.get('/', checkPage('/clients', 'view'), getAllClients);
// Wipes and reseeds the whole client directory — Super Administrator only.
router.post('/reset', requireSuperAdmin, resetClients);
router.get('/:id', checkPage('/clients', 'view'), getClientById);
router.post('/', checkPage('/clients', 'edit'), createClient);
router.put('/:id', checkPage('/clients', 'edit'), updateClient);
// Deleting a client record (and all its domains, credentials, billing) requires delete permission on /clients (and Admin/BranchAdmin/explicit delete).
router.delete('/:id', checkPage('/clients', 'delete'), deleteClient);
router.use('/:id/*', checkPage('/clients'));
router.post('/:id/websites', checkClientSection('Projects'), addWebsite);
router.put('/:id/websites/:webId', checkClientSection('Projects'), updateWebsite);
router.delete('/:id/websites/:webId', checkClientSection('Projects'), deleteWebsite);
router.post('/:id/social', checkClientSection('Social'), addSocial);
router.put('/:id/social/:socId', checkClientSection('Social'), updateSocial);
router.delete('/:id/social/:socId', checkClientSection('Social'), deleteSocial);
router.get('/:id/social-apis', checkClientSection('Social'), getClientSocialApis);
router.put('/:id/social-apis/:platform', checkClientSection('Social'), saveClientSocialApiConfig);
router.post('/:id/social-apis/:platform/test', checkClientSection('Social'), testClientSocialApiConfig);
router.post('/:id/credentials', checkClientSection('Credentials'), addCredential);
router.put('/:id/credentials/:credId', checkClientSection('Credentials'), updateCredential);
router.delete('/:id/credentials/:credId', checkClientSection('Credentials'), deleteCredential);

router.post('/:id/projects', checkClientSection('Projects'), addProject);
router.put('/:id/projects/:projId', checkClientSection('Projects'), updateProject);
router.delete('/:id/projects/:projId', checkClientSection('Projects'), deleteProject);
router.post('/:id/projects/:projId/stages', checkClientSection('Projects'), addProjectStageEntry);
router.put('/:id/projects/:projId/stages/:entryId', checkClientSection('Projects'), updateProjectStageEntry);
router.delete('/:id/projects/:projId/stages/:entryId', checkClientSection('Projects'), deleteProjectStageEntry);
router.post('/:id/estimations', checkClientSection('Estimations'), addProjectEstimation);
router.put('/:id/estimations/:estId', checkClientSection('Estimations'), updateProjectEstimation);
router.delete('/:id/estimations/:estId', checkClientSection('Estimations'), deleteProjectEstimation);
router.post('/:id/complaints', checkClientSection('Complaints'), addProjectComplaint);
router.put('/:id/complaints/:cmpId', checkClientSection('Complaints'), updateProjectComplaint);
router.delete('/:id/complaints/:cmpId', checkClientSection('Complaints'), deleteProjectComplaint);
router.put('/:id/invoices/:invId', checkClientSection('Invoices'), updateInvoiceLink);
router.get('/:id/billing', checkClientSection('Billing'), getBilling);
router.put('/:id/billing', checkClientSection('Billing'), saveBilling);
router.delete('/:id/billing', checkClientSection('Billing'), clearBilling);
router.post('/:id/billing/rows', checkClientSection('Billing'), addBillingRow);
router.put('/:id/billing/rows/:rowId', checkClientSection('Billing'), updateBillingRow);
router.delete('/:id/billing/rows/:rowId', checkClientSection('Billing'), deleteBillingRow);
router.get('/:id/lists/:name', getClientList);
router.post('/:id/documents', checkClientSection('Documents'), addDocument);
router.put('/:id/documents/:docId', checkClientSection('Documents'), updateDocument);
router.delete('/:id/documents/:docId', checkClientSection('Documents'), deleteDocument);

export default router;

