import KeyvRedis from '@keyv/redis'
import { CacheModule } from '@nestjs/cache-manager'
import { ConfigModule, ConfigService } from '@nestjs/config'

import type { Env } from '@/app/config/env.schema'
import type { DynamicModule } from '@nestjs/common'

export function createCacheModule(): DynamicModule {
  return CacheModule.registerAsync({
    isGlobal: true,
    imports: [ConfigModule],
    useFactory: (configService: ConfigService<Env, true>) => {
      const host = configService.get('REDIS_HOST', { infer: true })
      const port = configService.get('REDIS_PORT', { infer: true })
      const password = configService.get('REDIS_PASSWORD', { infer: true })
      const ttl = configService.get('REDIS_TTL', { infer: true }) * 1000

      const redisUrl = password
        ? `redis://:${password}@${host}:${port}`
        : `redis://${host}:${port}`

      return {
        ttl,
        stores: [new KeyvRedis(redisUrl)],
      }
    },
    inject: [ConfigService],
  })
}
