import type { Types } from 'mongoose'

import { ACHIEVEMENTS, MEDALS, type AchievementDefinition } from '@/constants/achievements.js'
import { clubClock, daysBetween } from '@/utils/visit.js'

export interface VisitFact {
  day: string
  night: boolean
  dawn: boolean
  days_since_previous: number | null
}

export interface AchievementRecord {
  unlocked_at: Date | null
  count: number
  progress: string[]
  seen_at?: Date | null
  announced_at?: Date | null
}

export interface MentionFact {
  category: string
  authors: readonly string[]
  reason: boolean
  pages: number | null
  year: number | null
}

export interface EditFact {
  book: string
  field: string
  filledEmpty: boolean
}

export interface ClaimFact {
  action: 'claim' | 'unclaim'
  name: string | null
  previousNames: readonly string[]
  affected: number
}

export interface BookFact {
  title: string
  pages: number | null
  year: number | null
  authors: readonly string[]
  category: string | null
  midia: string | null
  subgenres: readonly string[]
  clubMonth: string | null
  clubRating: number | null
  featured: boolean
  mentionedByMe: boolean
}

export interface ReadingMarkFact {
  book: string
  from: 'quero_ler' | 'lido' | null
  to: 'quero_ler' | 'lido' | null
  day: string
}

export interface ProfileFact {
  nameChosen: boolean
  groupName: boolean
  formatsChosen: boolean
}

export interface AchievementState {
  now: Date
  userId: Types.ObjectId
  createdAt: Date
  visits: readonly VisitFact[]
  records: ReadonlyMap<string, AchievementRecord>
  clubStart: Date | null
  clubFirstUser: string | null
  mentions: readonly MentionFact[]
  addedForOthers: number
  edits: readonly EditFact[]
  claims: readonly ClaimFact[]
  authorsCreated: number
  firstInCategories: number
  sharedAuthors: number
  readersOfMine: number
  readMentionedByOthers: number
  books: ReadonlyMap<string, BookFact>
  readNow: readonly string[]
  wantNow: number
  marks: readonly ReadingMarkFact[]
  clubBooks: readonly string[]
  favorites: number
  favoritesMentionedByOthers: number
  myMentionsFeatured: number
  myMentionsInClub: number
  echoedPairs: number
  profile: ProfileFact
}

export interface RuleResult {
  value: number
  count?: number
  progress?: string[]
}

export type AchievementRule = (
  state: AchievementState,
  achievement: AchievementDefinition,
) => RuleResult

const JURASSIC_BEFORE = '2026-09-28'
const PIONEER_DAYS = 7
const BOOK_DAYS = ['04-23', '10-29']
const CLUB_BIRTHDAY = '05-15'
const SEASON_STARTS = ['03-20', '06-21', '09-22', '12-21']
const DOORSTOPPER_PAGES = 500
const BRICK_PAGES = 1000
const PALINDROME_MIN_PAGES = 10
const TOP_RATING = 5
const LOW_RATING_BELOW = 2
const SAME_WEEK_DAYS = 7
const HALLOWEEN = '10-31'
const SHORT_BREATH_PAGES = 200
const CLASSIC_BEFORE = 1900

const monthDay = (day: string): string => day.slice(5)
const yearOf = (day: string): string => day.slice(0, 4)

const flag = (reached: boolean): RuleResult => ({ value: reached ? 1 : 0 })

const repeated = (occurrences: number): RuleResult => ({
  value: occurrences > 0 ? 1 : 0,
  count: occurrences,
})

const yearsOnDays = (visits: readonly VisitFact[], days: readonly string[]): RuleResult =>
  repeated(
    new Set(visits.filter(({ day }) => days.includes(monthDay(day))).map(({ day }) => yearOf(day)))
      .size,
  )

const fullYears = (from: string, to: string): number => {
  const years = Number(yearOf(to)) - Number(yearOf(from))
  return monthDay(to) < monthDay(from) ? years - 1 : years
}

const seasonOf = (day: string): number => {
  const started = SEASON_STARTS.filter((start) => monthDay(day) >= start).length
  return started % SEASON_STARTS.length
}

const isFriday13 = (day: string): boolean =>
  day.endsWith('-13') && new Date(`${day}T12:00:00Z`).getUTCDay() === 5

const distinct = (values: readonly string[]): number => new Set(values).size

const mostRepeated = (values: readonly string[]): number => {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return Math.max(0, ...counts.values())
}

const sameName = (a: string | null, b: string): boolean => a?.toLowerCase() === b.toLowerCase()

const claimedAnotherName = (claims: readonly ClaimFact[]): boolean =>
  claims.some(
    (claim, index) =>
      claim.action === 'claim' &&
      claims
        .slice(0, index)
        .some(
          ({ action, previousNames }) =>
            action === 'unclaim' && !previousNames.some((name) => sameName(claim.name, name)),
        ),
  )

const readBooks = ({ books, readNow }: AchievementState): BookFact[] =>
  readNow.flatMap((id) => books.get(id) ?? [])

const readMarks = ({ marks }: AchievementState): ReadingMarkFact[] =>
  marks.filter(({ to }) => to === 'lido')

const listedIn = (list: readonly string[] | undefined, value: string | null): boolean =>
  value !== null && (list ?? []).includes(value)

const listedSubgenres = (
  state: AchievementState,
  achievement: AchievementDefinition,
): RuleResult => ({
  value: distinct(
    readBooks(state).flatMap(({ subgenres }) =>
      subgenres.filter((slug) => listedIn(achievement.content?.subgeneros, slug)),
    ),
  ),
})

const isPalindrome = (pages: number | null): boolean =>
  pages !== null &&
  pages >= PALINDROME_MIN_PAGES &&
  String(pages) === [...String(pages)].reverse().join('')

const centuryOf = (year: number): number => Math.floor((year - 1) / 100) + 1

const firstLetter = (title: string): string | null => {
  const first = title.normalize('NFD').replace(/\p{M}/gu, '').trim().charAt(0).toLowerCase()
  return /^[a-z]$/.test(first) ? first : null
}

const yearsOfMarks = (
  state: AchievementState,
  pick: (mark: ReadingMarkFact, book: BookFact) => boolean,
): RuleResult =>
  repeated(
    distinct(
      readMarks(state).flatMap((mark) => {
        const book = state.books.get(mark.book)
        return book && pick(mark, book) ? [yearOf(mark.day)] : []
      }),
    ),
  )

const lastWantBefore = (marks: readonly ReadingMarkFact[], read: ReadingMarkFact): string | null =>
  marks
    .filter(({ book, to, day }) => book === read.book && to === 'quero_ler' && day <= read.day)
    .map(({ day }) => day)
    .pop() ?? null

const readSoonAfterWanting = (marks: readonly ReadingMarkFact[]): boolean =>
  marks.some((mark) => {
    if (mark.to !== 'lido') return false
    const wanted = lastWantBefore(marks, mark)
    return wanted !== null && daysBetween(wanted, mark.day) <= SAME_WEEK_DAYS
  })

const putBackAfterReading = (marks: readonly ReadingMarkFact[]): boolean =>
  marks.some(
    (mark, index) =>
      mark.to === 'quero_ler' &&
      (mark.from === 'lido' ||
        marks.slice(0, index).some(({ book, to }) => book === mark.book && to === 'lido')),
  )

const caughtUp = (state: AchievementState, achievement: AchievementDefinition): RuleResult => {
  const read = new Set(state.readNow)
  const total = state.clubBooks.length
  if (total === 0 || !state.clubBooks.every((id) => read.has(id))) return { value: 0 }

  const record = state.records.get(achievement.medals[0]?.key ?? '')
  const before = Number(record?.progress[0] ?? 0)
  const count = (record?.count ?? 0) + (total > before ? 1 : 0)
  return { value: 1, count: Math.max(count, 1), progress: [String(total)] }
}

export const RULES: Readonly<Record<string, AchievementRule>> = {
  // ── Arrival ──
  first_visit: () => flag(true),
  welcome_back: ({ visits }, { medals }) => {
    const days = medals[0]?.threshold ?? Infinity
    const gaps = visits.map(({ days_since_previous }) => days_since_previous ?? 0)
    return {
      value: Math.max(0, ...gaps),
      count: gaps.filter((gap) => gap >= days).length,
    }
  },
  night_owl: ({ visits }) => flag(visits.some(({ night }) => night)),
  regular: ({ visits }) => ({ value: new Set(visits.map(({ day }) => day)).size }),
  shelf_birthday: ({ createdAt, now }) =>
    repeated(Math.max(0, fullYears(clubClock(createdAt).day, clubClock(now).day))),
  jurassic: ({ createdAt }) => flag(clubClock(createdAt).day < JURASSIC_BEFORE),

  // ── Identity ──
  claim: ({ claims }) => flag(claims.some(({ action }) => action === 'claim')),
  inheritance: ({ claims }) => ({
    value: Math.max(
      0,
      ...claims.filter(({ action }) => action === 'claim').map(({ affected }) => affected),
    ),
  }),
  identity_crisis: ({ claims }) => flag(claimedAnotherName(claims)),
  my_way: ({ profile }) => flag(profile.formatsChosen),
  full_profile: ({ profile }) =>
    flag(profile.nameChosen && profile.groupName && profile.formatsChosen),

  // ── Mentions ──
  first_echo: ({ mentions }) => ({ value: mentions.length }),
  with_reason: ({ mentions }) => ({ value: mentions.filter(({ reason }) => reason).length }),
  eclectic: ({ mentions }) => ({ value: distinct(mentions.map(({ category }) => category)) }),
  author_loyal: ({ mentions }) => ({
    value: mostRepeated(mentions.flatMap(({ authors }) => authors)),
  }),
  new_territory: ({ firstInCategories }) => repeated(firstInCategories),
  doorstopper: ({ mentions }) =>
    flag(mentions.some(({ pages }) => pages !== null && pages > DOORSTOPPER_PAGES)),
  short_breath: ({ mentions }) =>
    flag(mentions.some(({ pages }) => pages !== null && pages < SHORT_BREATH_PAGES)),
  classic: ({ mentions }) =>
    flag(mentions.some(({ year }) => year !== null && year < CLASSIC_BEFORE)),

  // ── Curation ──
  first_edit: ({ edits }) => ({ value: edits.length }),
  cover_artist: ({ edits }) => ({
    value: distinct(edits.filter(({ field }) => field === 'cover_url').map(({ book }) => book)),
  }),
  detailer: ({ edits }) => ({
    value: distinct(
      edits.filter(({ filledEmpty }) => filledEmpty).map(({ book, field }) => `${book}:${field}`),
    ),
  }),
  postman: ({ addedForOthers }) => ({ value: addedForOthers }),

  // ── Between people ──
  contagious: ({ readersOfMine }) => ({ value: readersOfMine }),
  advice_taken: ({ readMentionedByOthers }) => ({ value: readMentionedByOthers }),
  soulmates: ({ sharedAuthors }) => repeated(sharedAuthors),
  discoverer: ({ authorsCreated }) => ({ value: authorsCreated }),

  // ── Club meeting ──
  club_read: (state) => ({ value: readBooks(state).filter(({ clubMonth }) => clubMonth).length }),
  club_caught_up: caughtUp,
  featured_read: (state) => flag(readBooks(state).some(({ featured }) => featured)),

  // ── Reading ──
  want_to_read: ({ wantNow, marks }) =>
    flag(wantNow > 0 || marks.some(({ to }) => to === 'quero_ler')),
  read: ({ readNow }) => ({ value: readNow.length }),
  reader: ({ readNow }) => ({ value: readNow.length }),
  obvious: (state) => flag(readBooks(state).some(({ mentionedByMe }) => mentionedByMe)),
  echoed: ({ echoedPairs }) => repeated(echoedPairs),

  // ── Favorites ──
  favorite: ({ favorites }) => ({ value: favorites }),
  others_taste: ({ favoritesMentionedByOthers }) => ({ value: favoritesMentionedByOthers }),

  // ── Book content ──
  palindrome: (state) => flag(readBooks(state).some(({ pages }) => isPalindrome(pages))),
  brick: (state) =>
    flag(readBooks(state).some(({ pages }) => pages !== null && pages > BRICK_PAGES)),
  fear_collector: listedSubgenres,
  pantheon: listedSubgenres,
  book_about_books: listedSubgenres,
  world_tour: listedSubgenres,
  bitten: listedSubgenres,
  three_media: (state, { content }) => ({
    value: distinct(
      readBooks(state).flatMap(({ midia }) => (listedIn(content?.midias, midia) ? [midia!] : [])),
    ),
  }),
  rhyme: (state, { content }) => ({
    value: readBooks(state).filter(({ category }) => listedIn(content?.categorias, category))
      .length,
  }),
  time_travel: (state) => ({
    value: distinct(
      readBooks(state).flatMap(({ year }) => (year === null ? [] : [String(centuryOf(year))])),
    ),
  }),
  fresh: (state) => yearsOfMarks(state, ({ day }, { year }) => Number(yearOf(day)) === year),
  house_author: (state) => ({
    value: mostRepeated(readBooks(state).flatMap(({ authors }) => authors)),
  }),
  alphabet: (state) => ({
    value: distinct(readBooks(state).flatMap(({ title }) => firstLetter(title) ?? [])),
  }),

  // ── Reading journey ──
  tsundoku: ({ wantNow }) => ({ value: wantNow }),
  list_done: (state) => ({
    value: distinct(
      readMarks(state)
        .filter(({ from }) => from === 'quero_ler')
        .map(({ book }) => book),
    ),
  }),
  marathon: (state) => ({
    value: mostRepeated(
      [...new Set(readMarks(state).map(({ book, day }) => `${day}|${book}`))].map((entry) =>
        entry.slice(0, entry.indexOf('|')),
      ),
    ),
  }),
  same_week: ({ marks }) => flag(readSoonAfterWanting(marks)),

  // ── Curious behavior ──
  reread: ({ marks }) => flag(putBackAfterReading(marks)),

  // ── Club culture ──
  sensation: ({ myMentionsFeatured }) => repeated(myMentionsFeatured),
  meeting_pick: ({ myMentionsInClub }) => repeated(myMentionsInClub),
  five_stars: (state) => flag(readBooks(state).some(({ clubRating }) => clubRating === TOP_RATING)),
  contrarian: (state) =>
    flag(
      readBooks(state).some(
        ({ clubRating }) => clubRating !== null && clubRating < LOW_RATING_BELOW,
      ),
    ),
  right_month: (state) =>
    repeated(
      distinct(
        readMarks(state)
          .filter(({ book, day }) => state.books.get(book)?.clubMonth === day.slice(0, 7))
          .map(({ book }) => book),
      ),
    ),

  // ── Calendar ──
  book_day: ({ visits }) => yearsOnDays(visits, BOOK_DAYS),
  friday13: ({ visits }) => flag(visits.some(({ day }) => isFriday13(day))),
  club_birthday: ({ visits }) => yearsOnDays(visits, [CLUB_BIRTHDAY]),
  halloween: (state, { content }) =>
    yearsOfMarks(
      state,
      ({ day }, { category }) =>
        monthDay(day) === HALLOWEEN && listedIn(content?.categorias, category),
    ),

  // ── Site and device ──
  early_bird: ({ visits }) => flag(visits.some(({ dawn }) => dawn)),
  four_seasons: ({ visits }) => ({ value: new Set(visits.map(({ day }) => seasonOf(day))).size }),

  club_first: ({ clubFirstUser, userId }) => flag(clubFirstUser === String(userId)),

  // ── Meta ──
  pioneer: ({ clubStart, now, visits }) => {
    const start = clubClock(clubStart ?? now).day
    return flag(
      visits.some(({ day }) => {
        const offset = daysBetween(start, day)
        return offset >= 0 && offset < PIONEER_DAYS
      }),
    )
  },
}

const holds = (records: AchievementState['records'], key: string): boolean =>
  Boolean(records.get(key)?.unlocked_at)

const completeFamilies = (records: AchievementState['records']): number => {
  const families = new Map<string, boolean>()
  for (const { key, family, medals } of ACHIEVEMENTS) {
    if (key === 'family_complete' || family === 'legacy') continue
    const held = medals.every((medal) => holds(records, medal.key))
    families.set(family, (families.get(family) ?? true) && held)
  }
  return [...families.values()].filter(Boolean).length
}

export const META_RULES: Readonly<Record<string, AchievementRule>> = {
  first_achievement: ({ records }) => flag(MEDALS.some(({ key }) => holds(records, key))),
  detective: ({ records }) => ({
    value: ACHIEVEMENTS.filter(
      ({ hidden, medals }) => hidden && medals.some(({ key }) => holds(records, key)),
    ).length,
  }),
  collector: ({ records }) => ({
    value: Math.floor(
      (100 * MEDALS.filter(({ key }) => holds(records, key)).length) / MEDALS.length,
    ),
  }),
  family_complete: ({ records }) => repeated(completeFamilies(records)),
}
