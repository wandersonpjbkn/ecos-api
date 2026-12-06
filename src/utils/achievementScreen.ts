import { MongoServerError } from 'mongodb'
import type { Types } from 'mongoose'

import { ACHIEVEMENTS, type AchievementDefinition, type Medal } from '@/constants/achievements.js'
import { UserAchievement } from '@/models/UserAchievement.js'
import { presentEarned, type EarnedMedal } from '@/utils/achievementView.js'
import { clubClock } from '@/utils/visit.js'

export type ScreenUse = 'once' | 'day' | 'book'

const COUNTED_BY: Readonly<Record<string, ScreenUse>> = {
  digger: 'day',
  where_to_find: 'book',
  club_messenger: 'book',
  your_echo: 'book',
}

export const screenAchievement = (key: string): AchievementDefinition | undefined =>
  ACHIEVEMENTS.find((achievement) => achievement.key === key && achievement.screen)

export const screenUseOf = (achievement: AchievementDefinition): ScreenUse =>
  COUNTED_BY[achievement.key] ?? 'once'

interface StoredProgress {
  unlocked_at: Date | null
  count: number
  progress: string[]
}

const isDuplicate = (err: unknown): boolean => err instanceof MongoServerError && err.code === 11000

const unlockOnce = async (userId: Types.ObjectId, medal: Medal, now: Date): Promise<boolean> => {
  try {
    const result = await UserAchievement.updateOne(
      { user_id: userId, key: medal.key, unlocked_at: null },
      { $set: { unlocked_at: now, count: 1, progress: [], seen_at: null, announced_at: null } },
      { upsert: true },
    )
    return result.upsertedCount === 1 || result.modifiedCount === 1
  } catch (err) {
    if (isDuplicate(err)) return false
    throw err
  }
}

const addProgress = async (
  userId: Types.ObjectId,
  achievement: AchievementDefinition,
  medal: Medal,
  ref: string,
): Promise<StoredProgress | null> => {
  try {
    return await UserAchievement.findOneAndUpdate(
      achievement.repeatable
        ? { user_id: userId, key: medal.key }
        : { user_id: userId, key: medal.key, unlocked_at: null },
      {
        $addToSet: { progress: ref },
        $setOnInsert: { count: 0, seen_at: null, announced_at: null },
      },
      { upsert: true, new: true },
    ).lean<StoredProgress>()
  } catch (err) {
    if (isDuplicate(err)) return null
    throw err
  }
}

const unlockByProgress = async (
  userId: Types.ObjectId,
  medal: Medal,
  stored: StoredProgress,
  now: Date,
): Promise<boolean> => {
  const reached = stored.progress.length
  if (reached < medal.threshold) return false

  if (!stored.unlocked_at) {
    const result = await UserAchievement.updateOne(
      { user_id: userId, key: medal.key, unlocked_at: null },
      { $set: { unlocked_at: now, count: 1, seen_at: null, announced_at: null } },
    )
    return result.modifiedCount === 1
  }

  if (reached <= stored.count) return false
  const result = await UserAchievement.updateOne(
    { user_id: userId, key: medal.key, count: stored.count },
    { $set: { count: reached, seen_at: null, announced_at: null } },
  )
  return result.modifiedCount === 1
}

const earnedMedal = (
  achievement: AchievementDefinition,
  medal: Medal,
  record: StoredProgress | null,
  now: Date,
): EarnedMedal =>
  presentEarned(achievement, medal, {
    unlocked_at: record?.unlocked_at ?? now,
    count: record?.unlocked_at ? record.progress.length : 1,
    progress: record?.progress ?? [],
    seen_at: null,
    announced_at: null,
  })

export const recordScreenUse = async (
  userId: Types.ObjectId,
  achievement: AchievementDefinition,
  ref: string | null,
  now: Date,
): Promise<EarnedMedal[]> => {
  const use = screenUseOf(achievement)
  const earned: EarnedMedal[] = []

  for (const medal of achievement.medals) {
    if (use === 'once') {
      if (await unlockOnce(userId, medal, now))
        earned.push(earnedMedal(achievement, medal, null, now))
      continue
    }

    const stored = await addProgress(userId, achievement, medal, ref ?? clubClock(now).day)
    if (stored && (await unlockByProgress(userId, medal, stored, now)))
      earned.push(earnedMedal(achievement, medal, stored, now))
  }

  return earned
}
