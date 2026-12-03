import mongoose from 'mongoose';

const GLOBAL_CACHE_KEY = '__farmwiseMongooseCache';

const getCache = () => {
  if (!globalThis[GLOBAL_CACHE_KEY]) {
    globalThis[GLOBAL_CACHE_KEY] = {
      conn: null,
      promise: null,
      indexesCleaned: false,
    };
  }
  return globalThis[GLOBAL_CACHE_KEY];
};

const cleanupLegacyIndexesOnce = async (cache) => {
  if (cache.indexesCleaned) return;
  cache.indexesCleaned = true;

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
};

const connectDB = async () => {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('MONGODB_URI is required');
  }

  const cache = getCache();

  // Reuse an already-open connection (including test setups or warm serverless containers)
  if (mongoose.connection.readyState === 1) {
    cache.conn = mongoose;
    await cleanupLegacyIndexesOnce(cache);
    return cache.conn;
  }

  // If Mongoose is already mid-handshake outside cache.promise, wait for it
  if (mongoose.connection.readyState === 2 && !cache.promise) {
    cache.promise = mongoose.connection.asPromise().then(async () => {
      await cleanupLegacyIndexesOnce(cache);
      return mongoose;
    });
  }

  if (!cache.promise) {
    const options = {
      bufferCommands: false,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      maxPoolSize: 10,
    };

    cache.promise = mongoose.connect(uri, options).then(async (connection) => {
      if (process.env.NODE_ENV !== 'production') {
        console.log(`MongoDB Connected: ${connection.connection.host}`);
      }
      await cleanupLegacyIndexesOnce(cache);
      return connection;
    });
  }

  try {
    cache.conn = await cache.promise;
    return cache.conn;
  } catch (error) {
    cache.promise = null;
    cache.conn = null;
    console.error(`MongoDB connection failed: ${error.message}`);
    throw error;
  }
};

export default connectDB;
