import mongoose from 'mongoose';

const offerLetterTemplateSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Template name is required'],
      trim: true
    },
    code: {
      type: String,
      required: [true, 'Template code is required'],
      unique: true,
      trim: true,
      uppercase: true
    },
    description: {
      type: String,
      default: '',
      trim: true
    },
    subject: {
      type: String,
      default: ''
    },
    headerTitle: {
      type: String,
      default: ''
    },
    bodyTemplate: {
      type: String,
      default: ''
    },
    terms: {
      type: [String],
      default: []
    },
    salaryStructure: {
      basicPercent: { type: Number, default: 0, min: 0, max: 100 },
      hraPercent: { type: Number, default: 0, min: 0, max: 100 },
      specialAllowancePercent: { type: Number, default: 0, min: 0, max: 100 }
    },
    isDefault: {
      type: Boolean,
      default: false
    },
    branch: {
      type: String,
      default: 'All Branches',
      trim: true,
      index: true
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive', ''],
      default: ''
    },
    signatoryName: {
      type: String,
      default: ''
    },
    signatoryDesignation: {
      type: String,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

export default mongoose.models.OfferLetterTemplate ||
  mongoose.model('OfferLetterTemplate', offerLetterTemplateSchema);
