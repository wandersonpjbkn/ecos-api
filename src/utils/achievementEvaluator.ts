import { MongoServerError } from 'mongodb'
import type { Types } from 'mongoose'

import { ACHIEVEMENTS, type Medal } from '@/constants/achievements.js'
import { User } from '@/models/User.js'
import { UserAchievement } from '@/models/UserAchievement.js'
import { UserVisit } from '@/models/UserVisit.js'
import {
  RULES,
  type AchievementRecord,
  type AchievementRule,
  type AchievementState,
  type VisitFact,
} from '@/utils/achievementRules.js'

export interface UnlockPlan {
  medal: Medal
  count: number
  progress?: string[]
  repeat: boolean
}

export const planUnlocks = (
  state: AchievementState,
  rules: Readonly<Record<string, AchievementRule>>,
): UnlockPlan[] =>
  ACHIEVEMENTS.flatMap((achievement) => {
    const rule = rules[achievement.key]
    if (achievement.screen || !rule) return []

    const result = rule(state, achievement)
    const count = achievement.repeatable ? (result.count ?? 1) : 1

    return achievement.medals.flatMap((medal): UnlockPlan[] => {
      if (result.value < medal.threshold) return []
      const record = state.records.get(medal.key)
      if (!record?.unlocked_at) return [{ medal, count, progress: result.progress, repeat: false }]
      if (achievement.repeatable && count > record.count) return [{ medal, count, repeat: true }]
      return []
    })
  })

interface StoredRecord extends AchievementRecord {
  key: string
}

const loadState = async (userId: Types.ObjectId, now: Date): Promise<AchievementState | null> => {
  const [user, visits, records, first] = await Promise.all([
    User.findById(userId).select('created_at').lean(),
    UserVisit.find({ user_id: userId })
      .select('day night dawn days_since_previous -_id')
      .lean<VisitFact[]>(),
    UserAchievement.find({ user_id: userId })
      .select('key unlocked_at count progress -_id')
      .lean<StoredRecord[]>(),
    UserAchievement.findOne({ unlocked_at: { $ne: null } })
      .sort({ unlocked_at: 1 })
      .select('unlocked_at -_id')
      .lean(),
  ])
  if (!user) return null

  return {
    now,
    userId,
    createdAt: user.created_at,
    visits,
    records: new Map(records.map(({ key, ...record }) => [key, record])),
    clubStart: first?.unlocked_at ?? null,
  }
}

const save = async (
  userId: Types.ObjectId,
  now: Date,
  plan: UnlockPlan,
  existing: boolean,
): Promise<boolean> => {
  const key = plan.medal.key

  if (plan.repeat) {
    const result = await UserAchievement.updateOne(
      { user_id: userId, key },
      { $set: { count: plan.count, seen_at: null } },
    )
    return result.modifiedCount === 1
  }

  const fields = {
    unlocked_at: now,
    count: plan.count,
    progress: plan.progress ?? [],
    seen_at: null,
  }

  if (existing) {
    const result = await UserAchievement.updateOne(
      { user_id: userId, key, unlocked_at: null },
      { $set: fields },
    )
    return result.modifiedCount === 1
  }

  const result = await UserAchievement.updateOne(
    { user_id: userId, key },
    { $setOnInsert: fields },
    { upsert: true },
  )
  return result.upsertedCount === 1
}

const saveOnce = async (...args: Parameters<typeof save>): Promise<boolean> => {
  try {
    return await save(...args)
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) return false
    throw err
  }
}

export const evaluateAchievements = async (
  userId: Types.ObjectId,
  now: Date,
): Promise<UnlockPlan[]> => {
  const state = await loadState(userId, now)
  if (!state) return []

  const earned: UnlockPlan[] = []
  for (const plan of planUnlocks(state, RULES))
    if (await saveOnce(userId, now, plan, state.records.has(plan.medal.key))) earned.push(plan)

  return earned
}
