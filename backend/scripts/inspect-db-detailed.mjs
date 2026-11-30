import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Farmer from '../src/models/Farmer.js';
import Field from '../src/models/Field.js';
import Crop from '../src/models/Crop.js';

dotenv.config();
await mongoose.connect(process.env.MONGODB_URI);

const farmer = await Farmer.findOne({ email: 'gehlotashish5000@gmail.com' }).lean();
console.log('=== FARMER ===');
console.log(farmer);

const fields = await Field.find({ farmerId: farmer._id }).lean();
console.log('\n=== FIELDS ===');
console.log(fields);

const crops = await Crop.find({ farmerId: farmer._id }).lean();
console.log('\n=== CROPS ===');
console.log(crops);

await mongoose.disconnect();
process.exit(0);