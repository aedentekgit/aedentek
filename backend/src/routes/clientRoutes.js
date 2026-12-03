import express from 'express';
import { requireRole, ROLES } from '../middleware/rbac.js';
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
  getBilling, saveBilling, clearBilling, addBillingRow, updateBillingRow, deleteBillingRow, getClientList,
  addDocument, updateDocument, deleteDocument,
  addSocial, updateSocial, deleteSocial
} from '../controllers/clientSubController.js';

const router = express.Router();

// Client login credentials (hosting / CMS / cloud passwords) are only revealed to Admin and Manager.
// For every other role the password field is blanked in all /api/clients responses. Blank is safe to
// round-trip: updateCredential ignores an empty password, so a Staff edit never overwrites it.
const CREDENTIAL_VIEWER_ROLES = new Set([ROLES.ADMIN, ROLES.MANAGER]);
const stripCredentialPasswords = (node) => {
  if (Array.isArray(node)) { node.forEach(stripCredentialPasswords); return; }
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node.credentials)) {
    node.credentials.forEach((c) => { if (c && typeof c === 'object' && 'password' in c) c.password = ''; });
  }
  for (const v of Object.values(node)) if (v && typeof v === 'object') stripCredentialPasswords(v);
};
router.use((req, res, next) => {
  if (CREDENTIAL_VIEWER_ROLES.has(req.user?.role)) return next();
  const json = res.json.bind(res);
  res.json = (body) => {
    if (!body || typeof body !== 'object') return json(body);
    const plain = JSON.parse(JSON.stringify(body));
    stripCredentialPasswords(plain);
    return json(plain);
  };
  next();
});

router.get('/', getAllClients);
// Wipes and reseeds the whole client directory — Administrator only.
router.post('/reset', requireRole([ROLES.ADMIN]), resetClients);
router.get('/:id', getClientById);
router.post('/', createClient);
router.put('/:id', updateClient);
// Deleting a client record (and all its domains, credentials, billing) is Admin-only.
router.delete('/:id', requireRole([ROLES.ADMIN]), deleteClient);
router.post('/:id/websites', addWebsite);
router.put('/:id/websites/:webId', updateWebsite);
router.delete('/:id/websites/:webId', deleteWebsite);
router.post('/:id/social', addSocial);
router.put('/:id/social/:socId', updateSocial);
router.delete('/:id/social/:socId', deleteSocial);
router.post('/:id/credentials', addCredential);
router.put('/:id/credentials/:credId', updateCredential);
router.delete('/:id/credentials/:credId', deleteCredential);

router.post('/:id/projects', addProject);
router.put('/:id/projects/:projId', updateProject);
router.delete('/:id/projects/:projId', deleteProject);
router.post('/:id/projects/:projId/stages', addProjectStageEntry);
router.put('/:id/projects/:projId/stages/:entryId', updateProjectStageEntry);
router.delete('/:id/projects/:projId/stages/:entryId', deleteProjectStageEntry);
router.put('/:id/invoices/:invId', updateInvoiceLink);
router.get('/:id/billing', getBilling);
router.put('/:id/billing', saveBilling);
router.delete('/:id/billing', clearBilling);
router.post('/:id/billing/rows', addBillingRow);
router.put('/:id/billing/rows/:rowId', updateBillingRow);
router.delete('/:id/billing/rows/:rowId', deleteBillingRow);
router.get('/:id/lists/:name', getClientList);
router.post('/:id/documents', addDocument);
router.put('/:id/documents/:docId', updateDocument);
router.delete('/:id/documents/:docId', deleteDocument);

export default router;

