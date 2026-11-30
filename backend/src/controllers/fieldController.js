import Field from '../models/Field.js';
import Crop from '../models/Crop.js';
import mongoose from 'mongoose';

const ownerId = (req) => req.user?.id;

export const createField = async (req, res) => {
  try {
    const farmerId = ownerId(req);
    const { name, area, location, soilType, irrigationSource } = req.body;
    if (!farmerId || !name?.trim() || area === undefined) {
      return res.status(400).json({ success: false, message: 'Name and area are required' });
    }
    const field = await Field.create({
      name: name.trim(),
      area: Number(area),
      location: location?.trim() || '',
      soilType: soilType?.trim() || '',
      irrigationSource: irrigationSource?.trim() || '',
      farmerId,
    });
    return res.status(201).json({ success: true, data: field });
  } catch (error) {
    if (error.name === 'ValidationError') return res.status(400).json({ success: false, message: error.message });
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getFieldsByFarmerId = async (req, res) => {
  if (req.params.farmerId && req.params.farmerId !== ownerId(req)) return res.status(403).json({ success: false, message: 'Forbidden' });
  const page = Math.max(1, parseInt(req.query?.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query?.limit) || 20));
  const skip = (page - 1) * limit;
  const [fields, total] = await Promise.all([
    Field.find({ farmerId: ownerId(req) }).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Field.countDocuments({ farmerId: ownerId(req) }),
  ]);
  return res.json({ success: true, data: fields, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
};

export const getFieldById = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid field ID' });
  const field = await Field.findOne({ _id: req.params.id, farmerId: ownerId(req) });
  if (!field) return res.status(404).json({ success: false, message: 'Field not found' });
  return res.json({ success: true, data: field });
};

export const updateField = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ success: false, message: 'Invalid field ID' });
  const update = {};
  if (req.body.name !== undefined) {
    if (typeof req.body.name !== 'string' || !req.body.name.trim()) return res.status(400).json({ success: false, message: 'Invalid field name' });
    update.name = req.body.name.trim();
  }
  if (req.body.area !== undefined) {
    const area = Number(req.body.area);
    if (!Number.isFinite(area) || area <= 0) return res.status(400).json({ success: false, message: 'Area must be positive' });
    update.area = area;
  }
  if (req.body.location !== undefined) update.location = String(req.body.location).trim();
  if (req.body.soilType !== undefined) update.soilType = String(req.body.soilType).trim();
  if (req.body.irrigationSource !== undefined) update.irrigationSource = String(req.body.irrigationSource).trim();
  if (!Object.keys(update).length) return res.status(400).json({ success: false, message: 'No valid fields to update' });
  try {
    const field = await Field.findOneAndUpdate({ _id: id, farmerId: ownerId(req) }, { $set: update }, { returnDocument: 'after', runValidators: true });
    if (!field) return res.status(404).json({ success: false, message: 'Field not found' });
    return res.json({ success: true, data: field });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const deleteField = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ success: false, message: 'Invalid field ID' });
  const owned = await Field.exists({ _id: id, farmerId: ownerId(req) });
  if (!owned) return res.status(404).json({ success: false, message: 'Field not found' });
  if (await Crop.exists({ fieldId: id, farmerId: ownerId(req), status: 'active' })) {
    return res.status(409).json({ success: false, message: 'Cannot delete a field with active crops' });
  }
  await Field.deleteOne({ _id: id, farmerId: ownerId(req) });
  return res.json({ success: true, message: 'Field deleted successfully' });
};
