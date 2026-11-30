import mongoose from 'mongoose';

const fieldSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Field name is required'],
    trim: true,
  },
  area: {
    type: Number,
    required: [true, 'Area is required'],
    min: [0.01, 'Area must be greater than 0'],
  },
  location: {
    type: String,
    trim: true,
  },
  soilType: {
    type: String,
    trim: true,
    default: '',
  },
  irrigationSource: {
    type: String,
    trim: true,
    default: '',
  },
  farmerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Farmer',
    required: [true, 'Farmer reference is required'],
  },
}, {
  timestamps: true,
});

fieldSchema.index({ farmerId: 1, createdAt: -1 });

export default mongoose.model('Field', fieldSchema);