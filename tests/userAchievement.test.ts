import { Types } from 'mongoose'
import { describe, expect, it } from 'vitest'

import { UserAchievement } from '@/models/UserAchievement.js'

const me = new Types.ObjectId()

describe('UserAchievement keeps one record per person and achievement', () => {
  it('starts locked, unseen, with nothing counted', () => {
    const achievement = new UserAchievement({ user_id: me, key: 'first_visit' })

    expect(achievement.validateSync()).toBeUndefined()
    expect(achievement.unlocked_at).toBeNull()
    expect(achievement.seen_at).toBeNull()
    expect(achievement.announced_at).toBeNull()
    expect(achievement.count).toBe(0)
    expect(achievement.progress).toEqual([])
  })

  it('requires the person and the achievement key', () => {
    const errors = new UserAchievement({}).validateSync()?.errors ?? {}

    expect(Object.keys(errors)).toHaveLength(2)
    expect(errors).toHaveProperty('key')
    expect(errors).toHaveProperty('user_id')
  })

  it('refuses a negative or fractional count', () => {
    const negative = new UserAchievement({ user_id: me, key: 'welcome_back', count: -1 })
    const fractional = new UserAchievement({ user_id: me, key: 'welcome_back', count: 1.5 })

    expect(negative.validateSync()?.errors.count).toBeDefined()
    expect(fractional.validateSync()?.errors.count).toBeDefined()
  })

  it('indexes the unlock date to find the first medal of the club', () => {
    const byDate = UserAchievement.schema
      .indexes()
      .find(([fields]) => JSON.stringify(fields) === JSON.stringify({ unlocked_at: 1, _id: 1 }))

    expect(byDate).toBeDefined()
  })

  it('allows a single record for each person and key', () => {
    const unique = UserAchievement.schema
      .indexes()
      .find(([fields]) => JSON.stringify(fields) === JSON.stringify({ user_id: 1, key: 1 }))

    expect(unique?.[1]).toEqual(expect.objectContaining({ unique: true }))
  })
})
