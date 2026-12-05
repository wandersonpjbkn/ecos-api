import {
  ACHIEVEMENTS,
  FAMILY_NAMES,
  type AchievementDefinition,
  type Medal,
} from '@/constants/achievements.js'
import {
  META_RULES,
  RULES,
  type AchievementRecord,
  type AchievementState,
} from '@/utils/achievementRules.js'

export interface EarnedMedal {
  key: string
  achievement: string
  name: string
  family: string
  difficulty: Medal['difficulty']
  description: string
  unlocked_at: Date | null
  count: number
  seen: boolean
  announced: boolean
}

export interface LockedMedal {
  key: string
  achievement: string
  name: string
  family: string
  difficulty: Medal['difficulty']
  description: string
  value?: number
  threshold?: number
}

export interface AchievementsView {
  earned: EarnedMedal[]
  locked: LockedMedal[]
  hidden: number
}

const describeMedal = (achievement: AchievementDefinition, medal: Medal) => ({
  key: medal.key,
  achievement: achievement.key,
  name: achievement.name,
  family: FAMILY_NAMES[achievement.family],
  difficulty: medal.difficulty,
  description: medal.description,
})

export const presentEarned = (
  achievement: AchievementDefinition,
  medal: Medal,
  record: AchievementRecord,
): EarnedMedal => ({
  ...describeMedal(achievement, medal),
  unlocked_at: record.unlocked_at,
  count: record.count,
  seen: Boolean(record.seen_at),
  announced: Boolean(record.announced_at),
})

const valueOf = (
  state: AchievementState,
  achievement: AchievementDefinition,
  record: AchievementRecord | undefined,
): number => {
  if (achievement.screen) return record?.progress.length ?? 0
  const rule = RULES[achievement.key] ?? META_RULES[achievement.key]
  return rule ? rule(state, achievement).value : 0
}

export const presentPlans = (
  state: AchievementState,
  plans: readonly { medal: Medal }[],
): EarnedMedal[] =>
  plans.flatMap(({ medal }) => {
    const achievement = ACHIEVEMENTS.find(({ medals }) => medals.includes(medal))
    const record = state.records.get(medal.key)
    return achievement && record ? [presentEarned(achievement, medal, record)] : []
  })

export const presentAchievements = (state: AchievementState): AchievementsView => {
  const view: AchievementsView = { earned: [], locked: [], hidden: 0 }

  for (const achievement of ACHIEVEMENTS)
    for (const medal of achievement.medals) {
      const record = state.records.get(medal.key)
      if (record?.unlocked_at) view.earned.push(presentEarned(achievement, medal, record))
      else if (achievement.family === 'legacy') continue
      else if (achievement.hidden) view.hidden += 1
      else if (achievement.hidesProgress) view.locked.push(describeMedal(achievement, medal))
      else
        view.locked.push({
          ...describeMedal(achievement, medal),
          value: valueOf(state, achievement, record),
          threshold: medal.threshold,
        })
    }

  return view
}
