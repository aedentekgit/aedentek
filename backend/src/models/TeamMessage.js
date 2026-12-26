import mongoose from 'mongoose';

const attachmentSchema = new mongoose.Schema(
  {
    name: { type: String, default: '', trim: true },
    url: { type: String, required: true, trim: true },
    contentType: { type: String, default: '' },
    size: { type: Number, default: 0 }
  },
  { _id: false }
);

const mentionSchema = new mongoose.Schema(
  {
    id: { type: String, default: '' },
    name: { type: String, default: '' }
  },
  { _id: false }
);

const reactionSchema = new mongoose.Schema(
  {
    emoji: { type: String, required: true, trim: true },
    userIds: { type: [String], default: [] }
  },
  { _id: false }
);

const replyPreviewSchema = new mongoose.Schema(
  {
    id: { type: String, default: '' },
    senderName: { type: String, default: '' },
    text: { type: String, default: '' }
  },
  { _id: false }
);

const teamMessageSchema = new mongoose.Schema(
  {
    channelId: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamChannel', required: true, index: true },
    senderId: { type: String, required: true, index: true },
    senderName: { type: String, required: true, trim: true },
    senderRole: { type: String, default: '' },
    senderBranch: { type: String, default: '' },
    text: { type: String, default: '', trim: true, maxlength: 4000 },
    mentions: { type: [mentionSchema], default: [] },
    attachments: { type: [attachmentSchema], default: [] },
    reactions: { type: [reactionSchema], default: [] },
    replyTo: { type: replyPreviewSchema, default: null },
    editedAt: { type: Date, default: null },
    isDeleted: { type: Boolean, default: false, index: true }
  },
  { timestamps: true }
);

teamMessageSchema.index({ channelId: 1, isDeleted: 1, createdAt: 1 });

export default mongoose.model('TeamMessage', teamMessageSchema);
