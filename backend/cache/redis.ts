import { Redis } from 'ioredis';
import { loadEnv } from '../config/env.js';
import { logger } from '../logging/logger.js';

export interface ICache {
  get(key: string): Promise<string | null>;
  setex(key: string, ttl: number, value: string): Promise<void>;
  del(key: string): Promise<number>;
  /** Reads and deletes in one step: of any number of simultaneous callers, one gets the value. */
  take(key: string): Promise<string | null>;
  /** Replace a live value only if it has not changed since the caller read it. */
  replaceIfValue(key: string, expected: string, value: string, ttl: number): Promise<boolean>;
  setnx(key: string, ttl: number, value: string): Promise<boolean>;
  /** Deletes the key only while it still holds `value`: a lock is released by its owner alone. */
  delIfValue(key: string, value: string): Promise<boolean>;
  /** Gives the key `ttl` more seconds only while it still holds `value`; false means the lock is no longer ours. */
  expireIfValue(key: string, ttl: number, value: string): Promise<boolean>;
  ping(): Promise<'PONG'>;
}

class MemoryCache implements ICache {
  private store = new Map<string, { v: string; exp: number }>();
  private sweep() {
    const now = Date.now();
    for (const [k, e] of this.store) if (e.exp < now) this.store.delete(k);
  }
  async get(key: string) {
    this.sweep();
    const e = this.store.get(key);
    return e ? e.v : null;
  }
  async setex(key: string, ttl: number, value: string) {
    this.store.set(key, { v: value, exp: Date.now() + ttl * 1000 });
  }
  async del(key: string) {
    return this.store.delete(key) ? 1 : 0;
  }
  async replaceIfValue(key: string, expected: string, value: string, ttl: number) {
    this.sweep();
    if (this.store.get(key)?.v !== expected) return false;
    this.store.set(key, { v: value, exp: Date.now() + ttl * 1000 });
    return true;
  }
  async take(key: string) {
    // No await between the read and the delete, so no other caller can run in between.
    this.sweep();
    const e = this.store.get(key);
    this.store.delete(key);
    return e ? e.v : null;
  }
  async setnx(key: string, ttl: number, value: string) {
    this.sweep();
    if (this.store.has(key)) return false;
    await this.setex(key, ttl, value);
    return true;
  }
  async delIfValue(key: string, value: string) {
    this.sweep();
    if (this.store.get(key)?.v !== value) return false;
    this.store.delete(key);
    return true;
  }
  async expireIfValue(key: string, ttl: number, value: string) {
    this.sweep();
    const entry = this.store.get(key);
    if (entry?.v !== value) return false;
    entry.exp = Date.now() + ttl * 1000;
    return true;
  }
  async ping() {
    return 'PONG' as const;
  }
}

class RedisCache implements ICache {
  constructor(private c: Redis) {}
  get(key: string) {
    return this.c.get(key);
  }
  async setex(key: string, ttl: number, value: string) {
    await this.c.setex(key, ttl, value);
  }
  del(key: string) {
    return this.c.del(key);
  }
  async replaceIfValue(key: string, expected: string, value: string, ttl: number) {
    return (await this.c.eval(
      "if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3]) return 1",
      1, key, expected, value, String(ttl),
    )) === 1;
  }
  async take(key: string) {
    // A script runs as one command on the server; unlike GETDEL it needs no particular Redis version.
    const value = await this.c.eval("local v = redis.call('GET', KEYS[1]) if v then redis.call('DEL', KEYS[1]) end return v", 1, key);
    return typeof value === 'string' ? value : null;
  }
  async setnx(key: string, ttl: number, value: string) {
    return (await this.c.set(key, value, 'EX', ttl, 'NX')) === 'OK';
  }
  async delIfValue(key: string, value: string) {
    return (await this.c.eval("if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0", 1, key, value)) === 1;
  }
  async expireIfValue(key: string, ttl: number, value: string) {
    return (await this.c.eval("if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('EXPIRE', KEYS[1], ARGV[2]) end return 0", 1, key, value, String(ttl))) === 1;
  }
  async ping() {
    return (await this.c.ping()) as 'PONG';
  }
}

/** The Redis cache on a connection of the caller's own. */
export const createRedisCache = (client: Redis): ICache => new RedisCache(client);

let cached: ICache | null = null;

export function getCache(): ICache {
  if (cached) return cached;
  const env = loadEnv();
  if (env.REDIS_URL) {
    const client = new Redis(env.REDIS_URL);
    client.on('error', e => logger.error({ err: e }, 'redis_error'));
    cached = new RedisCache(client);
    return cached;
  }
  if (env.NODE_ENV === 'production') throw new Error('REDIS_URL required in production');
  logger.warn('using in-memory cache');
  cached = new MemoryCache();
  return cached;
}
