import mongoose from 'mongoose';

const masterDataSchema = new mongoose.Schema({
  type: {
    type: String,
    required: true,
    enum: ['states', 'districts', 'crops', 'cropSeasons', 'cropIcons'],
    unique: true,
  },
  data: mongoose.Schema.Types.Mixed,
  version: { type: Number, default: 1 },
}, { timestamps: true });

export default mongoose.model('MasterData', masterDataSchema);
