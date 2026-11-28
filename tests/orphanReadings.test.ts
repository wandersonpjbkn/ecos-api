import express from 'express'
import type { NextFunction, Response } from 'express'
import { Types } from 'mongoose'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { removeOrphanReadings } from '@/migrations/orphan-readings.js'
import { Book } from '@/models/Book.js'
import { Favorite } from '@/models/Favorite.js'
import { ReadingStatus } from '@/models/ReadingStatus.js'
import { User } from '@/models/User.js'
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

    const res = await request(buildApp()).delete(`/users/${memberId}`)

    expect(res.status).toBe(200)
    expect(deleteOne).toHaveBeenCalled()
    expect(readings).toHaveBeenCalledWith({ user_id: memberId })
  })
})

describe('removeOrphanReadings', () => {
  afterEach(() => vi.restoreAllMocks())

  const gone = new Types.ObjectId()
  const goneBook = new Types.ObjectId()
  const kept = new Types.ObjectId()
  const keptBook = new Types.ObjectId()

  const stubDistinct = (users: Types.ObjectId[], books: Types.ObjectId[]) => {
    vi.spyOn(ReadingStatus, 'distinct').mockImplementation(((field: string) =>
      Promise.resolve(field === 'user_id' ? [kept, gone] : [keptBook, goneBook])) as never)
    vi.spyOn(User, 'distinct').mockResolvedValue(users as never)
    vi.spyOn(Book, 'distinct').mockResolvedValue(books as never)
  }

  it('removes only the marks whose person or book no longer exists, naming them', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined)
    stubDistinct([kept], [keptBook])
    const remove = vi
      .spyOn(ReadingStatus, 'deleteMany')
      .mockResolvedValue({ deletedCount: 3 } as never)

    await removeOrphanReadings()

    expect(remove).toHaveBeenCalledWith({
      $or: [{ user_id: { $in: [gone] } }, { book_id: { $in: [goneBook] } }],
    })
  })

  it('touches nothing when every mark still has its person and book', async () => {
    stubDistinct([kept, gone], [keptBook, goneBook])
    const remove = vi.spyOn(ReadingStatus, 'deleteMany')

    await removeOrphanReadings()

    expect(remove).not.toHaveBeenCalled()
  })

  it('does not stop the start when the lookup fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(ReadingStatus, 'distinct').mockRejectedValue(new Error('down') as never)
    const remove = vi.spyOn(ReadingStatus, 'deleteMany')

    await expect(removeOrphanReadings()).resolves.toBeUndefined()
    expect(remove).not.toHaveBeenCalled()
  })
})
