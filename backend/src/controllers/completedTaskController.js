import mongoose from 'mongoose';
import CompletedTask from '../models/CompletedTask.js';
import Crop from '../models/Crop.js';
import Field from '../models/Field.js';

const ownerId = (req) => req.user?.id;

export const getCompletedTasks = async (req, res) => {
  try {
    const farmerId = ownerId(req);
    if (!farmerId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const filter = { farmerId };
    const { cropId, fieldId } = req.query || {};

    if (cropId !== undefined && cropId !== '') {
      if (!mongoose.Types.ObjectId.isValid(cropId)) {
        return res.status(400).json({ success: false, message: 'Invalid crop ID' });
      }
      const crop = await Crop.findById(cropId).select('farmerId').lean();
      if (crop && String(crop.farmerId) !== String(farmerId)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Crop does not belong to you' });
      }
      filter.cropId = cropId;
    }

    if (fieldId !== undefined && fieldId !== '') {
      if (!mongoose.Types.ObjectId.isValid(fieldId)) {
        return res.status(400).json({ success: false, message: 'Invalid field ID' });
      }
      const field = await Field.findById(fieldId).select('farmerId').lean();
      if (field && String(field.farmerId) !== String(farmerId)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Field does not belong to you' });
      }
      filter.fieldId = fieldId;
    }

    const tasks = await CompletedTask.find(filter).sort({ completedAt: -1 }).lean();
    return res.json({ success: true, data: tasks });
  } catch (error) {
    console.error('[CompletedTasks] Get error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const markTaskCompleted = async (req, res) => {
  try {
    const farmerId = ownerId(req);
    if (!farmerId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const { cropId, fieldId, taskId, taskTitle = '', taskType = '' } = req.body || {};
    const normalizedTaskId = typeof taskId === 'string' ? taskId.trim() : '';

    if (!cropId || !mongoose.Types.ObjectId.isValid(cropId) || !normalizedTaskId) {
      return res.status(400).json({ success: false, message: 'Valid crop ID and task ID are required' });
    }

    const crop = await Crop.findById(cropId).lean();
    if (!crop) {
      return res.status(404).json({ success: false, message: 'Crop not found' });
    }
    if (String(crop.farmerId) !== String(farmerId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Crop does not belong to you' });
    }

    const resolvedFieldId = crop.fieldId;
    if (fieldId !== undefined && fieldId !== null && String(fieldId).trim() !== '') {
      if (!mongoose.Types.ObjectId.isValid(fieldId)) {
        return res.status(400).json({ success: false, message: 'Invalid field ID' });
      }
      if (String(fieldId) !== String(resolvedFieldId)) {
        return res.status(400).json({ success: false, message: 'Field does not match crop field' });
      }
    }

    if (!resolvedFieldId || !(await Field.exists({ _id: resolvedFieldId, farmerId }))) {
      return res.status(403).json({ success: false, message: 'Forbidden: Field does not belong to you' });
    }

    const existing = await CompletedTask.findOne({
      farmerId,
      cropId,
      taskId: normalizedTaskId,
    }).lean();

    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'Task is already marked as completed',
        data: existing,
      });
    }

    const created = await CompletedTask.create({
      farmerId,
      cropId,
      fieldId: resolvedFieldId,
      taskId: normalizedTaskId,
      taskTitle: typeof taskTitle === 'string' ? taskTitle.trim().slice(0, 200) : '',
      taskType: typeof taskType === 'string' ? taskType.trim().slice(0, 50) : '',
      completedAt: new Date(),
    });

    return res.status(201).json({ success: true, data: created });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Task is already marked as completed' });
    }
    if (error.name === 'ValidationError') {
      return res.status(400).json({ success: false, message: error.message });
    }
    console.error('[CompletedTasks] Mark completed error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const markTaskIncomplete = async (req, res) => {
  try {
    const farmerId = ownerId(req);
    if (!farmerId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const { cropId, taskId } = req.params || {};
    const normalizedTaskId = typeof taskId === 'string' ? taskId.trim() : '';

    if (!cropId || !mongoose.Types.ObjectId.isValid(cropId) || !normalizedTaskId) {
      return res.status(400).json({ success: false, message: 'Valid crop ID and task ID are required' });
    }

    const crop = await Crop.findById(cropId).select('farmerId').lean();
    if (crop && String(crop.farmerId) !== String(farmerId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Crop does not belong to you' });
    }

    const deleted = await CompletedTask.findOneAndDelete({
      farmerId,
      cropId,
      taskId: normalizedTaskId,
    }).lean();

    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Completed task record not found' });
    }

    return res.json({
      success: true,
      message: 'Task marked as incomplete',
      data: deleted,
    });
  } catch (error) {
    console.error('[CompletedTasks] Mark incomplete error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};
