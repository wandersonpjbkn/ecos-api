import * as Sentry from '@sentry/node'
import type { NextFunction, Response } from 'express'
import { MongoServerError } from 'mongodb'
import { Types } from 'mongoose'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { authenticate } from '@/middleware/authenticate.js'
import { User } from '@/models/User.js'
import { UserVisit } from '@/models/UserVisit.js'
import type { AuthRequest } from '@/types/index.ts'

vi.mock('@sentry/node', () => ({ setUser: vi.fn(), captureException: vi.fn() }))

vi.mock('jsonwebtoken', () => ({
  default: {
    decode: () => ({ header: { kid: 'kid' } }),
    verify: () => ({ sub: 'me-uid', email: 'me@ecos.test' }),
  },
}))

vi.mock('jwks-rsa', () => ({
  default: () => ({
    getSigningKey: (_kid: string, done: (err: null, key: { getPublicKey: () => string }) => void) =>
      done(null, { getPublicKey: () => 'key' }),
  }),
}))

vi.mock('@/utils/supabaseAdmin.js', () => ({ supabaseAccountExists: vi.fn(async () => true) }))

const me = new Types.ObjectId()

const storedUser = (lastSeenAt: string, status = 'active') => ({
  _id: me,
  supabase_uid: 'me-uid',
  email: 'me@ecos.test',
  name: 'Me',
  role: 'viewer',
  status,
  last_seen_at: new Date(lastSeenAt),
})

const run = async () => {
  const req = { headers: { authorization: 'Bearer token' } } as AuthRequest
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() }
  const next = vi.fn() as NextFunction
  await authenticate(req, res as unknown as Response, next)
  return { res, next }
}

describe('authenticate records the day of each visit in Brasília', () => {
  beforeEach(() => {
    process.env.SUPABASE_URL = 'https://supabase.test'
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('asks for the stored document before this visit', async () => {
    vi.setSystemTime(new Date('2026-12-04T13:00:00-03:00'))
    const update = vi
      .spyOn(User, 'findOneAndUpdate')
      .mockResolvedValue(storedUser('2026-12-04T09:00:00-03:00') as never)

    await run()

    expect(update.mock.calls[0]?.[2]).toEqual(expect.objectContaining({ new: false }))
  })

  it('records the first visit of a new day with the gap since the previous one', async () => {
    vi.setSystemTime(new Date('2026-12-04T10:00:00-03:00'))
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(
      storedUser('2026-12-01T15:00:00-03:00') as never,
    )
    const visit = vi.spyOn(UserVisit, 'updateOne').mockResolvedValue({} as never)

    const { next } = await run()

    expect(next).toHaveBeenCalled()
    expect(visit).toHaveBeenCalledWith(
      { user_id: me, day: '2026-12-04' },
      { $setOnInsert: { days_since_previous: 3 } },
      { upsert: true },
    )
  })

  it('writes nothing on a second daytime visit of the same day', async () => {
    vi.setSystemTime(new Date('2026-12-04T15:00:00-03:00'))
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(
      storedUser('2026-12-04T09:00:00-03:00') as never,
    )
    const visit = vi.spyOn(UserVisit, 'updateOne').mockResolvedValue({} as never)

    const { next } = await run()

    expect(next).toHaveBeenCalled()
    expect(visit).not.toHaveBeenCalled()
  })

  it('counts the day by Brasília, not by UTC', async () => {
    vi.setSystemTime(new Date('2026-12-04T22:30:00-03:00'))
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(
      storedUser('2026-12-04T20:00:00-03:00') as never,
    )
    const visit = vi.spyOn(UserVisit, 'updateOne').mockResolvedValue({} as never)

    await run()

    expect(visit).not.toHaveBeenCalled()
  })

  it('marks a later visit between midnight and 4h as night without creating the day', async () => {
    vi.setSystemTime(new Date('2026-12-04T02:15:00-03:00'))
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(
      storedUser('2026-12-04T01:00:00-03:00') as never,
    )
    const visit = vi.spyOn(UserVisit, 'updateOne').mockResolvedValue({} as never)

    await run()

    expect(visit).toHaveBeenCalledWith(
      { user_id: me, day: '2026-12-04' },
      { $set: { night: true } },
      { upsert: false },
    )
  })

  it('keeps the gap of the first visit when a simultaneous later one lands first', async () => {
    vi.setSystemTime(new Date('2026-12-04T01:00:00-03:00'))
    const seen = vi
      .spyOn(User, 'findOneAndUpdate')
      .mockResolvedValueOnce(storedUser('2026-11-29T20:00:00-03:00') as never)
      .mockResolvedValueOnce(storedUser('2026-12-04T01:00:00-03:00') as never)
    const visit = vi.spyOn(UserVisit, 'updateOne').mockResolvedValue({} as never)

    await run()
    await run()

    expect(seen).toHaveBeenCalledTimes(2)
    expect(visit).toHaveBeenCalledTimes(2)
    expect(visit).toHaveBeenNthCalledWith(
      1,
      { user_id: me, day: '2026-12-04' },
      { $setOnInsert: { days_since_previous: 5 }, $set: { night: true } },
      { upsert: true },
    )
    expect(visit).toHaveBeenNthCalledWith(
      2,
      { user_id: me, day: '2026-12-04' },
      { $set: { night: true } },
      { upsert: false },
    )
  })

  it('marks a visit between 5h and 7h as dawn', async () => {
    vi.setSystemTime(new Date('2026-12-04T06:30:00-03:00'))
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(
      storedUser('2026-12-03T22:00:00-03:00') as never,
    )
    const visit = vi.spyOn(UserVisit, 'updateOne').mockResolvedValue({} as never)

    await run()

    expect(visit).toHaveBeenCalledWith(
      { user_id: me, day: '2026-12-04' },
      { $setOnInsert: { days_since_previous: 1 }, $set: { dawn: true } },
      { upsert: true },
    )
  })

  it('leaves 4h and 7h outside night and dawn', async () => {
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(
      storedUser('2026-12-04T01:00:00-03:00') as never,
    )
    const visit = vi.spyOn(UserVisit, 'updateOne').mockResolvedValue({} as never)

    vi.setSystemTime(new Date('2026-12-04T04:00:00-03:00'))
    await run()
    vi.setSystemTime(new Date('2026-12-04T07:00:00-03:00'))
    await run()

    expect(visit).not.toHaveBeenCalled()
  })

  it('records a new account with no previous visit', async () => {
    vi.setSystemTime(new Date('2026-12-04T10:00:00-03:00'))
    vi.spyOn(User, 'findOneAndUpdate')
      .mockResolvedValueOnce(null as never)
      .mockResolvedValueOnce({
        value: storedUser('2026-12-04T10:00:00-03:00'),
        lastErrorObject: { updatedExisting: false },
      } as never)
    vi.spyOn(console, 'log').mockImplementation(() => undefined)
    const visit = vi.spyOn(UserVisit, 'updateOne').mockResolvedValue({} as never)

    await run()

    expect(visit).toHaveBeenCalledWith(
      { user_id: me, day: '2026-12-04' },
      { $setOnInsert: { days_since_previous: null } },
      { upsert: true },
    )
  })

  it('records nothing for a suspended account', async () => {
    vi.setSystemTime(new Date('2026-12-04T10:00:00-03:00'))
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(
      storedUser('2026-12-01T10:00:00-03:00', 'suspended') as never,
    )
    const visit = vi.spyOn(UserVisit, 'updateOne').mockResolvedValue({} as never)

    const { res } = await run()

    expect(res.status).toHaveBeenCalledWith(403)
    expect(visit).not.toHaveBeenCalled()
  })

  it('lets the request through and reports when the visit cannot be saved', async () => {
    vi.setSystemTime(new Date('2026-12-04T10:00:00-03:00'))
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(
      storedUser('2026-12-01T10:00:00-03:00') as never,
    )
    const failure = new Error('write failed')
    vi.spyOn(UserVisit, 'updateOne').mockRejectedValue(failure)

    const { next, res } = await run()

    expect(next).toHaveBeenCalled()
    expect(res.status).not.toHaveBeenCalled()
    expect(Sentry.captureException).toHaveBeenCalledWith(failure, expect.anything())
  })

  it('treats a duplicate from two simultaneous first visits as already saved', async () => {
    vi.setSystemTime(new Date('2026-12-04T10:00:00-03:00'))
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(
      storedUser('2026-12-01T10:00:00-03:00') as never,
    )
    vi.mocked(Sentry.captureException).mockClear()
    vi.spyOn(UserVisit, 'updateOne').mockRejectedValue(
      new MongoServerError({ message: 'E11000 duplicate key', code: 11000 }),
    )

    const { next } = await run()

    expect(next).toHaveBeenCalled()
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })
})
