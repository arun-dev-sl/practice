import { ConflictException, UnauthorizedException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@workspace/database', () => ({
  accountsTable: { id: 'id' },
  sessionsTable: { id: 'id', userId: 'userId' },
  usersTable: { id: 'id' },
}))

vi.mock('drizzle-orm', () => ({
  eq: vi.fn((a, b) => ({ field: a, value: b })),
}))

import { AuthSessionDto } from '@/modules/auth/application/dtos/auth-session.dto'

import { AuthService } from './auth.service'

function createMocks(overrides?: Record<string, unknown>) {
  const authIdentityRepo = {
    existsByIdentifier: vi.fn().mockResolvedValue(false),
    findByProviderAndIdentifier: vi.fn(),
    findByUserId: vi.fn().mockResolvedValue([]),
    findByUserIdAndProvider: vi.fn(),
    save: vi.fn(),
    ...overrides?.authIdentityRepo as object,
  }

  const authSessionRepo = {
    save: vi.fn(),
    findByToken: vi.fn(),
    findById: vi.fn(),
    delete: vi.fn().mockResolvedValue(true),
    deleteAllByUserId: vi.fn().mockResolvedValue(1),
    ...overrides?.authSessionRepo as object,
  }

  const passwordHasher = {
    hash: vi.fn().mockResolvedValue('hashed-password'),
    verify: vi.fn().mockResolvedValue(true),
    ...overrides?.passwordHasher as object,
  }

  const userRoleRepo = {
    getRole: vi.fn().mockResolvedValue('USER'),
    ...overrides?.userRoleRepo as object,
  }

  const userRepo = {
    create: vi.fn().mockResolvedValue({ id: 'user-id' }),
    ...overrides?.userRepo as object,
  }

  const db = {
    transaction: vi.fn((cb: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        insert: vi.fn().mockReturnValue({
          values: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([{ id: 'id' }]),
          }),
        }),
        delete: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue({ rowCount: 1 }),
        }),
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue({ rowCount: 1 }),
          }),
        }),
      }
      return cb(tx)
    }),
    ...overrides?.db as object,
  }

  const jwtService = {
    sign: vi.fn().mockReturnValue('jwt-access-token'),
    ...overrides?.jwtService as object,
  }

  const configService = {
    get: vi.fn().mockReturnValue('7d'),
    ...overrides?.configService as object,
  }

  return { authIdentityRepo, authSessionRepo, passwordHasher, userRoleRepo, userRepo, db, jwtService, configService }
}

function createService(overrides?: Record<string, unknown>) {
  const mocks = createMocks(overrides)
  const service = new AuthService(
    mocks.authIdentityRepo as never,
    mocks.authSessionRepo as never,
    mocks.passwordHasher as never,
    mocks.userRoleRepo as never,
    mocks.userRepo as never,
    mocks.db as never,
    mocks.jwtService as never as JwtService,
    mocks.configService as never,
  )
  return { service, ...mocks }
}

describe('AuthService', () => {
  describe('register', () => {
    it('should throw ConflictException if email already exists', async () => {
      const { service } = createService({
        authIdentityRepo: { existsByIdentifier: vi.fn().mockResolvedValue(true) },
      })

      await expect(
        service.register('test@example.com', 'password123', 'Test User'),
      ).rejects.toThrow(ConflictException)
    })

    it('should return tokens on successful registration', async () => {
      const { service } = createService()

      const result = await service.register('test@example.com', 'password123', 'Test User')

      expect(result).toHaveProperty('accessToken')
      expect(result).toHaveProperty('refreshToken')
      expect(result.user).toHaveProperty('email', 'test@example.com')
    })

    it('should use db.transaction for atomic registration', async () => {
      const { service, db } = createService()

      await service.register('test@example.com', 'password123', 'Test User')

      expect(db.transaction).toHaveBeenCalledOnce()
    })
  })

  describe('login', () => {
    it('should throw UnauthorizedException for unknown email', async () => {
      const { service } = createService({
        authIdentityRepo: {
          findByProviderAndIdentifier: vi.fn().mockResolvedValue(null),
          existsByIdentifier: vi.fn().mockResolvedValue(false),
        },
      })

      await expect(
        service.login('unknown@example.com', 'password'),
      ).rejects.toThrow(UnauthorizedException)
    })

    it('should throw UnauthorizedException for wrong password', async () => {
      const { service } = createService({
        authIdentityRepo: {
          findByProviderAndIdentifier: vi.fn().mockResolvedValue({
            userId: 'user-1',
            password: 'hashed',
            updatedAt: new Date(),
            save: vi.fn(),
          }),
          existsByIdentifier: vi.fn().mockResolvedValue(false),
          save: vi.fn(),
        },
        passwordHasher: { verify: vi.fn().mockResolvedValue(false), hash: vi.fn() },
      })

      await expect(
        service.login('test@example.com', 'wrong-password'),
      ).rejects.toThrow(UnauthorizedException)
    })
  })

  describe('refreshToken', () => {
    it('should throw UnauthorizedException for invalid refresh token', async () => {
      const { service } = createService({
        authSessionRepo: {
          findByToken: vi.fn().mockResolvedValue(null),
          save: vi.fn(),
          delete: vi.fn(),
          deleteAllByUserId: vi.fn(),
        },
      })

      await expect(
        service.refreshToken('invalid-token'),
      ).rejects.toThrow(UnauthorizedException)
    })

    it('should throw UnauthorizedException for expired session', async () => {
      const expiredSession = new AuthSessionDto({
        id: 'sess-1',
        userId: 'user-1',
        token: 'token',
        expiresAt: new Date(Date.now() - 1000),
        ipAddress: null,
        userAgent: null,
        createdAt: new Date(),
      })

      const { service } = createService({
        authSessionRepo: {
          findByToken: vi.fn().mockResolvedValue(expiredSession),
          save: vi.fn(),
          delete: vi.fn(),
          deleteAllByUserId: vi.fn(),
        },
      })

      await expect(
        service.refreshToken('some-token'),
      ).rejects.toThrow(UnauthorizedException)
    })
  })
})
