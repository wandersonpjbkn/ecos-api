import { MongoServerError } from 'mongodb'
import { Types } from 'mongoose'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ACHIEVEMENTS } from '@/constants/achievements.js'
import { UserAchievement } from '@/models/UserAchievement.js'
import { evaluateAchievements, planUnlocks } from '@/utils/achievementEvaluator.js'
import {
  RULES,
  type AchievementRecord,
  type AchievementState,
  type ClaimFact,
  type MentionFact,
  type VisitFact,
} from '@/utils/achievementRules.js'
import { loadAchievementState } from '@/utils/achievementState.js'

vi.mock('@/utils/achievementState.js', () => ({ loadAchievementState: vi.fn() }))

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
  mentions: [],
  addedForOthers: 0,
  edits: [],
  claims: [],
  authorsCreated: 0,
  firstInCategories: 0,
  sharedAuthors: 0,
  readersOfMine: 0,
  readMentionedByOthers: 0,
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

  const stubState = (records: (AchievementRecord & { key: string })[] = []) =>
    vi
      .mocked(loadAchievementState)
      .mockResolvedValue(
        state({ records: new Map(records.map(({ key, ...record }) => [key, record])) }),
      )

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

const mention = (extra: Partial<MentionFact> = {}): MentionFact => ({
  category: 'fantasia',
  authors: ['author-a'],
  reason: false,
  pages: 300,
  year: 2000,
  ...extra,
})

const claim = (extra: Partial<ClaimFact> = {}): ClaimFact => ({
  action: 'claim',
  name: 'Ana',
  previousNames: [],
  affected: 1,
  ...extra,
})

describe('mention rules read what the person mentioned', () => {
  it('counts mentions and mentions with a reason', () => {
    const mentions = [mention({ reason: true }), mention(), mention({ reason: true })]

    expect(valueOf('first_echo', { mentions }).value).toBe(3)
    expect(valueOf('with_reason', { mentions }).value).toBe(2)
  })

  it('counts distinct categories for the eclectic', () => {
    const mentions = [
      mention({ category: 'terror' }),
      mention({ category: 'poesia' }),
      mention({ category: 'terror' }),
    ]

    expect(valueOf('eclectic', { mentions }).value).toBe(2)
  })

  it('counts the most mentioned author for the loyal one', () => {
    const mentions = [
      mention({ authors: ['author-a', 'author-b'] }),
      mention({ authors: ['author-b'] }),
      mention({ authors: ['author-a'] }),
      mention({ authors: ['author-b'] }),
    ]

    expect(valueOf('author_loyal', { mentions }).value).toBe(3)
    expect(valueOf('author_loyal').value).toBe(0)
  })

  it('counts each category the person opened in the catalogue', () => {
    expect(valueOf('new_territory', { firstInCategories: 2 })).toEqual(
      expect.objectContaining({ value: 1, count: 2 }),
    )
    expect(valueOf('new_territory').value).toBe(0)
  })

  it('reads page count and year at their edges', () => {
    const one = (extra: Partial<MentionFact>) => ({ mentions: [mention(extra)] })

    expect(valueOf('doorstopper', one({ pages: 501 })).value).toBe(1)
    expect(valueOf('doorstopper', one({ pages: 500 })).value).toBe(0)
    expect(valueOf('short_breath', one({ pages: 199 })).value).toBe(1)
    expect(valueOf('short_breath', one({ pages: 200 })).value).toBe(0)
    expect(valueOf('short_breath', one({ pages: null })).value).toBe(0)
    expect(valueOf('classic', one({ year: 1899 })).value).toBe(1)
    expect(valueOf('classic', one({ year: 1900 })).value).toBe(0)
    expect(valueOf('classic', one({ year: null })).value).toBe(0)
  })
})

describe('identity rules read the claim history', () => {
  it('counts a claim, and an inheritance by the largest claim', () => {
    const claims = [claim({ affected: 2 }), claim({ action: 'unclaim' }), claim({ affected: 6 })]

    expect(valueOf('claim', { claims }).value).toBe(1)
    expect(valueOf('claim').value).toBe(0)
    expect(valueOf('inheritance', { claims }).value).toBe(6)
  })

  it('finds a claim of a new name after letting go of another', () => {
    const changed = [
      claim({ name: 'Ana' }),
      claim({ action: 'unclaim', name: null, previousNames: ['Ana'] }),
      claim({ name: 'Aninha' }),
    ]
    const same = [
      claim({ name: 'Ana' }),
      claim({ action: 'unclaim', name: null, previousNames: ['Ana'] }),
      claim({ name: 'ana' }),
    ]

    expect(valueOf('identity_crisis', { claims: changed }).value).toBe(1)
    expect(valueOf('identity_crisis', { claims: same }).value).toBe(0)
    expect(valueOf('identity_crisis', { claims: [claim()] }).value).toBe(0)
  })
})

describe('curation rules read the edit history', () => {
  const edits = [
    { book: 'b1', field: 'cover_url', filledEmpty: true },
    { book: 'b1', field: 'cover_url', filledEmpty: false },
    { book: 'b2', field: 'cover_url', filledEmpty: false },
    { book: 'b2', field: 'synopsis', filledEmpty: true },
    { book: 'b2', field: 'synopsis', filledEmpty: true },
  ]

  it('counts edits, covers by book and filled fields once each', () => {
    expect(valueOf('first_edit', { edits }).value).toBe(5)
    expect(valueOf('cover_artist', { edits }).value).toBe(2)
    expect(valueOf('detailer', { edits }).value).toBe(2)
  })

  it('counts books added for someone else', () => {
    expect(valueOf('postman', { addedForOthers: 1 }).value).toBe(1)
  })
})

describe('between-people rules read what others did with the person', () => {
  it('counts readers, advice taken, shared authors and authors created', () => {
    expect(valueOf('contagious', { readersOfMine: 4 }).value).toBe(4)
    expect(valueOf('advice_taken', { readMentionedByOthers: 2 }).value).toBe(2)
    expect(valueOf('soulmates', { sharedAuthors: 3 })).toEqual(
      expect.objectContaining({ value: 1, count: 3 }),
    )
    expect(valueOf('discoverer', { authorsCreated: 5 }).value).toBe(5)
  })
})
