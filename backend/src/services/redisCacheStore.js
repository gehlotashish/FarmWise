import Redis from 'ioredis';

/**
 * Generic Redis cache store with TTL support.
 * Falls back to in-memory Map if Redis is unavailable (development).
 */
class RedisCacheStore {
  constructor(prefix = 'cache:') {
    this.client = null;
    this.fallbackStore = new Map();
    this.useFallback = false;
    this.prefix = prefix;
  }

  async connect() {
    const redisUrl = (process.env.REDIS_URL || '').trim();
    if (!redisUrl) {
      this.useFallback = true;
      return false;
    }

    try {
      this.client = new Redis(redisUrl, {
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => {
          if (times > 3) return null; // Stop retrying, use fallback
          return Math.min(times * 200, 2000);
        },
        lazyConnect: true,
        ...(redisUrl.startsWith('rediss://') ? { tls: {} } : {}),
      });

      this.client.on('error', (err) => {
        console.warn(`[RedisCacheStore:${this.prefix}] Redis error, using fallback:`, err.message);
        this.useFallback = true;
      });

      this.client.on('connect', () => {
        console.log(`[RedisCacheStore:${this.prefix}] Redis connected`);
        this.useFallback = false;
      });

      await this.client.connect();
      return true;
    } catch (error) {
      console.warn(`[RedisCacheStore:${this.prefix}] Redis connection failed, using in-memory fallback:`, error.message);
      this.useFallback = true;
      return false;
    }
  }

  async set(key, data, ttlMs) {
    const fullKey = this.prefix + key;
    const value = JSON.stringify(data);
    if (this.useFallback || !this.client) {
      this.fallbackStore.set(key, { data, expiresAt: Date.now() + ttlMs });
      return;
    }
    const ttlSeconds = Math.ceil(ttlMs / 1000);
    await this.client.setex(fullKey, ttlSeconds, value);
  }

  async get(key) {
    const fullKey = this.prefix + key;
    if (this.useFallback || !this.client) {
      const entry = this.fallbackStore.get(key);
      if (entry && entry.expiresAt > Date.now()) {
        return entry.data;
      }
      if (entry) this.fallbackStore.delete(key);
      return undefined;
    }
    const value = await this.client.get(fullKey);
    return value ? JSON.parse(value) : undefined;
  }

  async delete(key) {
    const fullKey = this.prefix + key;
    if (this.useFallback || !this.client) {
      this.fallbackStore.delete(key);
      return;
    }
    await this.client.del(fullKey);
  }

  async clear() {
    if (this.useFallback || !this.client) {
      this.fallbackStore.clear();
      return;
    }
    const keys = await this.client.keys(this.prefix + '*');
    if (keys.length) await this.client.del(...keys);
  }

  async disconnect() {
    if (this.client) {
      await this.client.quit();
      this.client = null;
    }
    this.fallbackStore.clear();
  }

  // For testing only
  _getFallbackStore() {
    return this.fallbackStore;
  }
}

export const mandiCacheStore = new RedisCacheStore('mandi:');
export const aiCacheStore = new RedisCacheStore('ai:');
export const cropConfigCacheStore = new RedisCacheStore('crop-config:');
export const taskConfigCacheStore = new RedisCacheStore('task-config:');
export const farmingAdviceCacheStore = new RedisCacheStore('farming-advice:');
export const masterDataCacheStore = new RedisCacheStore('master-data:');
export const expenseCacheStore = new RedisCacheStore('expense-templates:');
export const cropRecommendationCacheStore = new RedisCacheStore('crop-recommendations:');