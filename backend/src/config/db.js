import mongoose from 'mongoose';

const connectDB = async () => {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
  try {
    const connection = await mongoose.connect(process.env.MONGODB_URI);
    if (process.env.NODE_ENV !== 'production') console.log(`MongoDB Connected: ${connection.connection.host}`);

    // Drop stale mobile_1 index (was unique when mobile was mandatory).
    // Now mobile is optional; keeping this index causes E11000 when creating
    // farmers with mobile: null. Safe to drop — email index stays intact.
    try {
      await mongoose.connection.collection('farmers').dropIndex('mobile_1');
      console.log('Dropped stale mobile_1 index from farmers collection');
    } catch (indexError) {
      // Index may already be absent — ignore.
    }

    return connection;
  } catch (error) {
    console.error(`MongoDB connection failed: ${error.message}`);
    throw error;
  }
};

export default connectDB;
