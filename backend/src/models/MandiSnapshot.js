import mongoose from 'mongoose';

const mandiRecordSchema = new mongoose.Schema({
  id: { type: String, default: '' },
  state: { type: String, default: null },
  district: { type: String, default: null },
  market: { type: String, default: null },
  crop: { type: String, default: null },
  variety: { type: String, default: null },
  grade: { type: String, default: null },
  minPrice: { type: Number, default: null },
  maxPrice: { type: Number, default: null },
  modalPrice: { type: Number, default: null },
  arrivalDate: { type: String, default: null },
}, { _id: false });

const mandiSnapshotSchema = new mongoose.Schema({
  cacheKey: { type: String, required: true, unique: true, index: true },
  filters: {
    state: { type: String, default: '' },
    district: { type: String, default: '' },
    market: { type: String, default: '' },
    commodity: { type: String, default: '' },
  },
  records: { type: [mandiRecordSchema], default: [] },
  total: { type: Number, default: 0 },
  count: { type: Number, default: 0 },
  updatedDate: { type: String, default: null },
  source: { type: String, default: 'data.gov.in (Ministry of Agriculture and Farmers Welfare)' },
  fetchedAt: { type: Date, default: Date.now, index: true },
}, {
  timestamps: true,
});

export default mongoose.model('MandiSnapshot', mandiSnapshotSchema);
