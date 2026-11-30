import mongoose from 'mongoose';

const taskSchema = new mongoose.Schema({
  id: { type: String, required: true },
  title: { type: String, required: true },
  description: { type: String },
  startDay: { type: Number, required: true },
  endDay: { type: Number, required: true },
  type: { type: String, required: true, enum: ['inspection', 'water', 'fertilizer', 'weed', 'pest'] }
}, { _id: false });

const taskConfigSchema = new mongoose.Schema({
  cropName: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  tasks: {
    inspection: { type: [taskSchema], default: [] },
    water: { type: [taskSchema], default: [] },
    fertilizer: { type: [taskSchema], default: [] },
    weed: { type: [taskSchema], default: [] },
    pest: { type: [taskSchema], default: [] }
  },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

taskConfigSchema.index({ isActive: 1 });

export default mongoose.model('TaskConfig', taskConfigSchema);