import { BadRequestException } from '@nestjs/common'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { ZodValidationPipe } from './zod-validation.pipe'

describe('ZodValidationPipe', () => {
  const schema = z.object({
    name: z.string().min(1),
    age: z.number().int().positive(),
  })

  const pipe = new ZodValidationPipe(schema)

  it('should pass valid input through', () => {
    const input = { name: 'Alice', age: 30 }
    const result = pipe.transform(input, { type: 'body' })
    expect(result).toEqual(input)
  })

  it('should strip unknown properties', () => {
    const input = { name: 'Alice', age: 30, extra: 'field' }
    const result = pipe.transform(input, { type: 'body' })
    expect(result).toEqual({ name: 'Alice', age: 30 })
  })

  it('should throw BadRequestException on invalid input', () => {
    const input = { name: '', age: -1 }
    expect(() => pipe.transform(input, { type: 'body' })).toThrow(BadRequestException)
  })

  it('should include error details in exception', () => {
    const input = { age: 'not-a-number' }
    try {
      pipe.transform(input, { type: 'body' })
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException)
      const response = (error as BadRequestException).getResponse()
      expect(response).toHaveProperty('errors')
    }
  })
})
