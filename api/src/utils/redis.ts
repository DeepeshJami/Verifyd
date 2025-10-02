import { createClient, RedisClientType } from 'redis';

const url = process.env.REDIS_URL || 'redis://localhost:6379';
export const redis: RedisClientType = createClient({ url });

redis.on('error', (err: Error) => {
  console.error('Redis Client Error', err);
});

export async function ensureRedis(): Promise<void> {
  if (!redis.isOpen) {
    await redis.connect();
  }
}
