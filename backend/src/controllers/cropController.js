import Crop from '../models/Crop.js';
import Field from '../models/Field.js';
import CompletedTask from '../models/CompletedTask.js';
import mongoose from 'mongoose';

const ownerId = (req) => req.user?.id;
const allowedStatuses = ['active', 'completed'];

const validateFieldCapacity = async ({ fieldId, farmerId, requestedArea, excludeCropId = null }) => {
  const field = await Field.findOne({ _id: fieldId, farmerId }).lean();
  if (!field) {
    return { errorStatus: 403, errorMessage: 'Field does not belong to you' };
  }

  const query = { fieldId, farmerId, status: 'active' };
  if (excludeCropId) {
    query._id = { $ne: excludeCropId };
  }
  const activeCrops = await Crop.find(query).select('area').lean();
  const usedArea = activeCrops.reduce((sum, item) => sum + Number(item.area || 0), 0);
  const remainingArea = Math.max(0, Number(field.area || 0) - usedArea);

  if (requestedArea > remainingArea + 1e-6) {
    return {
      errorStatus: 400,
      errorMessage: `Requested crop area (${requestedArea} acres) exceeds remaining field area (${remainingArea.toFixed(2)} acres)`,
    };
  }

  return { field };
};

export const createCrop = async (req, res) => {
  try {
    const farmerId = ownerId(req);
    const { fieldId, crop, area, sowingDate, status = 'active' } = req.body;
    if (!farmerId || !mongoose.Types.ObjectId.isValid(fieldId) || !crop?.trim() || area === undefined || !sowingDate) {
      return res.status(400).json({ success: false, message: 'Valid field, crop, area and sowing date are required' });
    }
    if (!allowedStatuses.includes(status)) return res.status(400).json({ success: false, message: 'Invalid status' });

    const numericArea = Number(area);
    const date = new Date(sowingDate);
    if (!Number.isFinite(numericArea) || numericArea <= 0 || Number.isNaN(date.getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid crop values' });
    }

    if (status === 'active') {
      const capacity = await validateFieldCapacity({ fieldId, farmerId, requestedArea: numericArea });
      if (capacity.errorStatus) {
        return res.status(capacity.errorStatus).json({ success: false, message: capacity.errorMessage });
      }
    } else if (!await Field.exists({ _id: fieldId, farmerId })) {
      return res.status(403).json({ success: false, message: 'Field does not belong to you' });
    }

    const created = await Crop.create({ farmerId, fieldId, crop: crop.trim(), area: numericArea, sowingDate: date, status });
    return res.status(201).json({ success: true, data: created });
  } catch (error) {
    if (error.name === 'ValidationError') return res.status(400).json({ success: false, message: error.message });
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getCropsByFarmerId = async (req, res) => {
  if (req.params.farmerId && req.params.farmerId !== ownerId(req)) return res.status(403).json({ success: false, message: 'Forbidden' });
  const page = Math.max(1, parseInt(req.query?.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query?.limit) || 20));
  const skip = (page - 1) * limit;
  const [data, total] = await Promise.all([
    Crop.find({ farmerId: ownerId(req) }).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Crop.countDocuments({ farmerId: ownerId(req) }),
  ]);
  return res.json({ success: true, data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
};

export const getCropsByFieldId = async (req, res) => {
  const { fieldId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(fieldId)) return res.status(400).json({ success: false, message: 'Invalid field ID' });
  if (!await Field.exists({ _id: fieldId, farmerId: ownerId(req) })) return res.status(404).json({ success: false, message: 'Field not found' });
  const page = Math.max(1, parseInt(req.query?.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query?.limit) || 20));
  const skip = (page - 1) * limit;
  const [data, total] = await Promise.all([
    Crop.find({ fieldId, farmerId: ownerId(req) }).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Crop.countDocuments({ fieldId, farmerId: ownerId(req) }),
  ]);
  return res.json({ success: true, data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
};

export const getCropById = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid crop ID' });
  const data = await Crop.findOne({ _id: req.params.id, farmerId: ownerId(req) });
  if (!data) return res.status(404).json({ success: false, message: 'Crop not found' });
  return res.json({ success: true, data });
};

export const updateCrop = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ success: false, message: 'Invalid crop ID' });
  const update = {};
  if (req.body.crop !== undefined) {
    if (typeof req.body.crop !== 'string' || !req.body.crop.trim()) return res.status(400).json({ success: false, message: 'Invalid crop name' });
    update.crop = req.body.crop.trim();
  }
  if (req.body.area !== undefined) {
    const area = Number(req.body.area);
    if (!Number.isFinite(area) || area <= 0) return res.status(400).json({ success: false, message: 'Area must be positive' });
    update.area = area;
  }
  if (req.body.sowingDate !== undefined) {
    const date = new Date(req.body.sowingDate);
    if (Number.isNaN(date.getTime())) return res.status(400).json({ success: false, message: 'Invalid sowing date' });
    update.sowingDate = date;
  }
  if (req.body.status !== undefined) {
    if (!allowedStatuses.includes(req.body.status)) return res.status(400).json({ success: false, message: 'Invalid status' });
    update.status = req.body.status;
  }
  if (req.body.fieldId !== undefined) {
    if (!mongoose.Types.ObjectId.isValid(req.body.fieldId)) return res.status(400).json({ success: false, message: 'Invalid field ID' });
    if (!await Field.exists({ _id: req.body.fieldId, farmerId: ownerId(req) })) return res.status(403).json({ success: false, message: 'Field does not belong to you' });
    update.fieldId = req.body.fieldId;
  }
  if (!Object.keys(update).length) return res.status(400).json({ success: false, message: 'No valid fields to update' });

  try {
    const existing = await Crop.findOne({ _id: id, farmerId: ownerId(req) }).lean();
    if (!existing) return res.status(404).json({ success: false, message: 'Crop not found' });

    const nextStatus = update.status ?? existing.status;
    const nextFieldId = update.fieldId ?? existing.fieldId;
    const nextArea = update.area ?? existing.area;

    if (nextStatus === 'active') {
      const capacity = await validateFieldCapacity({
        fieldId: nextFieldId,
        farmerId: ownerId(req),
        requestedArea: nextArea,
        excludeCropId: id,
      });
      if (capacity.errorStatus) {
        return res.status(capacity.errorStatus).json({ success: false, message: capacity.errorMessage });
      }
    }

    const data = await Crop.findOneAndUpdate(
      { _id: id, farmerId: ownerId(req) },
      { $set: update },
      { returnDocument: 'after', runValidators: true }
    );
    if (!data) return res.status(404).json({ success: false, message: 'Crop not found' });
    return res.json({ success: true, data });
  } catch (error) {
    if (error.name === 'ValidationError') return res.status(400).json({ success: false, message: error.message });
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const deleteCrop = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid crop ID' });
  try {
    const data = await Crop.findOneAndDelete({ _id: req.params.id, farmerId: ownerId(req) });
    if (!data) return res.status(404).json({ success: false, message: 'Crop not found' });
    await CompletedTask.deleteMany({ cropId: req.params.id, farmerId: ownerId(req) });
    return res.json({ success: true, message: 'Crop deleted successfully' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};
