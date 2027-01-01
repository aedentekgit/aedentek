import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    actorId: { type: String, default: '', index: true },
    actorName: { type: String, default: 'System', trim: true },
    actorRole: { type: String, default: '' },
    action: { type: String, required: true, trim: true, index: true },
    entityType: { type: String, default: 'System', trim: true, index: true },
    entityId: { type: String, default: '', index: true },
    entityLabel: { type: String, default: '' },
    branch: { type: String, default: '', index: true },
    ip: { type: String, default: '' },
    details: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

export default mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
