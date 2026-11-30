import test from 'node:test';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';

if (!process.env.MONGODB_TEST_URI) {
  dotenv.config({ path: '.env.test', override: false });
}

const testUri = process.env.MONGODB_TEST_URI;
const looksUnsafe = !testUri
  || !/^mongodb(?:\+srv)?:\/\//i.test(testUri)
  || /production|prod/i.test(testUri)
  || !/(test|ci|local)/i.test(testUri);

if (looksUnsafe) {
  test('MongoDB persistence suite requires isolated MONGODB_TEST_URI', { skip: true }, () => {});
} else {
  const mongoose = (await import('mongoose')).default;
  const { default: Farmer } = await import('../src/models/Farmer.js');
  const { default: Field } = await import('../src/models/Field.js');
  const { default: Crop } = await import('../src/models/Crop.js');
  const { createFarmer, updateFarmer } = await import('../src/controllers/farmerController.js');
  const { createField, getFieldsByFarmerId, deleteField } = await import('../src/controllers/fieldController.js');
  const { createCrop, getCropsByFarmerId, getCropsByFieldId } = await import('../src/controllers/cropController.js');
  const { responseMock, requestMock } = await import('./helpers.js');
  const createdIds = { farmers: [], fields: [], crops: [] };

  const farmer = (email) => Farmer.create({ email, profileCompleted: false });

  test.before(async () => {
    await mongoose.connect(testUri, { serverSelectionTimeoutMS: 5000 });
  });

  test.after(async () => {
    await Crop.deleteMany({ _id: { $in: createdIds.crops } });
    await Field.deleteMany({ _id: { $in: createdIds.fields } });
    await Farmer.deleteMany({ _id: { $in: createdIds.farmers } });
    await mongoose.disconnect();
  });

  test('farmer profile creation and retrieval persist one farmer', async () => {
    const record = await farmer('farmer@example.com');
    createdIds.farmers.push(record._id);
    const response = responseMock();
    await createFarmer(requestMock({ userId: record._id.toString(), body: {
      name: 'Test Farmer', state: 'Rajasthan', district: 'Jaipur', village: 'Village', landArea: 2, numberOfFields: 1,
    } }), response);
    assert.equal(response.statusCode, 200);
    const saved = await Farmer.findById(record._id).lean();
    assert.equal(saved.name, 'Test Farmer');
    assert.equal(saved.profileCompleted, true);
    assert.equal(await Farmer.countDocuments({ email: 'farmer@example.com' }), 1);
  });

  test('farmer profile update preserves identity without duplicate records', async () => {
    const record = await farmer('farmer2@example.com');
    createdIds.farmers.push(record._id);
    const response = responseMock();
    await updateFarmer(requestMock({ userId: record._id.toString(), params: { id: record._id.toString() }, body: {
      email: 'farmer3@example.com', farmerId: '507f1f77bcf86cd799439099', _id: '507f1f77bcf86cd799439099', name: 'Updated',
    } }), response);
    assert.equal(response.statusCode, 200);
    const saved = await Farmer.findById(record._id).lean();
    assert.equal(saved.email, 'farmer2@example.com');
    assert.equal(saved.name, 'Updated');
    assert.equal(await Farmer.countDocuments({ _id: record._id }), 1);
  });

  test('field creation and retrieval are scoped to its farmer', async () => {
    const owner = await farmer('farmer4@example.com');
    const other = await farmer('farmer5@example.com');
    createdIds.farmers.push(owner._id, other._id);
    const createResponse = responseMock();
    await createField(requestMock({ userId: owner._id.toString(), body: { name: 'North', area: 2, location: 'Village' } }), createResponse);
    assert.equal(createResponse.statusCode, 201);
    const field = createResponse.body.data;
    createdIds.fields.push(field._id);
    const listResponse = responseMock();
    await getFieldsByFarmerId(requestMock({ userId: owner._id.toString(), params: { farmerId: owner._id.toString() } }), listResponse);
    assert.equal(listResponse.statusCode, 200);
    assert.equal(listResponse.body.data.length, 1);
    const otherResponse = responseMock();
    await getFieldsByFarmerId(requestMock({ userId: other._id.toString(), params: { farmerId: owner._id.toString() } }), otherResponse);
    assert.equal(otherResponse.statusCode, 403);
  });

  test('crop creation and retrieval preserve crop-field ownership', async () => {
    const owner = await farmer('farmer6@example.com');
    const other = await farmer('farmer7@example.com');
    createdIds.farmers.push(owner._id, other._id);
    const field = await Field.create({ name: 'South', area: 3, farmerId: owner._id });
    createdIds.fields.push(field._id);
    const createResponse = responseMock();
    await createCrop(requestMock({ userId: owner._id.toString(), body: { fieldId: field._id.toString(), crop: 'Wheat', area: 1, sowingDate: '2026-01-01' } }), createResponse);
    assert.equal(createResponse.statusCode, 201);
    const crop = createResponse.body.data;
    createdIds.crops.push(crop._id);
    assert.equal(crop.farmerId.toString(), owner._id.toString());
    assert.equal(crop.fieldId.toString(), field._id.toString());
    const listResponse = responseMock();
    await getCropsByFieldId(requestMock({ userId: owner._id.toString(), params: { fieldId: field._id.toString() } }), listResponse);
    assert.equal(listResponse.statusCode, 200);
    assert.equal(listResponse.body.data.length, 1);
    const otherResponse = responseMock();
    await getCropsByFarmerId(requestMock({ userId: other._id.toString(), params: { farmerId: owner._id.toString() } }), otherResponse);
    assert.equal(otherResponse.statusCode, 403);
  });

  test('field deletion is protected while active crops exist', async () => {
    const owner = await farmer('farmer8@example.com');
    createdIds.farmers.push(owner._id);
    const field = await Field.create({ name: 'Protected', area: 2, farmerId: owner._id });
    createdIds.fields.push(field._id);
    const crop = await Crop.create({ farmerId: owner._id, fieldId: field._id, crop: 'Rice', area: 1, sowingDate: new Date(), status: 'active' });
    createdIds.crops.push(crop._id);
    const response = responseMock();
    await deleteField(requestMock({ userId: owner._id.toString(), params: { id: field._id.toString() } }), response);
    assert.equal(response.statusCode, 409);
    assert.ok(await Field.exists({ _id: field._id }));
  });
}
