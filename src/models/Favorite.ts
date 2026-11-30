import { Schema, model, type Types } from 'mongoose'

export interface IFavorite {
  user_id: Types.ObjectId
  book_id: Types.ObjectId
  created_at: Date
}

const FavoriteSchema = new Schema<IFavorite>(
  {
    user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    book_id: { type: Schema.Types.ObjectId, ref: 'Book', required: true },
    created_at: { type: Date, default: Date.now },
  },
  {
    versionKey: false,
  },
)

FavoriteSchema.index({ user_id: 1, book_id: 1 }, { unique: true })
FavoriteSchema.index({ book_id: 1 })

export const Favorite = model<IFavorite>('Favorite', FavoriteSchema)
