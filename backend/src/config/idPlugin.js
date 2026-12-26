import mongoose from 'mongoose';

const ALL_BR_RX = /^all(\s+branches)?$/i;
const HEX24_RX = /^[0-9a-fA-F]{24}$/;

/**
 * Global Mongoose schema plugin that equips every branch-aware schema
 * (any schema with a `branch` or `branches` field, excluding Branch itself)
 * with indexed `branchIds: [ObjectId]` and `allBranches: Boolean` fields
 * kept synchronized on every `.save()`.
 */
function idSyncPlugin(schema) {
  const hasBranch = Boolean(schema.path('branch'));
  const hasBranches = Boolean(schema.path('branches'));
  if (!hasBranch && !hasBranches) return;
  // Skip the Branch master schema itself (which has `city`, `isDefault`, `name` and no foreign branch field)
  if (schema.path('city') && schema.path('isDefault') && !hasBranch && !hasBranches) return;

  if (!schema.path('branchIds')) {
    schema.add({
      branchIds: { type: [mongoose.Schema.Types.ObjectId], ref: 'Branch', default: [], index: true }
    });
  }
  if (!schema.path('allBranches')) {
    schema.add({
      allBranches: { type: Boolean, default: false, index: true }
    });
  }

  schema.pre('save', async function syncBranchIdsHook(next) {
    try {
      const BranchModel = mongoose.models.Branch;
      if (!BranchModel || mongoose.connection.readyState !== 1) return next();

      const needSync =
        this.isNew ||
        this.isModified('branch') ||
        this.isModified('branches') ||
        this.isModified('branchIds') ||
        this.isModified('allBranches') ||
        (!this.allBranches && (!Array.isArray(this.branchIds) || this.branchIds.length === 0));
      if (!needSync) return next();

      // 1. If explicit branchIds were modified without modifying string labels, resolve names -> branchIds
      const idsExplicit = this.isModified('branchIds') && !this.isModified('branch') && !this.isModified('branches');
      if (idsExplicit && Array.isArray(this.branchIds) && this.branchIds.length && !this.allBranches) {
        const docs = await BranchModel.find({ _id: { $in: this.branchIds } }).select('_id name').lean();
        if (docs.length) {
          this.branchIds = docs.map((d) => d._id);
          const names = docs.map((d) => d.name);
          if (hasBranches) this.branches = names;
          if (hasBranch) this.branch = names.join(', ');
          this.allBranches = false;
        }
        return next();
      }

      // 2. Otherwise parse raw string / array branch values (which may contain names, ObjectIds, or 'All Branches')
      const rawVal = hasBranches ? this.branches : this.branch;
      const tokens = Array.isArray(rawVal)
        ? rawVal.map((x) => String(x || '').trim()).filter(Boolean)
        : String(rawVal || '')
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean);

      if (!tokens.length) {
        this.branchIds = [];
        this.allBranches = false;
        return next();
      }
      if (tokens.some((t) => ALL_BR_RX.test(t) || /^all$/i.test(t))) {
        this.allBranches = true;
        this.branchIds = [];
        if (hasBranches) this.branches = ['All Branches'];
        if (hasBranch) this.branch = 'All Branches';
        return next();
      }

      const idTokens = tokens.filter((t) => HEX24_RX.test(t));
      const nameTokens = tokens.filter((t) => !HEX24_RX.test(t));
      const allBranchDocs = await BranchModel.find({}).select('_id name').lean();
      const byId = new Map(allBranchDocs.map((d) => [String(d._id), d]));
      const byLower = new Map(allBranchDocs.map((d) => [String(d.name || '').trim().toLowerCase(), d]));

      const matchedDocs = [];
      const seenId = new Set();
      for (const tok of [...idTokens, ...nameTokens]) {
        const doc = HEX24_RX.test(tok) ? byId.get(tok) : byLower.get(tok.toLowerCase());
        if (doc && !seenId.has(String(doc._id))) {
          seenId.add(String(doc._id));
          matchedDocs.push(doc);
        }
      }

      if (matchedDocs.length) {
        this.allBranches = false;
        this.branchIds = matchedDocs.map((d) => d._id);
        const resolvedNames = matchedDocs.map((d) => d.name);
        if (hasBranches) this.branches = resolvedNames;
        if (hasBranch) this.branch = resolvedNames.join(', ');
      }
      return next();
    } catch {
      return next();
    }
  });
}

if (!globalThis.__tesslyIdPluginRegistered) {
  globalThis.__tesslyIdPluginRegistered = true;
  mongoose.plugin(idSyncPlugin);
}

export default idSyncPlugin;
