import mongoose from 'mongoose';

export const SOCIAL_PLATFORMS = ['Instagram', 'Facebook', 'X', 'LinkedIn', 'YouTube', 'Threads'];
export const SOCIAL_STATUSES = ['Draft', 'Pending Approval', 'Approved', 'Scheduled', 'Publishing', 'Published', 'Failed', 'Cancelled'];

const socialMediaFileSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    contentType: { type: String, default: '' },
    size: { type: Number, default: 0 }
  },
  { _id: false }
);

const socialRemarkSchema = new mongoose.Schema(
  {
    authorId: { type: String, default: '' },
    authorName: { type: String, default: '' },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const publishLogSchema = new mongoose.Schema(
  {
    platform: { type: String, required: true },
    status: { type: String, enum: ['Success', 'Skipped', 'Failed'], default: 'Success' },
    postUrl: { type: String, default: '' },
    message: { type: String, default: '' },
    at: { type: Date, default: Date.now }
  },
  { _id: false }
);

const socialPostSchema = new mongoose.Schema(
  {
    clientId: { type: String, required: true, index: true },
    clientName: { type: String, required: true, trim: true },
    branch: { type: String, default: 'All Branches', trim: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },

    title: { type: String, required: true, trim: true, maxlength: 220 },
    caption: { type: String, default: '', trim: true },
    hashtags: { type: String, default: '', trim: true },
    platforms: { type: [String], default: ['Instagram'] },

    scheduledDate: { type: String, required: true, index: true }, // YYYY-MM-DD
    scheduledTime: { type: String, default: '10:00' }, // HH:mm
    scheduledAt: { type: Date, required: true, index: true },
    monthKey: { type: String, required: true, index: true }, // YYYY-MM

    status: { type: String, enum: SOCIAL_STATUSES, default: 'Pending Approval', index: true },
    media: { type: [socialMediaFileSchema], default: [] },
    remarks: { type: [socialRemarkSchema], default: [] },

    createdById: { type: String, default: '' },
    createdByName: { type: String, default: '' },
    approvedById: { type: String, default: '' },
    approvedByName: { type: String, default: '' },
    approvedAt: { type: Date, default: null },

    publishedAt: { type: Date, default: null },
    publishingClaimAt: { type: Date, default: null },
    publishLog: { type: [publishLogSchema], default: [] }
  },
  { timestamps: true }
);

socialPostSchema.index({ status: 1, scheduledAt: 1 });
socialPostSchema.index({ clientId: 1, monthKey: 1, scheduledDate: 1 });

export default mongoose.models.SocialPost || mongoose.model('SocialPost', socialPostSchema);
