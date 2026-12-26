import mongoose from 'mongoose';

const teamChannelSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true, index: true },
    type: {
      type: String,
      enum: ['channel', 'private', 'dm'],
      default: 'channel',
      index: true
    },
    topic: { type: String, default: '', trim: true, maxlength: 240 },
    branch: { type: String, default: 'All Branches', trim: true, index: true },
    memberIds: { type: [String], default: [], index: true },
    createdBy: {
      id: { type: String, default: '' },
      name: { type: String, default: '' }
    },
    lastMessageText: { type: String, default: '' },
    lastMessageBy: { type: String, default: '' },
    lastMessageAt: { type: Date, default: null, index: true },
    readBy: { type: Map, of: Date, default: {} },
    isDefault: { type: Boolean, default: false }
  },
  { timestamps: true }
);

teamChannelSchema.index({ type: 1, lastMessageAt: -1, updatedAt: -1 });

export default mongoose.model('TeamChannel', teamChannelSchema);
