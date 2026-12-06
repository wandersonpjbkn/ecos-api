import { Types } from 'mongoose'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Autor } from '@/models/Autor.js'
import { Book } from '@/models/Book.js'
import { Categoria } from '@/models/Categoria.js'
import { ClaimHistory } from '@/models/ClaimHistory.js'
import { Favorite } from '@/models/Favorite.js'
import { Midia } from '@/models/Midia.js'
import { ReadingEvent } from '@/models/ReadingEvent.js'
import { ReadingStatus } from '@/models/ReadingStatus.js'
import { Subgenero } from '@/models/Subgenero.js'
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
const readBook = new Types.ObjectId()
const wantedBook = new Types.ObjectId()
const clubBook = new Types.ObjectId()
const bookMedium = new Types.ObjectId()
const vampiros = new Types.ObjectId()

const query = (result: unknown) => {
  const chain: Record<string, unknown> = {}
  for (const step of ['select', 'sort']) chain[step] = () => chain
  chain.lean = () => Promise.resolve(result)
  return chain as never
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

describe('loadAchievementState reads only what is about the person', () => {
  beforeEach(() => {
    vi.spyOn(User, 'findById').mockReturnValue(
      query({ created_at: new Date('2026-01-01'), name: 'Ana Souza', email: 'ana@mail.com' }),
    )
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
            quem_nome: 'Ana',
          },
          {
            _id: new Types.ObjectId(),
            categoria: poesia,
            authors: [mine],
            porque: 'vale',
            published_year: 1890,
            featured: { by: other, at: new Date() },
            clubReading: { month: '2026-09', rating: null },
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
      if (same(filter, { clubReading: { $ne: null } }))
        return query([{ _id: clubBook }, { _id: readBook }])
      if ('_id' in filter)
        return query([
          {
            _id: readBook,
            titulo: 'Drácula',
            page_count: 418,
            published_year: 1897,
            authors: [shared],
            categoria: terror,
            midia: bookMedium,
            subgeneros: [vampiros],
            clubReading: { month: '2026-10', rating: 5 },
            featured: null,
            quem_user_id: me,
          },
          {
            _id: wantedBook,
            titulo: 'Outro',
            authors: [mine],
            categoria: poesia,
            midia: bookMedium,
            subgeneros: [],
            clubReading: null,
            featured: { by: other, at: new Date() },
            quem_user_id: other,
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

    vi.spyOn(ReadingStatus, 'find').mockImplementation(((filter: Record<string, unknown>) =>
      query(
        same(filter, { user_id: me })
          ? [
              {
                book_id: readBook,
                status: 'lido',
                updated_at: new Date('2026-10-31T20:00:00-03:00'),
              },
              { book_id: wantedBook, status: 'quero_ler', updated_at: new Date('2026-11-01') },
            ]
          : [],
      )) as never)
    vi.spyOn(ReadingEvent, 'find').mockImplementation(((filter: Record<string, unknown>) =>
      query(
        same(filter, { user_id: me })
          ? [
              {
                book_id: wantedBook,
                from: null,
                to: 'quero_ler',
                at: new Date('2026-11-01T01:00:00-03:00'),
              },
            ]
          : [],
      )) as never)
    vi.spyOn(Favorite, 'find').mockImplementation(((filter: Record<string, unknown>) =>
      query(
        same(filter, { user_id: me }) ? [{ book_id: readBook }, { book_id: wantedBook }] : [],
      )) as never)
    vi.spyOn(ReadingStatus, 'countDocuments').mockImplementation(((
      filter: Record<string, unknown>,
    ) => Promise.resolve(same(filter.user_id, { $ne: me }) ? 5 : 99)) as never)
    vi.spyOn(Categoria, 'find').mockReturnValue(query([{ _id: terror, slug: 'terror' }]))
    vi.spyOn(Midia, 'find').mockReturnValue(query([{ _id: bookMedium, slug: 'livro' }]))
    vi.spyOn(Subgenero, 'find').mockReturnValue(query([{ _id: vampiros, slug: 'vampiros' }]))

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

  it('describes each book the person has on the list, with taxonomy slugs', async () => {
    const state = await loadAchievementState(me, now)

    expect(state?.readNow).toEqual([String(readBook)])
    expect(state?.wantNow).toBe(1)
    expect(state?.books.get(String(readBook))).toEqual({
      title: 'Drácula',
      pages: 418,
      year: 1897,
      authors: [String(shared)],
      category: 'terror',
      midia: 'livro',
      subgenres: ['vampiros'],
      clubMonth: '2026-10',
      clubRating: 5,
      featured: false,
      mentionedByMe: true,
    })
    expect(state?.books.get(String(wantedBook))).toEqual(
      expect.objectContaining({ category: null, featured: true, mentionedByMe: false }),
    )
  })

  it('dates each mark in Brasília, and dates older reads by their status', async () => {
    const state = await loadAchievementState(me, now)

    expect(state?.marks).toEqual([
      { book: String(readBook), from: null, to: 'lido', day: '2026-10-31' },
      { book: String(wantedBook), from: null, to: 'quero_ler', day: '2026-11-01' },
    ])
  })

  it('counts favorites, club books, picks and echoes without counting the person', async () => {
    const state = await loadAchievementState(me, now)

    expect(state).toEqual(
      expect.objectContaining({
        favorites: 2,
        favoritesMentionedByOthers: 3,
        clubBooks: [String(clubBook), String(readBook)],
        myMentionsFeatured: 1,
        myMentionsInClub: 1,
        echoedPairs: 5,
      }),
    )
  })

  it('reads which parts of the profile the person filled in', async () => {
    const state = await loadAchievementState(me, now)

    expect(state?.profile).toEqual({ nameChosen: true, groupName: true, formatsChosen: false })
  })

  it('does not count the name given at sign-up, nor a blank group name', async () => {
    vi.spyOn(User, 'findById').mockReturnValue(
      query({
        created_at: new Date('2026-01-01'),
        name: 'ana',
        email: 'ana@mail.com',
        hidden_midias: [],
      }),
    )
    vi.spyOn(Book, 'find').mockImplementation(((filter: Record<string, unknown>) =>
      query(
        same(filter, { quem_user_id: me })
          ? [{ _id: new Types.ObjectId(), categoria: terror, authors: [], quem_nome: ' ' }]
          : [],
      )) as never)

    const state = await loadAchievementState(me, now)

    expect(state?.profile).toEqual({ nameChosen: false, groupName: false, formatsChosen: true })
  })

  it('reads whether each medal was already seen and announced', async () => {
    const select = vi.fn()
    const chain: Record<string, unknown> = {
      select: (fields: unknown) => {
        select(fields)
        return chain
      },
      lean: () => Promise.resolve([]),
    }
    vi.spyOn(UserAchievement, 'find').mockReturnValue(chain as never)

    await loadAchievementState(me, now)

    expect(String(select.mock.calls[0]?.[0]).split(' ')).toEqual(
      expect.arrayContaining(['seen_at', 'announced_at']),
    )
  })

  it('names who holds the first medal of the club, oldest first and then by id', async () => {
    const sort = vi.fn()
    const chain: Record<string, unknown> = {
      select: () => chain,
      sort: (order: unknown) => {
        sort(order)
        return chain
      },
      lean: () => Promise.resolve({ unlocked_at: new Date('2026-12-01'), user_id: other }),
    }
    vi.spyOn(UserAchievement, 'findOne').mockReturnValue(chain as never)

    const state = await loadAchievementState(me, now)

    expect(state?.clubFirstUser).toBe(String(other))
    expect(state?.clubStart).toEqual(new Date('2026-12-01'))
    expect(sort).toHaveBeenCalledWith({ unlocked_at: 1, _id: 1 })
  })

  it('names nobody while the club has no medal', async () => {
    const state = await loadAchievementState(me, now)

    expect(state?.clubFirstUser).toBeNull()
  })

  it('returns nothing for a person who no longer exists', async () => {
    vi.spyOn(User, 'findById').mockReturnValue(query(null))

    expect(await loadAchievementState(me, now)).toBeNull()
  })
})
