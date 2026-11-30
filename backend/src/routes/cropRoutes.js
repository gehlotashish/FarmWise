import express from 'express';
import protect from '../middleware/auth.js';
import { createCrop, getCropsByFarmerId, getCropsByFieldId, getCropById, updateCrop, deleteCrop } from '../controllers/cropController.js';
import { validateCropBody, validateCropUpdate, handleValidationErrors, validateObjectId } from '../middleware/validate.js';

const router = express.Router();
router.use(protect);
router.post('/', validateCropBody, handleValidationErrors, createCrop);
router.get('/farmer/:farmerId', validateObjectId('farmerId'), handleValidationErrors, getCropsByFarmerId);
router.get('/field/:fieldId', validateObjectId('fieldId'), handleValidationErrors, getCropsByFieldId);
router.get('/:id', validateObjectId('id'), handleValidationErrors, getCropById);
router.put('/:id', validateObjectId('id'), validateCropUpdate, handleValidationErrors, updateCrop);
router.delete('/:id', validateObjectId('id'), handleValidationErrors, deleteCrop);

export default router;
