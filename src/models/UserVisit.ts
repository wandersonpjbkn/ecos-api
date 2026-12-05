import { Schema, model, type Types } from 'mongoose'

export interface IUserVisit {
  user_id: Types.ObjectId
  day: string
  night: boolean
  dawn: boolean
  days_since_previous: number | null
}

const UserVisitSchema = new Schema<IUserVisit>(
  {
    user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    night: { type: Boolean, default: false },
    dawn: { type: Boolean, default: false },
    days_since_previous: { type: Number, default: null },
  },
  {
    versionKey: false,
  },
)

UserVisitSchema.index({ user_id: 1, day: 1 }, { unique: true })

export const UserVisit = model<IUserVisit>('UserVisit', UserVisitSchema)
