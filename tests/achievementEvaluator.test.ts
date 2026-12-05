import { MongoServerError } from 'mongodb'
import { Types } from 'mongoose'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ACHIEVEMENTS } from '@/constants/achievements.js'
import { User } from '@/models/User.js'
import { UserAchievement } from '@/models/UserAchievement.js'
import { UserVisit } from '@/models/UserVisit.js'
import { evaluateAchievements, planUnlocks } from '@/utils/achievementEvaluator.js'
import {
  RULES,
  type AchievementRecord,
  type AchievementState,
  type VisitFact,
} from '@/utils/achievementRules.js'

const me = new Types.ObjectId()

const visit = (day: string, extra: Partial<VisitFact> = {}): VisitFact => ({
  day,
  night: false,
  dawn: false,
  days_since_previous: 1,
  ...extra,
})

const days = (count: number, from = '2026-12-01') =>
  Array.from({ length: count }, (_, index) =>
    visit(new Date(Date.parse(`${from}T12:00:00Z`) + index * 864e5).toISOString().slice(0, 10)),
  )

const state = (overrides: Partial<AchievementState> = {}): AchievementState => ({
  now: new Date('2026-12-04T15:00:00-03:00'),
  userId: me,
  createdAt: new Date('2026-11-01T12:00:00-03:00'),
  visits: [visit('2026-12-04')],
  records: new Map(),
  clubStart: new Date('2026-12-04T10:00:00-03:00'),
  ...overrides,
})

const unlocked = (count = 1, progress: string[] = []): AchievementRecord => ({
  unlocked_at: new Date('2026-12-01T10:00:00-03:00'),
  count,
  progress,
})

const medalsOf = (plans: ReturnType<typeof planUnlocks>) => plans.map(({ medal }) => medal.key)

const valueOf = (key: string, overrides: Partial<AchievementState> = {}) =>
  RULES[key]!(
    state(overrides),
    ACHIEVEMENTS.find((achievement) => achievement.key === key)!,
  )

describe('planUnlocks decides what a person earns now', () => {
  it('unlocks every medal whose threshold the person reached, and only those', () => {
    const plans = planUnlocks(state({ visits: days(30) }), { regular: RULES.regular! })

    expect(medalsOf(plans)).toEqual(['regular_copper', 'regular_silver'])
  })

  it('never takes back a medal already earned', () => {
    const plans = planUnlocks(
      state({ visits: days(1), records: new Map([['regular_copper', unlocked()]]) }),
      { regular: RULES.regular! },
    )

    expect(plans).toEqual([])
  })

  it('earns a repeatable one again when its count grows', () => {
    const away = [
      visit('2026-06-01', { days_since_previous: 70 }),
      visit('2026-12-04', { days_since_previous: 90 }),
    ]
    const plans = planUnlocks(
      state({ visits: away, records: new Map([['welcome_back_silver', unlocked(1)]]) }),
      { welcome_back: RULES.welcome_back! },
    )

    expect(plans).toEqual([expect.objectContaining({ count: 2, repeat: true })])
  })

  it('does not repeat a repeatable whose count did not grow', () => {
    const plans = planUnlocks(
      state({
        visits: [visit('2026-12-04', { days_since_previous: 90 })],
        records: new Map([['welcome_back_silver', unlocked(1)]]),
      }),
      { welcome_back: RULES.welcome_back! },
    )

    expect(plans).toEqual([])
  })

  it('leaves screen achievements to the browser', () => {
    const plans = planUnlocks(state(), { lost_page: () => ({ value: 1 }) })

    expect(plans).toEqual([])
  })
})

describe('arrival and calendar rules read the account and its visits', () => {
  it('counts the first visit as soon as the person is in', () => {
    expect(valueOf('first_visit').value).toBe(1)
  })

  it('welcomes back after 60 days away, once per return', () => {
    const result = valueOf('welcome_back', {
      visits: [
        visit('2026-03-01', { days_since_previous: 59 }),
        visit('2026-06-01', { days_since_previous: 60 }),
        visit('2026-12-01', { days_since_previous: 120 }),
      ],
    })

    expect(result).toEqual(expect.objectContaining({ value: 120, count: 2 }))
  })

  it('reads night and early morning from the visits', () => {
    expect(valueOf('night_owl', { visits: [visit('2026-12-04', { night: true })] }).value).toBe(1)
    expect(valueOf('night_owl').value).toBe(0)
    expect(valueOf('early_bird', { visits: [visit('2026-12-04', { dawn: true })] }).value).toBe(1)
    expect(valueOf('early_bird').value).toBe(0)
  })

  it('counts distinct days for the regular', () => {
    expect(valueOf('regular', { visits: days(12) }).value).toBe(12)
  })

  it('counts one shelf birthday per full year of account', () => {
    const createdAt = new Date('2024-12-04T10:00:00-03:00')

    expect(valueOf('shelf_birthday', { createdAt })).toEqual(
      expect.objectContaining({ value: 1, count: 2 }),
    )
    expect(
      valueOf('shelf_birthday', { createdAt, now: new Date('2026-12-03T23:00:00-03:00') }),
    ).toEqual(expect.objectContaining({ value: 1, count: 1 }))
  })

  it('makes jurassic only an account from before 28 September 2026 in Brasília', () => {
    expect(valueOf('jurassic', { createdAt: new Date('2026-09-27T23:59:00-03:00') }).value).toBe(1)
    expect(valueOf('jurassic', { createdAt: new Date('2026-09-28T00:00:00-03:00') }).value).toBe(0)
  })

  it('counts the Book Day once per year', () => {
    const result = valueOf('book_day', {
      visits: [visit('2025-04-23'), visit('2025-10-29'), visit('2026-10-29'), visit('2026-10-30')],
    })

    expect(result).toEqual(expect.objectContaining({ value: 1, count: 2 }))
  })

  it('counts the club birthday on 15 May, once per year', () => {
    const result = valueOf('club_birthday', {
      visits: [visit('2025-05-15'), visit('2026-05-15'), visit('2026-05-16')],
    })

    expect(result).toEqual(expect.objectContaining({ value: 1, count: 2 }))
    expect(valueOf('club_birthday').value).toBe(0)
  })

  it('finds a Friday the 13th among the visits', () => {
    expect(valueOf('friday13', { visits: [visit('2026-11-13')] }).value).toBe(1)
    expect(valueOf('friday13', { visits: [visit('2026-12-13')] }).value).toBe(0)
  })

  it('counts the seasons of the southern hemisphere', () => {
    const seasons = (...days: string[]) =>
      valueOf('four_seasons', { visits: days.map((day) => visit(day)) }).value

    expect(seasons('2026-03-19', '2026-03-20')).toBe(2)
    expect(seasons('2026-03-20', '2026-06-20')).toBe(1)
    expect(seasons('2026-12-20', '2026-12-21')).toBe(2)
    expect(seasons('2026-01-10', '2026-04-10', '2026-07-10', '2026-10-10')).toBe(4)
  })

  it('makes pioneer whoever came in the first week of achievements', () => {
    const clubStart = new Date('2026-12-04T10:00:00-03:00')

    expect(valueOf('pioneer', { clubStart, visits: [visit('2026-12-10')] }).value).toBe(1)
    expect(valueOf('pioneer', { clubStart, visits: [visit('2026-12-11')] }).value).toBe(0)
    expect(valueOf('pioneer', { clubStart: null, visits: [visit('2026-12-04')] }).value).toBe(1)
  })
})

describe('evaluateAchievements saves what the plan unlocked', () => {
  afterEach(() => vi.restoreAllMocks())

  const lean = (result: unknown) =>
    ({ select: () => ({ lean: () => Promise.resolve(result) }) }) as never

  const stubState = (records: unknown[] = []) => {
    vi.spyOn(User, 'findById').mockReturnValue(
      lean({ created_at: new Date('2026-11-01T12:00:00-03:00') }),
    )
    vi.spyOn(UserVisit, 'find').mockReturnValue(lean([visit('2026-12-04')]))
    vi.spyOn(UserAchievement, 'find').mockReturnValue(lean(records))
    vi.spyOn(UserAchievement, 'findOne').mockReturnValue({
      sort: () => lean({ unlocked_at: new Date('2026-12-04T10:00:00-03:00') }),
    } as never)
  }

  it('creates the record of a medal earned for the first time', async () => {
    stubState()
    const write = vi
      .spyOn(UserAchievement, 'updateOne')
      .mockResolvedValue({ upsertedCount: 1 } as never)
    const now = new Date('2026-12-04T15:00:00-03:00')

    const earned = await evaluateAchievements(me, now)

    expect(earned.map(({ medal }) => medal.key)).toContain('first_visit_copper')
    expect(write).toHaveBeenCalledWith(
      { user_id: me, key: 'first_visit_copper' },
      { $setOnInsert: { unlocked_at: now, count: 1, progress: [], seen_at: null } },
      { upsert: true },
    )
  })

  it('unlocks a record that was only holding progress', async () => {
    stubState([{ key: 'first_visit_copper', unlocked_at: null, count: 0, progress: [] }])
    const write = vi
      .spyOn(UserAchievement, 'updateOne')
      .mockResolvedValue({ modifiedCount: 1 } as never)
    const now = new Date('2026-12-04T15:00:00-03:00')

    await evaluateAchievements(me, now)

    expect(write).toHaveBeenCalledWith(
      { user_id: me, key: 'first_visit_copper', unlocked_at: null },
      { $set: { unlocked_at: now, count: 1, progress: [], seen_at: null } },
    )
  })

  it('does not announce a medal that another evaluation saved first', async () => {
    stubState()
    vi.spyOn(UserAchievement, 'updateOne').mockResolvedValue({ upsertedCount: 0 } as never)

    const earned = await evaluateAchievements(me, new Date('2026-12-04T15:00:00-03:00'))

    expect(earned).toEqual([])
  })

  it('treats a medal saved by a simultaneous evaluation as already earned', async () => {
    stubState()
    vi.spyOn(UserAchievement, 'updateOne').mockRejectedValue(
      new MongoServerError({ message: 'E11000 duplicate key', code: 11000 }),
    )

    await expect(
      evaluateAchievements(me, new Date('2026-12-04T15:00:00-03:00')),
    ).resolves.toBeDefined()
  })
})
