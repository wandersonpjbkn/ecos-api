import { Types } from 'mongoose'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Autor } from '@/models/Autor.js'
import { Book } from '@/models/Book.js'
import { ClaimHistory } from '@/models/ClaimHistory.js'
import { ReadingStatus } from '@/models/ReadingStatus.js'
import { User } from '@/models/User.js'
import { UserAchievement } from '@/models/UserAchievement.js'
import { UserVisit } from '@/models/UserVisit.js'
import { loadAchievementState } from '@/utils/achievementState.js'

const me = new Types.ObjectId()
const other = new Types.ObjectId()
const terror = new Types.ObjectId()
const poesia = new Types.ObjectId()
const shared = new Types.ObjectId()
const mine = new Types.ObjectId()
const now = new Date('2026-12-04T15:00:00-03:00')

const query = (result: unknown) => {
  const chain: Record<string, unknown> = {}
  for (const step of ['select', 'sort']) chain[step] = () => chain
  chain.lean = () => Promise.resolve(result)
  return chain as never
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

describe('loadAchievementState reads only what is about the person', () => {
  beforeEach(() => {
    vi.spyOn(User, 'findById').mockReturnValue(query({ created_at: new Date('2026-01-01') }))
    vi.spyOn(UserVisit, 'find').mockReturnValue(query([]))
    vi.spyOn(UserAchievement, 'find').mockReturnValue(query([]))
    vi.spyOn(UserAchievement, 'findOne').mockReturnValue(query(null))

    vi.spyOn(Book, 'find').mockImplementation(((filter: Record<string, unknown>) => {
      if (same(filter, { quem_user_id: me }))
        return query([
          {
            _id: new Types.ObjectId(),
            categoria: terror,
            authors: [shared, mine],
            porque: '  ',
            page_count: 640,
          },
          {
            _id: new Types.ObjectId(),
            categoria: poesia,
            authors: [mine],
            porque: 'vale',
            published_year: 1890,
          },
        ])
      if (same(filter, { 'edit_history.edited_by': me }))
        return query([
          {
            _id: 'b1',
            edit_history: [
              { field: 'cover_url', previous_value: '', edited_by: me },
              { field: 'synopsis', previous_value: 'antes', edited_by: me },
              { field: 'isbn', previous_value: '', edited_by: other },
            ],
          },
        ])
      return query([])
    }) as never)

    vi.spyOn(Book, 'countDocuments').mockImplementation(((filter: Record<string, unknown>) => {
      if (same(filter, { added_by: me, quem_user_id: { $ne: me } })) return Promise.resolve(2)
      if (
        same(Object.keys(filter), ['_id', 'quem_user_id']) &&
        same(filter.quem_user_id, { $ne: me })
      )
        return Promise.resolve(3)
      return Promise.resolve(99)
    }) as never)

    vi.spyOn(Book, 'aggregate').mockResolvedValue([{ _id: terror, first: me }] as never)
    vi.spyOn(Book, 'distinct').mockImplementation(((
      _field: string,
      filter: Record<string, unknown>,
    ) =>
      Promise.resolve(same(filter.quem_user_id, { $ne: me }) ? [shared] : [shared, mine])) as never)

    vi.spyOn(ReadingStatus, 'distinct').mockImplementation(((
      field: string,
      filter: Record<string, unknown>,
    ) => {
      if (field === 'user_id')
        return Promise.resolve(same(filter.user_id, { $ne: me }) ? [other] : [other, me])
      return Promise.resolve(same(filter.user_id, me) ? ['read-1'] : [])
    }) as never)

    vi.spyOn(ClaimHistory, 'find').mockImplementation(((filter: Record<string, unknown>) =>
      query(
        same(filter, { user_id: me })
          ? [
              { action: 'claim', claim_name: 'Ana', previous_claim_names: [], affected_books: 6 },
              { action: 'unclaim', previous_claim_names: ['Ana'], affected_books: 6 },
            ]
          : [],
      )) as never)

    vi.spyOn(Autor, 'countDocuments').mockImplementation(((filter: Record<string, unknown>) =>
      Promise.resolve(same(filter, { created_by: me }) ? 4 : 99)) as never)
  })
  afterEach(() => vi.restoreAllMocks())

  it('turns the person’s mentions into facts', async () => {
    const state = await loadAchievementState(me, now)

    expect(state?.mentions).toEqual([
      {
        category: String(terror),
        authors: [String(shared), String(mine)],
        reason: false,
        pages: 640,
        year: null,
      },
      {
        category: String(poesia),
        authors: [String(mine)],
        reason: true,
        pages: null,
        year: 1890,
      },
    ])
  })

  it('keeps only the edits the person made', async () => {
    const state = await loadAchievementState(me, now)

    expect(state?.edits).toEqual([
      { book: 'b1', field: 'cover_url', filledEmpty: true },
      { book: 'b1', field: 'synopsis', filledEmpty: false },
    ])
  })

  it('reads the claim history in order', async () => {
    const state = await loadAchievementState(me, now)

    expect(state?.claims).toEqual([
      { action: 'claim', name: 'Ana', previousNames: [], affected: 6 },
      { action: 'unclaim', name: null, previousNames: ['Ana'], affected: 6 },
    ])
  })

  it('counts what involves other people without counting the person', async () => {
    const state = await loadAchievementState(me, now)

    expect(state).toEqual(
      expect.objectContaining({
        addedForOthers: 2,
        authorsCreated: 4,
        firstInCategories: 1,
        sharedAuthors: 1,
        readersOfMine: 1,
        readMentionedByOthers: 3,
      }),
    )
  })

  it('returns nothing for a person who no longer exists', async () => {
    vi.spyOn(User, 'findById').mockReturnValue(query(null))

    expect(await loadAchievementState(me, now)).toBeNull()
  })
})
