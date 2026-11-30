import mongoose from 'mongoose';

const cropSchema = new mongoose.Schema({
  farmerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Farmer',
    required: true
  },
  fieldId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Field',
    required: true
  },
  crop: {
    type: String,
    required: true,
    trim: true
  },
  area: {
    type: Number,
    required: true,
    min: [0.01, 'Area must be greater than 0']
  },
  sowingDate: {
    type: Date,
    required: true
  },
  status: {
    type: String,
    enum: ['active', 'completed'],
    required: true,
    default: 'active'
  }
}, { timestamps: true });

cropSchema.index({ farmerId: 1, status: 1, createdAt: -1 });
cropSchema.index({ fieldId: 1, status: 1 });

export default mongoose.model('Crop', cropSchema);