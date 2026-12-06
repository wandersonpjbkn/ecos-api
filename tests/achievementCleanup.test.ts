import express from 'express'
import type { NextFunction, Response } from 'express'
import { Types } from 'mongoose'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Book } from '@/models/Book.js'
import { Favorite } from '@/models/Favorite.js'
import { ReadingEvent } from '@/models/ReadingEvent.js'
import { ReadingStatus } from '@/models/ReadingStatus.js'
import { User } from '@/models/User.js'
import { UserAchievement } from '@/models/UserAchievement.js'
import { UserVisit } from '@/models/UserVisit.js'
import userRoutes from '@/routes/users.js'
import type { AuthRequest } from '@/types/index.ts'

const me = new Types.ObjectId()
const member = new Types.ObjectId()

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
  return app
}

describe('removing a person removes their achievements and visits', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined)
    vi.spyOn(User, 'findById').mockResolvedValue({
      _id: member,
      email: 'membro@ecos.test',
      name: 'Membro',
      supabase_uid: 'member-uid',
      deleteOne: vi.fn(async () => undefined),
    } as never)
    vi.spyOn(Book, 'updateMany').mockResolvedValue({ modifiedCount: 0 } as never)
    vi.spyOn(ReadingStatus, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    vi.spyOn(Favorite, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
    vi.spyOn(ReadingEvent, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as never)
  })
  afterEach(() => vi.restoreAllMocks())

  it('deletes only the removed person’s records', async () => {
    const achievements = vi
      .spyOn(UserAchievement, 'deleteMany')
      .mockResolvedValue({ deletedCount: 3 } as never)
    const visits = vi.spyOn(UserVisit, 'deleteMany').mockResolvedValue({ deletedCount: 9 } as never)

    const res = await request(buildApp()).delete(`/users/${member}`)

    expect(res.status).toBe(200)
    expect(achievements).toHaveBeenCalledWith({ user_id: member })
    expect(visits).toHaveBeenCalledWith({ user_id: member })
  })
})
