import mongoose from 'mongoose';

const cropConfigSchema = new mongoose.Schema({
  cropName: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  duration: {
    min: { type: Number, required: true },
    max: { type: Number, required: true },
    average: { type: Number, required: true }
  },
  costPerAcre: { type: Number, required: true, min: 0 },
  yieldPerAcre: { type: Number, required: true, min: 0 },
  pricePerQuintal: { type: Number, required: true, min: 0 },
  stages: [{
    name: { type: String, required: true },
    startDay: { type: Number, required: true },
    endDay: { type: Number, required: true },
    description: { type: String }
  }],
  icon: { type: String, default: '🌱' },
  season: {
    sowingStart: { type: String }, // e.g., "October"
    sowingEnd: { type: String },   // e.g., "November"
    harvestStart: { type: String },
    harvestEnd: { type: String }
  },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

// Index for faster queries
cropConfigSchema.index({ isActive: 1 });

export default mongoose.model('CropConfig', cropConfigSchema);