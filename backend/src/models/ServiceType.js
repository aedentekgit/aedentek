import mongoose from 'mongoose';

const serviceTypeSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  branch: { type: String, default: 'All Branches', trim: true, index: true },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active', index: true }
}, { timestamps: true });

serviceTypeSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

const ServiceType = mongoose.model('ServiceType', serviceTypeSchema);

/** Strips any legacy `code` field from persisted ServiceType documents. */
export const removeServiceTypeCodeField = async () => {
  await ServiceType.collection.updateMany({ code: { $exists: true } }, { $unset: { code: '' } }).catch(() => {});
};

export default ServiceType;
