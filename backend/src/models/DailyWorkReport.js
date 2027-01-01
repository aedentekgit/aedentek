import mongoose from 'mongoose';

const dailyReportAttachmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    contentType: { type: String, default: '' },
    size: { type: Number, default: 0 }
  },
  { _id: false }
);

const adminRemarkSchema = new mongoose.Schema(
  {
    authorId: { type: String, default: '' },
    authorName: { type: String, default: '' },
    authorRole: { type: String, default: '' },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const dailyWorkReportSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    staffRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null, index: true },
    staffId: { type: String, default: '', index: true },
    staffName: { type: String, required: true, trim: true },
    branch: { type: String, default: 'All Branches', trim: true, index: true },

    date: { type: String, required: true, index: true }, // YYYY-MM-DD (Asia/Kolkata by default)
    attendanceId: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffAttendance', default: null },
    checkIn: { type: String, default: '' },
    checkOut: { type: String, default: '' },
    workingMinutes: { type: Number, default: 0, min: 0 },

    taskIds: { type: [String], default: [] },
    taskCodes: { type: [String], default: [] },
    summary: { type: String, required: true, trim: true, maxlength: 6000 },
    blockers: { type: String, default: '', trim: true, maxlength: 2000 },
    attachments: { type: [dailyReportAttachmentSchema], default: [] },
    adminRemarks: { type: [adminRemarkSchema], default: [] },
    status: {
      type: String,
      enum: ['Submitted', 'Reviewed'],
      default: 'Submitted',
      index: true
    }
  },
  { timestamps: true }
);

dailyWorkReportSchema.index({ userId: 1, date: 1 }, { unique: true });

export default mongoose.models.DailyWorkReport || mongoose.model('DailyWorkReport', dailyWorkReportSchema);
