import express from 'express'
import type { NextFunction, Response } from 'express'
import { MongoServerError } from 'mongodb'
import { Types } from 'mongoose'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ACHIEVEMENTS, FAMILY_NAMES, MEDALS } from '@/constants/achievements.js'
import { Book } from '@/models/Book.js'
import { UserAchievement } from '@/models/UserAchievement.js'
import userRoutes from '@/routes/users.js'
import type { AuthRequest } from '@/types/index.ts'
import { loadAchievementState } from '@/utils/achievementState.js'

import { days, me, state, unlocked, visit } from './achievementFixtures.js'

vi.mock('@/middleware/authenticate.js', () => ({
  authenticate: (req: AuthRequest, _res: Response, next: NextFunction) => {
    req.user = {
      _id: me,
      supabase_uid: 'me-uid',
      email: 'ana@ecos.test',
      name: 'Ana',
      role: 'viewer',
    }
    next()
  },
}))

vi.mock('@/utils/supabaseAdmin.js', () => ({
  deleteSupabaseAccount: vi.fn(async () => undefined),
  setSupabaseSuspended: vi.fn(async () => undefined),
  SupabaseAdminError: class SupabaseAdminError extends Error {},
}))

vi.mock('@/utils/achievementState.js', () => ({ loadAchievementState: vi.fn() }))

const buildApp = () => {
  const app = express()
  app.use(express.json())
  app.use('/users', userRoutes)
  return app
}

const now = new Date('2026-12-04T15:00:00-03:00')
const bookId = new Types.ObjectId()
const duplicate = () => new MongoServerError({ message: 'E11000', code: 11000 })
const definitionOf = (key: string) => ACHIEVEMENTS.find((achievement) => achievement.key === key)!

describe('GET /users/me/achievements', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.mocked(loadAchievementState).mockReset()
  })

  it('evaluates and lists what the person earned, unseen', async () => {
    vi.mocked(loadAchievementState).mockResolvedValue(state({ visits: days(1) }))
    vi.spyOn(UserAchievement, 'updateOne').mockResolvedValue({ upsertedCount: 1 } as never)

    const res = await request(buildApp()).get('/users/me/achievements')

    expect(res.status).toBe(200)
    expect(res.body.earned).toContainEqual({
      key: 'first_visit_copper',
      achievement: 'first_visit',
      name: definitionOf('first_visit').name,
      family: FAMILY_NAMES[definitionOf('first_visit').family],
      difficulty: 'copper',
      description: definitionOf('first_visit').medals[0]!.description,
      unlocked_at: now.toISOString(),
      count: 1,
      seen: false,
      announced: false,
    })
  })

  it('tells whether an earned medal was already announced', async () => {
    vi.mocked(loadAchievementState).mockResolvedValue(
      state({
        records: new Map([
          ['first_visit_copper', { ...unlocked(), announced_at: new Date('2026-12-02') }],
          ['first_achievement_copper', unlocked()],
        ]),
      }),
    )
    vi.spyOn(UserAchievement, 'updateOne').mockResolvedValue({ upsertedCount: 0 } as never)

    const res = await request(buildApp()).get('/users/me/achievements')
    const announcedOf = (key: string) =>
      res.body.earned.find((medal: { key: string }) => medal.key === key)?.announced

    expect(announcedOf('first_visit_copper')).toBe(true)
    expect(announcedOf('first_achievement_copper')).toBe(false)
  })

  it('tells whether an earned medal was already seen', async () => {
    vi.mocked(loadAchievementState).mockResolvedValue(
      state({
        records: new Map([
          ['first_visit_copper', { ...unlocked(), seen_at: new Date('2026-12-02') }],
          ['first_achievement_copper', unlocked()],
        ]),
      }),
    )
    vi.spyOn(UserAchievement, 'updateOne').mockResolvedValue({ upsertedCount: 0 } as never)

    const res = await request(buildApp()).get('/users/me/achievements')
    const seenOf = (key: string) =>
      res.body.earned.find((medal: { key: string }) => medal.key === key)?.seen

    expect(seenOf('first_visit_copper')).toBe(true)
    expect(seenOf('first_achievement_copper')).toBe(false)
  })

  it('shows the progress of the visible ones still locked', async () => {
    vi.mocked(loadAchievementState).mockResolvedValue(
      state({
        visits: days(3),
        records: new Map([
          ['where_to_find_copper', { unlocked_at: null, count: 0, progress: ['a', 'b'] }],
        ]),
      }),
    )
    vi.spyOn(UserAchievement, 'updateOne').mockResolvedValue({ upsertedCount: 1 } as never)

    const res = await request(buildApp()).get('/users/me/achievements')
    const lockedOf = (key: string) =>
      res.body.locked.find((medal: { key: string }) => medal.key === key)

    expect(lockedOf('regular_copper')).toEqual(
      expect.objectContaining({
        value: 3,
        threshold: definitionOf('regular').medals[0]!.threshold,
      }),
    )
    expect(lockedOf('where_to_find_copper')).toEqual(
      expect.objectContaining({ value: 2, threshold: 3 }),
    )
  })

  it('sends no progress for the locked medals whose bar would mislead', async () => {
    vi.mocked(loadAchievementState).mockResolvedValue(
      state({ visits: [visit('2026-12-04', { days_since_previous: 30 })] }),
    )
    vi.spyOn(UserAchievement, 'updateOne').mockResolvedValue({ upsertedCount: 1 } as never)

    const res = await request(buildApp()).get('/users/me/achievements')
    const locked = res.body.locked as Record<string, unknown>[]
    const withoutBar = locked.filter(({ achievement }) =>
      ['welcome_back', 'collector'].includes(achievement as string),
    )

    expect(withoutBar.map(({ key }) => key)).toEqual([
      'welcome_back_silver',
      'collector_silver',
      'collector_gold',
    ])
    for (const medal of withoutBar) {
      expect(medal).not.toHaveProperty('value')
      expect(medal).not.toHaveProperty('threshold')
    }
  })

  it('never lists a Legacy medal still locked nor counts it as hidden', async () => {
    vi.mocked(loadAchievementState).mockResolvedValue(
      state({ clubStart: new Date('2026-01-01T10:00:00-03:00') }),
    )
    vi.spyOn(UserAchievement, 'updateOne').mockResolvedValue({ upsertedCount: 1 } as never)
    const legacy = ACHIEVEMENTS.filter(({ family }) => family === 'legacy')

    const res = await request(buildApp()).get('/users/me/achievements')
    const listed = [...res.body.earned, ...res.body.locked].map(
      ({ achievement }: { achievement: string }) => achievement,
    )

    expect(legacy).toHaveLength(3)
    for (const { key } of legacy) expect(listed).not.toContain(key)
    expect(res.body.hidden).toBe(ACHIEVEMENTS.filter(({ hidden }) => hidden).length)
  })

  it('lists a Legacy medal once earned, under the Legacy family', async () => {
    vi.mocked(loadAchievementState).mockResolvedValue(
      state({ records: new Map([['jurassic_gold', unlocked()]]) }),
    )
    vi.spyOn(UserAchievement, 'updateOne').mockResolvedValue({ upsertedCount: 1 } as never)

    const res = await request(buildApp()).get('/users/me/achievements')

    expect(res.body.earned).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'jurassic_gold', family: 'Legado' })]),
    )
  })

  it('gives only the number of hidden ones still locked, never what they are', async () => {
    vi.mocked(loadAchievementState).mockResolvedValue(state())
    vi.spyOn(UserAchievement, 'updateOne').mockResolvedValue({ upsertedCount: 1 } as never)
    const hidden = ACHIEVEMENTS.filter(({ hidden }) => hidden)

    const res = await request(buildApp()).get('/users/me/achievements')
    const body = JSON.stringify(res.body)

    expect(res.body.hidden).toBe(hidden.length)
    for (const { key, name, medals } of hidden) {
      expect(body).not.toContain(`"${key}`)
      expect(body).not.toContain(name)
      expect(body).not.toContain(medals[0]!.description)
    }
  })

  it('answers with an error when the evaluation fails', async () => {
    vi.mocked(loadAchievementState).mockRejectedValue(new Error('down'))

    const res = await request(buildApp()).get('/users/me/achievements')

    expect(res.status).toBe(500)
    expect(res.body.error).toBe('Não foi possível abrir suas conquistas. Tente de novo.')
  })
})

describe('POST /users/me/achievements/:key', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
    vi.mocked(loadAchievementState).mockResolvedValue(state())
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.mocked(loadAchievementState).mockReset()
  })

  it('refuses a key that is not of the screen', async () => {
    const write = vi.spyOn(UserAchievement, 'updateOne')

    for (const key of ['regular', 'nothing_here', 'lost_page_copper']) {
      const res = await request(buildApp()).post(`/users/me/achievements/${key}`)
      expect(res.status).toBe(404)
    }
    expect(write).not.toHaveBeenCalled()
  })

  it('unlocks a one-time screen achievement and what it unlocks in turn', async () => {
    const write = vi
      .spyOn(UserAchievement, 'updateOne')
      .mockResolvedValue({ upsertedCount: 1, modifiedCount: 0 } as never)

    const res = await request(buildApp()).post('/users/me/achievements/lost_page')

    expect(res.status).toBe(200)
    expect(write).toHaveBeenCalledWith(
      { user_id: me, key: 'lost_page_copper', unlocked_at: null },
      { $set: { unlocked_at: now, count: 1, progress: [], seen_at: null, announced_at: null } },
      { upsert: true },
    )
    expect(res.body.earned.map(({ key }: { key: string }) => key)).toEqual(
      expect.arrayContaining(['lost_page_copper', 'first_visit_copper']),
    )
    expect(loadAchievementState).toHaveBeenCalledTimes(1)
  })

  it('announces nothing and evaluates nothing for one already earned', async () => {
    vi.spyOn(UserAchievement, 'updateOne').mockRejectedValue(duplicate())

    const res = await request(buildApp()).post('/users/me/achievements/lost_page')

    expect(res.status).toBe(200)
    expect(res.body.earned).toEqual([])
    expect(loadAchievementState).not.toHaveBeenCalled()
  })

  it('asks for the book of an achievement counted by book', async () => {
    const res = await request(buildApp()).post('/users/me/achievements/where_to_find')

    expect(res.status).toBe(400)
  })

  it('refuses a book that is not in the catalogue', async () => {
    vi.spyOn(Book, 'exists').mockResolvedValue(null)

    const res = await request(buildApp())
      .post('/users/me/achievements/where_to_find')
      .send({ ref: String(bookId) })

    expect(res.status).toBe(404)
  })

  it('keeps each distinct book and unlocks when the count is reached', async () => {
    vi.spyOn(Book, 'exists').mockResolvedValue({ _id: bookId } as never)
    const progress = vi.spyOn(UserAchievement, 'findOneAndUpdate').mockReturnValue({
      lean: () => Promise.resolve({ unlocked_at: null, count: 0, progress: ['a', 'b', 'c'] }),
    } as never)
    const unlock = vi
      .spyOn(UserAchievement, 'updateOne')
      .mockResolvedValue({ modifiedCount: 1, upsertedCount: 1 } as never)

    const res = await request(buildApp())
      .post('/users/me/achievements/where_to_find')
      .send({ ref: String(bookId) })

    expect(progress).toHaveBeenCalledWith(
      { user_id: me, key: 'where_to_find_copper', unlocked_at: null },
      {
        $addToSet: { progress: String(bookId) },
        $setOnInsert: { count: 0, seen_at: null, announced_at: null },
      },
      { upsert: true, new: true },
    )
    expect(unlock).toHaveBeenCalledWith(
      { user_id: me, key: 'where_to_find_copper', unlocked_at: null },
      { $set: { unlocked_at: now, count: 1, seen_at: null, announced_at: null } },
    )
    expect(res.body.earned.map(({ key }: { key: string }) => key)).toContain('where_to_find_copper')
  })

  it('does not unlock before the count is reached', async () => {
    vi.spyOn(Book, 'exists').mockResolvedValue({ _id: bookId } as never)
    vi.spyOn(UserAchievement, 'findOneAndUpdate').mockReturnValue({
      lean: () => Promise.resolve({ unlocked_at: null, count: 0, progress: ['a'] }),
    } as never)
    const unlock = vi.spyOn(UserAchievement, 'updateOne')

    const res = await request(buildApp())
      .post('/users/me/achievements/where_to_find')
      .send({ ref: String(bookId) })

    expect(unlock).not.toHaveBeenCalled()
    expect(res.body.earned).toEqual([])
  })

  it('counts the days of use by the club clock, never by the browser', async () => {
    const progress = vi.spyOn(UserAchievement, 'findOneAndUpdate').mockReturnValue({
      lean: () => Promise.resolve({ unlocked_at: null, count: 0, progress: ['2026-12-04'] }),
    } as never)

    await request(buildApp()).post('/users/me/achievements/digger').send({ ref: '1999-01-01' })

    expect(progress).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'digger_silver' }),
      expect.objectContaining({ $addToSet: { progress: '2026-12-04' } }),
      expect.anything(),
    )
  })

  it('earns a repeatable one again with each new book', async () => {
    vi.spyOn(Book, 'exists').mockResolvedValue({ _id: bookId } as never)
    const progress = vi.spyOn(UserAchievement, 'findOneAndUpdate').mockReturnValue({
      lean: () => Promise.resolve({ unlocked_at: now, count: 1, progress: ['a', 'b'] }),
    } as never)
    const repeat = vi
      .spyOn(UserAchievement, 'updateOne')
      .mockResolvedValue({ modifiedCount: 1, upsertedCount: 0 } as never)

    const res = await request(buildApp())
      .post('/users/me/achievements/your_echo')
      .send({ ref: String(bookId) })

    expect(progress).toHaveBeenCalledWith(
      { user_id: me, key: 'your_echo_copper' },
      expect.anything(),
      expect.anything(),
    )
    expect(repeat).toHaveBeenCalledWith(
      { user_id: me, key: 'your_echo_copper', count: 1 },
      { $set: { count: 2, seen_at: null, announced_at: null } },
    )
    expect(res.body.earned.map(({ key }: { key: string }) => key)).toContain('your_echo_copper')
  })
})

describe('PATCH /users/me/achievements/seen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('marks as seen only the medals the browser showed', async () => {
    const write = vi
      .spyOn(UserAchievement, 'updateMany')
      .mockResolvedValue({ modifiedCount: 2 } as never)
    const keys = [MEDALS[0]!.key, MEDALS[1]!.key]

    const res = await request(buildApp()).patch('/users/me/achievements/seen').send({ keys })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ seen: 2 })
    expect(write).toHaveBeenNthCalledWith(
      1,
      { user_id: me, key: { $in: keys }, unlocked_at: { $ne: null }, announced_at: null },
      { $set: { announced_at: now } },
    )
    expect(write).toHaveBeenNthCalledWith(
      2,
      { user_id: me, key: { $in: keys }, unlocked_at: { $ne: null }, seen_at: null },
      { $set: { seen_at: now } },
    )
  })

  it('refuses keys that are not medals', async () => {
    const write = vi.spyOn(UserAchievement, 'updateMany')

    for (const keys of [undefined, 'first_visit_copper', ['nothing_here'], [1], []]) {
      const res = await request(buildApp()).patch('/users/me/achievements/seen').send({ keys })
      expect(res.status).toBe(400)
    }
    expect(write).not.toHaveBeenCalled()
  })
})

describe('PATCH /users/me/achievements/announced', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('marks as announced only earned medals not announced yet', async () => {
    const write = vi
      .spyOn(UserAchievement, 'updateMany')
      .mockResolvedValue({ modifiedCount: 2 } as never)
    const keys = [MEDALS[0]!.key, MEDALS[1]!.key]

    const res = await request(buildApp()).patch('/users/me/achievements/announced').send({ keys })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ announced: 2 })
    expect(write).toHaveBeenCalledWith(
      { user_id: me, key: { $in: keys }, unlocked_at: { $ne: null }, announced_at: null },
      { $set: { announced_at: now } },
    )
  })

  it('refuses keys that are not medals', async () => {
    const write = vi.spyOn(UserAchievement, 'updateMany')

    for (const keys of [undefined, 'first_visit_copper', ['nothing_here'], [1], []]) {
      const res = await request(buildApp()).patch('/users/me/achievements/announced').send({ keys })
      expect(res.status).toBe(400)
    }
    expect(write).not.toHaveBeenCalled()
  })
})
