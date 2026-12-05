import type { Types } from 'mongoose'

import type { AchievementDefinition } from '@/constants/achievements.js'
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

export interface AchievementState {
  now: Date
  userId: Types.ObjectId
  createdAt: Date
  visits: readonly VisitFact[]
  records: ReadonlyMap<string, AchievementRecord>
  clubStart: Date | null
  mentions: readonly MentionFact[]
  addedForOthers: number
  edits: readonly EditFact[]
  claims: readonly ClaimFact[]
  authorsCreated: number
  firstInCategories: number
  sharedAuthors: number
  readersOfMine: number
  readMentionedByOthers: number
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

  // ── Calendar ──
  book_day: ({ visits }) => yearsOnDays(visits, BOOK_DAYS),
  friday13: ({ visits }) => flag(visits.some(({ day }) => isFriday13(day))),
  club_birthday: ({ visits }) => yearsOnDays(visits, [CLUB_BIRTHDAY]),

  // ── Site and device ──
  early_bird: ({ visits }) => flag(visits.some(({ dawn }) => dawn)),
  four_seasons: ({ visits }) => ({ value: new Set(visits.map(({ day }) => seasonOf(day))).size }),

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
