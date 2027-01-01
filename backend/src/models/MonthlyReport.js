import mongoose from 'mongoose';

const monthlyReportSchema = new mongoose.Schema(
  {
    clientId: { type: String, required: true, index: true },
    clientName: { type: String, required: true, trim: true },
    branch: { type: String, default: 'All Branches', trim: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },

    title: { type: String, required: true, trim: true, maxlength: 220 },
    reportKind: {
      type: String,
      enum: ['Monthly Report', 'Review Report', 'Analytics', 'Deliverable Archive', 'Other'],
      default: 'Monthly Report',
      index: true
    },
    monthKey: { type: String, required: true, index: true }, // YYYY-MM
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000, max: 2100 },

    file: {
      originalName: { type: String, required: true },
      storedName: { type: String, required: true },
      url: { type: String, required: true },
      mimeType: { type: String, default: 'application/octet-stream' },
      sizeBytes: { type: Number, default: 0, min: 0 },
      category: {
        type: String,
        enum: ['Image', 'Video', 'PDF', 'Spreadsheet', 'Document', 'Presentation', 'Archive', 'Other'],
        default: 'Other',
        index: true
      }
    },
    notes: { type: String, default: '', trim: true },
    uploadedById: { type: String, default: '' },
    uploadedByName: { type: String, default: '' },
    uploadedByRole: { type: String, default: '' }
  },
  { timestamps: true }
);

monthlyReportSchema.index({ clientId: 1, year: 1, month: 1 });

export default mongoose.models.MonthlyReport || mongoose.model('MonthlyReport', monthlyReportSchema);
