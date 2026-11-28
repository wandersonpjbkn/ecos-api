import { Router } from 'express'
import type { Response } from 'express'

import { authRateLimit, writeRateLimit } from '@/middleware/rateLimit.js'
import { validateObjectId } from '@/middleware/validate.js'
import { Book } from '@/models/Book.js'
import { Favorite } from '@/models/Favorite.js'
import type { AuthRequest } from '@/types/index.ts'
import { handleDataError } from '@/utils/httpErrors.js'

const router = Router()

// ── GET /users/me/favorites ──────────────────────────────────────
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const entries = await Favorite.find({ user_id: req.user!._id })
      .select('book_id created_at -_id')
      .sort({ created_at: -1 })
      .lean()

    res.json(entries)
  } catch (err) {
    console.error('[GET /users/me/favorites]', err)
    handleDataError(res, err, 'Não foi possível abrir seus favoritos. Tente de novo.')
  }
})

// ── PUT /users/me/favorites/:bookId ──────────────────────────────
router.put(
  '/:bookId',
  authRateLimit,
  writeRateLimit,
  validateObjectId('bookId'),
  async (req: AuthRequest, res: Response) => {
    try {
      if (!(await Book.exists({ _id: req.params.bookId }))) {
        res.status(404).json({ error: 'Não achamos esse livro. Ele pode ter saído do catálogo.' })
        return
      }

      const entry = await Favorite.findOneAndUpdate(
        { user_id: req.user!._id, book_id: req.params.bookId },
        { $setOnInsert: { created_at: new Date() } },
        { upsert: true, new: true, projection: { book_id: 1, created_at: 1, _id: 0 } },
      ).lean()

      res.json(entry)
    } catch (err) {
      console.error('[PUT /users/me/favorites/:bookId]', err)
      handleDataError(res, err, 'Não foi possível salvar o favorito. Tente de novo.')
    }
  },
)

// ── DELETE /users/me/favorites/:bookId ───────────────────────────
router.delete(
  '/:bookId',
  authRateLimit,
  writeRateLimit,
  validateObjectId('bookId'),
  async (req: AuthRequest, res: Response) => {
    try {
      await Favorite.deleteOne({ user_id: req.user!._id, book_id: req.params.bookId })
      res.status(204).end()
    } catch (err) {
      console.error('[DELETE /users/me/favorites/:bookId]', err)
      handleDataError(res, err, 'Não foi possível tirar dos favoritos. Tente de novo.')
    }
  },
)

export default router
