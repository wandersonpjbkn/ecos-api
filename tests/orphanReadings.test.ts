import express from 'express'
import type { NextFunction, Response } from 'express'
import { Types } from 'mongoose'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { removeOrphanMarks } from '@/migrations/orphan-readings.js'
import { Book } from '@/models/Book.js'
import { Favorite } from '@/models/Favorite.js'
import { ReadingEvent } from '@/models/ReadingEvent.js'
import { ReadingStatus } from '@/models/ReadingStatus.js'
import { User } from '@/models/User.js'
import { UserAchievement } from '@/models/UserAchievement.js'
import { UserVisit } from '@/models/UserVisit.js'
import userRoutes from '@/routes/users.js'
import type { AuthRequest } from '@/types/index.ts'

const adminId = new Types.ObjectId()
const memberId = new Types.ObjectId()

vi.mock('@/middleware/authenticate.js', () => ({
  authenticate: (req: AuthRequest, _res: Response, next: NextFunction) => {
    req.user = {
      _id: adminId,
      supabase_uid: 'admin-uid',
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
  return app
}

describe('DELETE /users/:id', () => {
  beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined))
  afterEach(() => vi.restoreAllMocks())

  it('removes the reading marks of the removed person', async () => {
    const deleteOne = vi.fn(async () => undefined)
    vi.spyOn(User, 'findById').mockResolvedValue({
      _id: memberId,
      email: 'membro@ecos.test',
      name: 'Membro',
      supabase_uid: 'member-uid',
      deleteOne,
    } as never)
    vi.spyOn(Book, 'updateMany').mockResolvedValue({ modifiedCount: 0 } as never)
    vi.spyOn(Favorite, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    const readings = vi
      .spyOn(ReadingStatus, 'deleteMany')
      .mockResolvedValue({ deletedCount: 2 } as never)
    vi.spyOn(ReadingEvent, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)

    vi.spyOn(UserAchievement, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    vi.spyOn(UserVisit, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)

    const res = await request(buildApp()).delete(`/users/${memberId}`)

    expect(res.status).toBe(200)
    expect(deleteOne).toHaveBeenCalled()
    expect(readings).toHaveBeenCalledWith({ user_id: memberId })
  })
})

describe('removeOrphanMarks', () => {
  afterEach(() => vi.restoreAllMocks())

  const gone = new Types.ObjectId()
  const goneBook = new Types.ObjectId()
  const kept = new Types.ObjectId()
  const keptBook = new Types.ObjectId()

  const stubDistinct = (
    users: Types.ObjectId[],
    books: Types.ObjectId[],
    counts = { users: 2, books: 2 },
  ) => {
    const marks = ((field: string) =>
      Promise.resolve(field === 'user_id' ? [kept, gone] : [keptBook, goneBook])) as never
    vi.spyOn(ReadingStatus, 'distinct').mockImplementation(marks)
    vi.spyOn(Favorite, 'distinct').mockImplementation(marks)
    vi.spyOn(User, 'distinct').mockResolvedValue(users as never)
    vi.spyOn(Book, 'distinct').mockResolvedValue(books as never)
    vi.spyOn(User, 'estimatedDocumentCount').mockResolvedValue(counts.users as never)
    vi.spyOn(Book, 'estimatedDocumentCount').mockResolvedValue(counts.books as never)
  }

  it('removes only the marks whose person or book no longer exists, naming them', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined)
    stubDistinct([kept], [keptBook])
    const remove = vi
      .spyOn(ReadingStatus, 'deleteMany')
      .mockResolvedValue({ deletedCount: 3 } as never)
    vi.spyOn(Favorite, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)

    await removeOrphanMarks()

    expect(remove).toHaveBeenCalledWith({
      $or: [{ user_id: { $in: [gone] } }, { book_id: { $in: [goneBook] } }],
    })
  })

  it('also removes favorites whose person or book no longer exists', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined)
    stubDistinct([kept], [keptBook])
    vi.spyOn(ReadingStatus, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    const favorites = vi
      .spyOn(Favorite, 'deleteMany')
      .mockResolvedValue({ deletedCount: 1 } as never)

    await removeOrphanMarks()

    expect(favorites).toHaveBeenCalledWith({
      $or: [{ user_id: { $in: [gone] } }, { book_id: { $in: [goneBook] } }],
    })
  })

  it.each([
    ['people', { users: 0, books: 2 }],
    ['books', { users: 2, books: 0 }],
  ])('removes nothing when the %s collection is empty', async (_name, counts) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    stubDistinct([], [], counts)
    const readings = vi.spyOn(ReadingStatus, 'deleteMany')
    const favorites = vi.spyOn(Favorite, 'deleteMany')

    await removeOrphanMarks()

    expect(readings).not.toHaveBeenCalled()
    expect(favorites).not.toHaveBeenCalled()
  })

  it('touches nothing when every mark still has its person and book', async () => {
    stubDistinct([kept, gone], [keptBook, goneBook])
    const remove = vi.spyOn(ReadingStatus, 'deleteMany')
    const favorites = vi.spyOn(Favorite, 'deleteMany')

    await removeOrphanMarks()

    expect(remove).not.toHaveBeenCalled()
    expect(favorites).not.toHaveBeenCalled()
  })

  it('does not stop the start when the lookup fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(User, 'estimatedDocumentCount').mockResolvedValue(2 as never)
    vi.spyOn(Book, 'estimatedDocumentCount').mockResolvedValue(2 as never)
    vi.spyOn(ReadingStatus, 'distinct').mockRejectedValue(new Error('down') as never)
    const remove = vi.spyOn(ReadingStatus, 'deleteMany')

    await expect(removeOrphanMarks()).resolves.toBeUndefined()
    expect(remove).not.toHaveBeenCalled()
  })
})

describe('Favorite indexes', () => {
  it('can find the favorites of a book without scanning every favorite', () => {
    const keys = Favorite.schema.indexes().map(([fields]) => JSON.stringify(fields))
    expect(keys).toContain(JSON.stringify({ book_id: 1 }))
  })
})
