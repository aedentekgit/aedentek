import mongoose from 'mongoose';

const fileAttachmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    contentType: { type: String, default: '' },
    size: { type: Number, default: 0 }
  },
  { _id: false }
);

const revisionSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true, min: 1 },
    submittedById: { type: String, default: '' },
    submittedByName: { type: String, default: '' },
    notes: { type: String, default: '', trim: true },
    files: { type: [fileAttachmentSchema], default: [] },
    outcome: {
      type: String,
      enum: ['Pending Review', 'Approved', 'Final Approved', 'Revision Required'],
      default: 'Pending Review'
    },
    reviewerId: { type: String, default: '' },
    reviewerName: { type: String, default: '' },
    reviewerNotes: { type: String, default: '', trim: true },
    reviewFiles: { type: [fileAttachmentSchema], default: [] },
    submittedAt: { type: Date, default: Date.now },
    reviewedAt: { type: Date, default: null }
  },
  { _id: false }
);

const commentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    parentId: { type: String, default: '' },
    authorId: { type: String, default: '' },
    authorName: { type: String, default: '' },
    authorRole: { type: String, default: '' },
    text: { type: String, required: true, trim: true, maxlength: 4000 },
    mentions: {
      type: [
        {
          id: { type: String, default: '' },
          name: { type: String, default: '' }
        }
      ],
      default: []
    },
    files: { type: [fileAttachmentSchema], default: [] },
    readBy: { type: [String], default: [] },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

export const TASK_STATUSES = [
  'NEW',
  'PENDING_ASSIGNMENT',
  'ASSIGNED',
  'ACCEPTED',
  'IN_PROGRESS',
  'PAUSED',
  'SUBMITTED_FOR_REVIEW',
  'APPROVED',
  'REVISION_REQUIRED',
  'RESUBMITTED',
  'COMPLETED',
  'CANCELLED'
];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

const taskItemSchema = new mongoose.Schema(
  {
    taskCode: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 240 },
    description: { type: String, default: '', trim: true },
    category: { type: String, default: 'General', trim: true, index: true },
    priority: { type: String, enum: TASK_PRIORITIES, default: 'MEDIUM', index: true },
    status: { type: String, enum: TASK_STATUSES, default: 'NEW', index: true },

    // Scoped strictly to existing CRM Clients and Branches
    clientId: { type: String, default: '', index: true },
    clientName: { type: String, default: '', trim: true },
    branch: { type: String, default: 'All Branches', trim: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },

    dueDate: { type: String, default: '' }, // YYYY-MM-DD
    dueTime: { type: String, default: '' }, // HH:mm
    dueAt: { type: Date, default: null, index: true },

    requiresMgmtApproval: { type: Boolean, default: false },
    referenceFiles: { type: [fileAttachmentSchema], default: [] },

    createdById: { type: String, default: '', index: true },
    createdByName: { type: String, default: '' },
    createdByRole: { type: String, default: '' },

    assignedToId: { type: String, default: '', index: true },
    assignedToName: { type: String, default: '' },
    assignedToRole: { type: String, default: '' },
    assignedById: { type: String, default: '' },
    assignedByName: { type: String, default: '' },
    assignedAt: { type: Date, default: null },

    internalPriority: { type: String, enum: ['', ...TASK_PRIORITIES], default: '' },
    internalDueDate: { type: String, default: '' },
    internalInstructions: { type: String, default: '', trim: true },
    internalFiles: { type: [fileAttachmentSchema], default: [] },

    pauseReason: { type: String, default: '', trim: true },
    cancelReason: { type: String, default: '', trim: true },

    approvedById: { type: String, default: '' },
    approvedByName: { type: String, default: '' },
    approvedAt: { type: Date, default: null },
    finalApprovedById: { type: String, default: '' },
    finalApprovedByName: { type: String, default: '' },
    finalApprovedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },

    overdueNotifiedAt: { type: Date, default: null, index: true },
    deletedAt: { type: Date, default: null, index: true },
    deletedBy: { type: String, default: '' },

    revisions: { type: [revisionSchema], default: [] },
    comments: { type: [commentSchema], default: [] },
    history: {
      type: [
        {
          action: { type: String, default: '' },
          fromStatus: { type: String, default: '' },
          toStatus: { type: String, default: '' },
          byId: { type: String, default: '' },
          byName: { type: String, default: '' },
          note: { type: String, default: '' },
          at: { type: Date, default: Date.now }
        }
      ],
      default: []
    }
  },
  { timestamps: true }
);

taskItemSchema.index({ branch: 1, clientId: 1, status: 1, deletedAt: 1 });
taskItemSchema.index({ assignedToId: 1, deletedAt: 1, status: 1 });

export default mongoose.models.TaskItem || mongoose.model('TaskItem', taskItemSchema);
