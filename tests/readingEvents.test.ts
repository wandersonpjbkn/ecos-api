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

describe('reading changes leave a dated trail', () => {
  beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined))
  afterEach(() => vi.restoreAllMocks())

  it('records the move from "quero ler" to "lido"', async () => {
    vi.spyOn(Book, 'exists').mockResolvedValue({ _id: bookId } as never)
    vi.spyOn(ReadingStatus, 'findOneAndUpdate').mockReturnValue(
      chain({ status: 'quero_ler' }) as never,
    )
    const create = vi.spyOn(ReadingEvent, 'create').mockResolvedValue({} as never)

    const res = await request(buildApp())
      .put(`/users/me/reading/${bookId}`)
      .send({ status: 'lido' })

    expect(res.status).toBe(200)
    expect(create).toHaveBeenCalledWith({
      user_id: me,
      book_id: String(bookId),
      from: 'quero_ler',
      to: 'lido',
      at: expect.any(Date),
    })
  })

  it('records the first mark with nothing before it', async () => {
    vi.spyOn(Book, 'exists').mockResolvedValue({ _id: bookId } as never)
    vi.spyOn(ReadingStatus, 'findOneAndUpdate').mockReturnValue(chain(null) as never)
    const create = vi.spyOn(ReadingEvent, 'create').mockResolvedValue({} as never)

    const res = await request(buildApp())
      .put(`/users/me/reading/${bookId}`)
      .send({ status: 'quero_ler' })

    expect(res.status).toBe(200)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ from: null, to: 'quero_ler' }))
  })

  it('records nothing when the status did not change', async () => {
    vi.spyOn(Book, 'exists').mockResolvedValue({ _id: bookId } as never)
    vi.spyOn(ReadingStatus, 'findOneAndUpdate').mockReturnValue(chain({ status: 'lido' }) as never)
    const create = vi.spyOn(ReadingEvent, 'create')

    const res = await request(buildApp())
      .put(`/users/me/reading/${bookId}`)
      .send({ status: 'lido' })

    expect(res.status).toBe(200)
    expect(create).not.toHaveBeenCalled()
  })

  it('records the removal from the list', async () => {
    vi.spyOn(ReadingStatus, 'findOneAndDelete').mockReturnValue(chain({ status: 'lido' }) as never)
    const create = vi.spyOn(ReadingEvent, 'create').mockResolvedValue({} as never)

    const res = await request(buildApp()).delete(`/users/me/reading/${bookId}`)

    expect(res.status).toBe(204)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ from: 'lido', to: null }))
  })

  it('records nothing when there was nothing to remove', async () => {
    vi.spyOn(ReadingStatus, 'findOneAndDelete').mockReturnValue(chain(null) as never)
    const create = vi.spyOn(ReadingEvent, 'create')

    const res = await request(buildApp()).delete(`/users/me/reading/${bookId}`)

    expect(res.status).toBe(204)
    expect(create).not.toHaveBeenCalled()
  })
})

describe('reading events leave with what they point to', () => {
  beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined))
  afterEach(() => vi.restoreAllMocks())

  it('removing a book removes its reading events', async () => {
    vi.spyOn(Permission, 'findOne').mockResolvedValue({ actions: ['delete'] } as never)
    vi.spyOn(Book, 'findByIdAndDelete').mockResolvedValue({
      _id: bookId,
      titulo: 'Berserk',
    } as never)
    vi.spyOn(ReadingStatus, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    vi.spyOn(Favorite, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    const events = vi
      .spyOn(ReadingEvent, 'deleteMany')
      .mockResolvedValue({ deletedCount: 1 } as never)

    const res = await request(buildApp()).delete(`/books/${bookId}`)

    expect(res.status).toBe(204)
    expect(events).toHaveBeenCalledWith({ book_id: bookId })
  })

  it('removing a person removes their reading events', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue({
      _id: someoneElse,
      email: 'membro@ecos.test',
      name: 'Membro',
      supabase_uid: 'member-uid',
      deleteOne: vi.fn(async () => undefined),
    } as never)
    vi.spyOn(Book, 'updateMany').mockResolvedValue({ modifiedCount: 0 } as never)
    vi.spyOn(ReadingStatus, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    vi.spyOn(Favorite, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    const events = vi
      .spyOn(ReadingEvent, 'deleteMany')
      .mockResolvedValue({ deletedCount: 1 } as never)

    vi.spyOn(UserAchievement, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    vi.spyOn(UserVisit, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)

    const res = await request(buildApp()).delete(`/users/${someoneElse}`)

    expect(res.status).toBe(200)
    expect(events).toHaveBeenCalledWith({ user_id: someoneElse })
  })
})
