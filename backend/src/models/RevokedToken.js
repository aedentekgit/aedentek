import mongoose from 'mongoose';

// Signed-out JWTs (by jti). Each entry lives only until the token's own expiry; MongoDB's TTL
// monitor removes it after that, so the collection never grows beyond the live-token window.
const revokedTokenSchema = new mongoose.Schema({
  jti: { type: String, required: true, unique: true },
  userId: { type: String, default: '' },
  expiresAt: { type: Date, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

revokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('RevokedToken', revokedTokenSchema);
