import { Schema, model, type Types } from 'mongoose'

export interface IUserAchievement {
  user_id: Types.ObjectId
  key: string
  unlocked_at: Date | null
  count: number
  progress: string[]
  seen_at: Date | null
  announced_at: Date | null
}

const UserAchievementSchema = new Schema<IUserAchievement>(
  {
    user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    key: { type: String, required: true },
    unlocked_at: { type: Date, default: null },
    count: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'count must be an integer' },
    },
    progress: { type: [String], default: [] },
    seen_at: { type: Date, default: null },
    announced_at: { type: Date, default: null },
  },
  {
    versionKey: false,
  },
)

UserAchievementSchema.index({ user_id: 1, key: 1 }, { unique: true })
UserAchievementSchema.index({ unlocked_at: 1, _id: 1 })

export const UserAchievement = model<IUserAchievement>('UserAchievement', UserAchievementSchema)
