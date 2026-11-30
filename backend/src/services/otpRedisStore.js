import Redis from 'ioredis';

/**
 * Redis-backed OTP store with TTL support.
 * Falls back to in-memory Map if Redis is unavailable (development).
 */
class OtpRedisStore {
  constructor() {
    this.client = null;
    this.fallbackStore = new Map();
    this.useFallback = false;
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
        console.warn('[OtpRedisStore] Redis error, using fallback:', err.message);
        this.useFallback = true;
      });

      this.client.on('connect', () => {
        console.log('[OtpRedisStore] Redis connected');
        this.useFallback = false;
      });

      await this.client.connect();
      return true;
    } catch (error) {
      console.warn('[OtpRedisStore] Redis connection failed, using in-memory fallback:', error.message);
      this.useFallback = true;
      return false;
    }
  }

  getPrefix() {
    return 'otp:';
  }

  async set(mobile, data, ttlMs) {
    const key = this.getPrefix() + mobile;
    const value = JSON.stringify(data);
    if (this.useFallback || !this.client) {
      this.fallbackStore.set(mobile, { ...data, expiresAt: Date.now() + ttlMs });
      return;
    }
    const ttlSeconds = Math.ceil(ttlMs / 1000);
    await this.client.setex(key, ttlSeconds, value);
  }

  async get(mobile) {
    const key = this.getPrefix() + mobile;
    if (this.useFallback || !this.client) {
      const entry = this.fallbackStore.get(mobile);
      if (entry && entry.expiresAt > Date.now()) {
        return entry;
      }
      if (entry) this.fallbackStore.delete(mobile);
      return undefined;
    }
    const value = await this.client.get(key);
    return value ? JSON.parse(value) : undefined;
  }

  async delete(mobile) {
    const key = this.getPrefix() + mobile;
    if (this.useFallback || !this.client) {
      this.fallbackStore.delete(mobile);
      return;
    }
    await this.client.del(key);
  }

  async clear() {
    if (this.useFallback || !this.client) {
      this.fallbackStore.clear();
      return;
    }
    const keys = await this.client.keys(this.getPrefix() + '*');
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

export const otpRedisStore = new OtpRedisStore();