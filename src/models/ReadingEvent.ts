import { Schema, model, type Types } from 'mongoose'

import { READING_STATUSES, type ReadingStatusValue } from '@/models/ReadingStatus.js'

export interface IReadingEvent {
  user_id: Types.ObjectId
  book_id: Types.ObjectId
  from: ReadingStatusValue | null
  to: ReadingStatusValue | null
  at: Date
}

const ReadingEventSchema = new Schema<IReadingEvent>(
  {
    user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    book_id: { type: Schema.Types.ObjectId, ref: 'Book', required: true },
    from: { type: String, enum: [...READING_STATUSES, null], default: null },
    to: { type: String, enum: [...READING_STATUSES, null], default: null },
    at: { type: Date, required: true },
  },
  {
    versionKey: false,
  },
)

ReadingEventSchema.index({ user_id: 1, at: 1 })
ReadingEventSchema.index({ book_id: 1 })

export const ReadingEvent = model<IReadingEvent>('ReadingEvent', ReadingEventSchema)
