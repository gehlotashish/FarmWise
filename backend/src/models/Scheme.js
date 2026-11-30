import mongoose from 'mongoose';

const schemeSchema = new mongoose.Schema({
  slug: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
  },
  badge: {
    type: String,
    required: true,
    trim: true,
  },
  title: {
    type: String,
    required: true,
    trim: true,
  },
  description: {
    type: String,
    required: true,
    trim: true,
  },
  eligibility: {
    type: String,
    required: true,
    trim: true,
  },
  category: {
    type: String,
    enum: ['income', 'insurance', 'credit', 'soil', 'irrigation', 'market', 'other'],
    default: 'other',
  },
  state: {
    type: String,
    default: 'all',
    trim: true,
  },
  icon: {
    type: String,
    default: 'landmark',
    trim: true,
  },
  link: {
    type: String,
    required: true,
    trim: true,
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  sortOrder: {
    type: Number,
    default: 0,
  },
}, { timestamps: true });

schemeSchema.index({ isActive: 1, category: 1, sortOrder: 1 });

export default mongoose.model('Scheme', schemeSchema);
