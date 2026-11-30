import mongoose from 'mongoose';

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const farmerSchema = new mongoose.Schema({
  name: { type: String, trim: true },
  email: {
    type: String,
    required: [true, 'Email is required'],
    trim: true,
    lowercase: true,
    validate: { validator: (value) => emailRegex.test(value), message: 'Invalid email address' },
  },
  emailVerified: { type: Boolean, default: false },
  mobile: {
    type: String,
    trim: true,
  },
  state: { type: String, trim: true },
  district: { type: String, trim: true },
  village: { type: String, trim: true },
  location: { type: String, trim: true },
  crops: { type: [String], default: [] },
  landArea: { type: Number, min: 0 },
  landUnit: {
    type: String,
    enum: ['acre', 'bigha', 'hectare'],
    default: 'acre',
  },
  numberOfFields: { type: Number, min: 0 },
  hasCurrentCrop: { type: Boolean, default: null },
  currentCrop: { type: String, trim: true },
  currentCropVariety: { type: String, trim: true },
  onboardingStep: { type: Number, min: 1, max: 9, default: 2 },
  profileCompleted: { type: Boolean, default: false },
}, { timestamps: true });

farmerSchema.index({ email: 1 }, { unique: true });

farmerSchema.methods.updateProfileCompletion = function updateProfileCompletion() {
  this.profileCompleted = Boolean(
    this.name && this.state && this.district && this.village
    && this.landArea !== undefined && this.numberOfFields !== undefined,
  );
};

export default mongoose.model('Farmer', farmerSchema);
