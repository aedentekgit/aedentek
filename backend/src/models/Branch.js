import mongoose from 'mongoose';

const branchSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Branch name is required'], trim: true, unique: true, index: true },
  city: { type: String, trim: true, default: '' },
  address: { type: String, trim: true, default: '' },
  phone: { type: String, trim: true, default: '' },
  email: { type: String, trim: true, lowercase: true, default: '' },
  manager: { type: String, trim: true, default: '' },
  logo: {
    type: String,
    default: '',
    validate: {
      // Raster data URLs only (SVG can embed script), capped at ~1 MB of image data.
      validator: (v) => !v || (/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= 1.4 * 1024 * 1024),
      message: 'Logo must be a PNG, JPEG or WebP image under 1 MB'
    }
  },
  themeColor: {
    type: String,
    trim: true,
    lowercase: true,
    default: '',
    validate: {
      validator: (v) => !v || /^#[0-9a-f]{6}$/i.test(v),
      message: 'Branch color theme must be a valid 6-digit hex color (e.g. #7627c4)'
    }
  },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  isDefault: { type: Boolean, default: false },
  allowedIps: { type: [String], default: [] },
  ipRestrictionMode: { type: String, enum: ['disabled', 'attendance_only', 'strict'], default: 'disabled' }
}, { timestamps: true });

export default mongoose.model('Branch', branchSchema);
