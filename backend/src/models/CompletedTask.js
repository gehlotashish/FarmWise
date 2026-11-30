import mongoose from 'mongoose';

const completedTaskSchema = new mongoose.Schema({
  farmerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Farmer',
    required: true,
    index: true,
  },
  cropId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Crop',
    required: true,
    index: true,
  },
  fieldId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Field',
    required: true,
  },
  taskId: {
    type: String,
    required: true,
    trim: true,
    minlength: [1, 'Task ID is required'],
    maxlength: [120, 'Task ID must be at most 120 characters'],
  },
  taskTitle: {
    type: String,
    trim: true,
    maxlength: [200, 'Task title must be at most 200 characters'],
    default: '',
  },
  taskType: {
    type: String,
    trim: true,
    maxlength: [50, 'Task type must be at most 50 characters'],
    default: '',
  },
  completedAt: {
    type: Date,
    required: true,
    default: Date.now,
  },
}, { timestamps: true });

// Prevent duplicate completion records for the same farmer, crop, and task
completedTaskSchema.index({ farmerId: 1, cropId: 1, taskId: 1 }, { unique: true });
completedTaskSchema.index({ farmerId: 1, completedAt: -1 });

export default mongoose.model('CompletedTask', completedTaskSchema);
