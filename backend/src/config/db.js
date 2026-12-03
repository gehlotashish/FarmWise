import mongoose from 'mongoose';

const connectDB = async () => {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
  try {
    const connection = await mongoose.connect(process.env.MONGODB_URI);
    if (process.env.NODE_ENV !== 'production') console.log(`MongoDB Connected: ${connection.connection.host}`);

    // Drop legacy non-partial unique indexes that cause E11000 when farmers
    // register using only email or only mobile. Partial unique indexes
    // (email_unique_partial / mobile_unique_partial) handle uniqueness safely.
    for (const legacyIndex of ['mobile_1', 'email_1']) {
      try {
        await mongoose.connection.collection('farmers').dropIndex(legacyIndex);
        console.log(`Dropped legacy ${legacyIndex} index from farmers collection`);
      } catch {
        // Index may already be absent — ignore.
      }
    }

    return connection;
  } catch (error) {
    console.error(`MongoDB connection failed: ${error.message}`);
    throw error;
  }
};

export default connectDB;
