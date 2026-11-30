import mongoose from 'mongoose';

const analysisSchema = new mongoose.Schema({
  selectedCrop: { type: String, required: true, trim: true },
  suspectedProblem: { type: String, required: true, trim: true },
  problemCategory: {
    type: String,
    enum: ['disease', 'pest', 'nutrient_deficiency', 'abiotic_stress', 'healthy_or_unclear'],
    required: true,
    default: 'healthy_or_unclear',
  },
  confidenceScore: {
    type: Number,
    min: 0,
    max: 100,
    required: true,
    default: 0,
  },
  confidenceLevel: {
    type: String,
    enum: ['low', 'moderate', 'high'],
    default: 'moderate',
  },
  severity: {
    type: String,
    enum: ['low', 'moderate', 'high', 'unknown'],
    default: 'unknown',
  },
  visibleSymptoms: { type: [String], default: [] },
  possibleCauses: { type: [String], default: [] },
  recommendedActions: { type: [String], default: [] },
  preventionAdvice: { type: [String], default: [] },
  whenToConsultExpert: { type: String, trim: true, default: '' },
  safetyNotice: { type: String, trim: true, default: '' },
  needsMoreInfo: { type: Boolean, default: false },
  followUpQuestions: { type: [String], default: [] },
}, { _id: false });

const cropDiagnosisSchema = new mongoose.Schema({
  farmerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Farmer',
    required: true,
  },
  cropId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Crop',
    default: null,
  },
  fieldId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Field',
    default: null,
  },
  cropName: {
    type: String,
    required: true,
    trim: true,
    maxlength: [100, 'Crop name too long'],
  },
  fieldName: {
    type: String,
    trim: true,
    maxlength: [120, 'Field name too long'],
    default: '',
  },
  symptomsNote: {
    type: String,
    trim: true,
    maxlength: [1000, 'Symptoms note too long'],
    default: '',
  },
  imageThumbnail: {
    type: String,
    maxlength: [600000, 'Thumbnail image exceeds maximum allowed size'],
    default: '',
  },
  analysis: {
    type: analysisSchema,
    required: true,
  },
  modelUsed: {
    type: String,
    trim: true,
    default: 'auto',
  },
}, { timestamps: true });

cropDiagnosisSchema.index({ farmerId: 1, createdAt: -1 });
cropDiagnosisSchema.index({ farmerId: 1, cropName: 1, createdAt: -1 });

export default mongoose.model('CropDiagnosis', cropDiagnosisSchema);
