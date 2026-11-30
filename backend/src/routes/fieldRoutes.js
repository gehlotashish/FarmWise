import express from 'express';
import protect from '../middleware/auth.js';
import { createField, getFieldsByFarmerId, getFieldById, updateField, deleteField } from '../controllers/fieldController.js';
import { validateFieldBody, validateFieldUpdate, handleValidationErrors, validateObjectId } from '../middleware/validate.js';

const router = express.Router();
router.use(protect);
router.post('/', validateFieldBody, handleValidationErrors, createField);
router.get('/farmer/:farmerId', validateObjectId('farmerId'), handleValidationErrors, getFieldsByFarmerId);
router.get('/:id', validateObjectId('id'), handleValidationErrors, getFieldById);
router.put('/:id', validateObjectId('id'), validateFieldUpdate, handleValidationErrors, updateField);
router.delete('/:id', validateObjectId('id'), handleValidationErrors, deleteField);

export default router;
