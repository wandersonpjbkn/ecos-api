import { Types } from 'mongoose'

import type { AchievementRecord, AchievementState, VisitFact } from '@/utils/achievementRules.js'

export const me = new Types.ObjectId()

export const visit = (day: string, extra: Partial<VisitFact> = {}): VisitFact => ({
  day,
  night: false,
  dawn: false,
  days_since_previous: 1,
  ...extra,
})

export const days = (count: number, from = '2026-12-01') =>
  Array.from({ length: count }, (_, index) =>
    visit(new Date(Date.parse(`${from}T12:00:00Z`) + index * 864e5).toISOString().slice(0, 10)),
  )

export const state = (overrides: Partial<AchievementState> = {}): AchievementState => ({
  now: new Date('2026-12-04T15:00:00-03:00'),
  userId: me,
  createdAt: new Date('2026-11-01T12:00:00-03:00'),
  visits: [visit('2026-12-04')],
  records: new Map(),
  clubStart: new Date('2026-12-04T10:00:00-03:00'),
  clubFirstUser: null,
  mentions: [],
  addedForOthers: 0,
  edits: [],
  claims: [],
  authorsCreated: 0,
  firstInCategories: 0,
  sharedAuthors: 0,
  readersOfMine: 0,
  readMentionedByOthers: 0,
  books: new Map(),
  readNow: [],
  wantNow: 0,
  marks: [],
  clubBooks: [],
  favorites: 0,
  favoritesMentionedByOthers: 0,
  myMentionsFeatured: 0,
  myMentionsInClub: 0,
  echoedPairs: 0,
  profile: { nameChosen: false, groupName: false, formatsChosen: false },
  ...overrides,
})

export const unlocked = (count = 1, progress: string[] = []): AchievementRecord => ({
  unlocked_at: new Date('2026-12-01T10:00:00-03:00'),
  count,
  progress,
})
