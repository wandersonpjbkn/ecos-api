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

export interface AchievementState {
  now: Date
  userId: Types.ObjectId
  createdAt: Date
  visits: readonly VisitFact[]
  records: ReadonlyMap<string, AchievementRecord>
  clubStart: Date | null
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
