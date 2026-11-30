import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Farmer from '../src/models/Farmer.js';
import Field from '../src/models/Field.js';
import Crop from '../src/models/Crop.js';

dotenv.config();
await mongoose.connect(process.env.MONGODB_URI);

const farmers = await Farmer.find({}).lean();
console.log('=== FARMER RECORDS ===');
console.log('Total farmers:', farmers.length);
for (const f of farmers) {
  const fieldCount = await Field.countDocuments({ farmerId: f._id });
  const cropCount = await Crop.countDocuments({ farmerId: f._id });
  console.log('---');
  console.log('id:', String(f._id));
  console.log('  email:', JSON.stringify(f.email));
  console.log('  name:', JSON.stringify(f.name));
  console.log('  mobile:', JSON.stringify(f.mobile));
  console.log('  profileCompleted:', f.profileCompleted);
  console.log('  fields:', fieldCount, ' crops:', cropCount);
  console.log('  state/district/village:', f.state, '/', f.district, '/', f.village);
  console.log('  landArea:', f.landArea, ' numberOfFields:', f.numberOfFields, ' currentCrop:', f.currentCrop);
}

await mongoose.disconnect();
process.exit(0);