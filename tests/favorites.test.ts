import express from 'express'
import type { NextFunction, Response } from 'express'
import { Types } from 'mongoose'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Book } from '@/models/Book.js'
import { Favorite } from '@/models/Favorite.js'
import { Permission } from '@/models/Permission.js'
import { ReadingEvent } from '@/models/ReadingEvent.js'
import { ReadingStatus } from '@/models/ReadingStatus.js'
import { User } from '@/models/User.js'
import { UserAchievement } from '@/models/UserAchievement.js'
import { UserVisit } from '@/models/UserVisit.js'
import bookRoutes from '@/routes/books.js'
import userRoutes from '@/routes/users.js'
import type { AuthRequest } from '@/types/index.ts'

const me = new Types.ObjectId()
const someoneElse = new Types.ObjectId()
const bookId = new Types.ObjectId()

vi.mock('@/middleware/authenticate.js', () => ({
  authenticate: (req: AuthRequest, _res: Response, next: NextFunction) => {
    req.user = {
      _id: me,
      supabase_uid: 'me-uid',
      email: 'admin@ecos.test',
      name: 'Admin',
      role: 'admin',
    }
    next()
  },
}))

vi.mock('@/utils/supabaseAdmin.js', () => ({
  deleteSupabaseAccount: vi.fn(async () => undefined),
  setSupabaseSuspended: vi.fn(async () => undefined),
  SupabaseAdminError: class SupabaseAdminError extends Error {},
}))

const buildApp = () => {
  const app = express()
  app.use(express.json())
  app.use('/users', userRoutes)
  app.use('/books', bookRoutes)
  return app
}

const chain = (result: unknown) => {
  const query: Record<string, unknown> = {}
  for (const step of ['select', 'sort']) query[step] = () => query
  query.lean = () => Promise.resolve(result)
  return query as never
}

describe('favorites of the signed-in person', () => {
  beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined))
  afterEach(() => vi.restoreAllMocks())

  it('lists only the favorites of whoever is signed in', async () => {
    const at = new Date('2026-11-27T12:00:00Z')
    const find = vi
      .spyOn(Favorite, 'find')
      .mockReturnValue(chain([{ book_id: bookId, created_at: at }]))

    const res = await request(buildApp()).get('/users/me/favorites')

    expect(res.status).toBe(200)
    expect(find).toHaveBeenCalledWith({ user_id: me })
    expect(res.body).toEqual([{ book_id: String(bookId), created_at: at.toISOString() }])
  })

  it('marks a favorite for the signed-in person, ignoring any person sent in the body', async () => {
    vi.spyOn(Book, 'exists').mockResolvedValue({ _id: bookId } as never)
    const upsert = vi
      .spyOn(Favorite, 'findOneAndUpdate')
      .mockReturnValue(chain({ book_id: bookId, created_at: new Date() }))

    const res = await request(buildApp())
      .put(`/users/me/favorites/${bookId}`)
      .send({ user_id: String(someoneElse) })

    expect(res.status).toBe(200)
    expect(upsert).toHaveBeenCalledTimes(1)
    const [filter, update, options] = upsert.mock.calls[0]!
    expect(filter).toEqual({ user_id: me, book_id: String(bookId) })
    expect(update).toEqual({ $setOnInsert: { created_at: expect.any(Date) } })
    expect(options).toMatchObject({ upsert: true })
  })

  it('answers 404 when the book is not in the catalog', async () => {
    vi.spyOn(Book, 'exists').mockResolvedValue(null as never)
    const upsert = vi.spyOn(Favorite, 'findOneAndUpdate')

    const res = await request(buildApp()).put(`/users/me/favorites/${bookId}`)

    expect(res.status).toBe(404)
    expect(upsert).not.toHaveBeenCalled()
  })

  it('rejects a book id that is not an id before touching the database', async () => {
    const lookup = vi.spyOn(Book, 'exists')
    const upsert = vi.spyOn(Favorite, 'findOneAndUpdate')

    const res = await request(buildApp()).put('/users/me/favorites/nao-e-id')

    expect(res.status).toBe(400)
    expect(lookup).not.toHaveBeenCalled()
    expect(upsert).not.toHaveBeenCalled()
  })

  it('removes only the favorite of whoever is signed in', async () => {
    const remove = vi.spyOn(Favorite, 'deleteOne').mockResolvedValue({ deletedCount: 1 } as never)

    const res = await request(buildApp()).delete(`/users/me/favorites/${bookId}`)

    expect(res.status).toBe(204)
    expect(remove).toHaveBeenCalledWith({ user_id: me, book_id: String(bookId) })
  })
})

describe('favorites leave with what they point to', () => {
  beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined))
  afterEach(() => vi.restoreAllMocks())

  it('removing a book removes its favorites', async () => {
    vi.spyOn(Permission, 'findOne').mockResolvedValue({ actions: ['delete'] } as never)
    vi.spyOn(Book, 'findByIdAndDelete').mockResolvedValue({
      _id: bookId,
      titulo: 'Berserk',
    } as never)
    vi.spyOn(ReadingStatus, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    vi.spyOn(ReadingEvent, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    const favorites = vi
      .spyOn(Favorite, 'deleteMany')
      .mockResolvedValue({ deletedCount: 1 } as never)

    const res = await request(buildApp()).delete(`/books/${bookId}`)

    expect(res.status).toBe(204)
    expect(favorites).toHaveBeenCalledWith({ book_id: bookId })
  })

  it('removing a person removes their favorites', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue({
      _id: someoneElse,
      email: 'membro@ecos.test',
      name: 'Membro',
      supabase_uid: 'member-uid',
      deleteOne: vi.fn(async () => undefined),
    } as never)
    vi.spyOn(Book, 'updateMany').mockResolvedValue({ modifiedCount: 0 } as never)
    vi.spyOn(ReadingStatus, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    vi.spyOn(ReadingEvent, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    const favorites = vi
      .spyOn(Favorite, 'deleteMany')
      .mockResolvedValue({ deletedCount: 1 } as never)

    vi.spyOn(UserAchievement, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    vi.spyOn(UserVisit, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)

    const res = await request(buildApp()).delete(`/users/${someoneElse}`)

    expect(res.status).toBe(200)
    expect(favorites).toHaveBeenCalledWith({ user_id: someoneElse })
  })
})

describe('public reading counts', () => {
  afterEach(() => vi.restoreAllMocks())

  it('never read favorites', async () => {
    vi.spyOn(ReadingStatus, 'aggregate').mockResolvedValue([] as never)
    const favorites = vi.spyOn(Favorite, 'aggregate')
    const counted = vi.spyOn(Favorite, 'countDocuments')

    const res = await request(buildApp()).get(`/books/${bookId}/reading`)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ quero_ler: 0, lido: 0 })
    expect(favorites).not.toHaveBeenCalled()
    expect(counted).not.toHaveBeenCalled()
  })
})
