import { Router } from 'express'
import type { Response } from 'express'
import { isValidObjectId } from 'mongoose'

import { MEDALS } from '@/constants/achievements.js'
import { authRateLimit, writeRateLimit } from '@/middleware/rateLimit.js'
import { Book } from '@/models/Book.js'
import { UserAchievement } from '@/models/UserAchievement.js'
import type { AuthRequest } from '@/types/index.ts'
import { runEvaluation } from '@/utils/achievementEvaluator.js'
import { recordScreenUse, screenAchievement, screenUseOf } from '@/utils/achievementScreen.js'
import { presentAchievements, presentPlans } from '@/utils/achievementView.js'
import { handleDataError } from '@/utils/httpErrors.js'

const MEDAL_KEYS = new Set(MEDALS.map(({ key }) => key))

const medalKeysOf = (body: unknown): string[] | null => {
  const keys: unknown = (body as { keys?: unknown } | undefined)?.keys
  if (
    !Array.isArray(keys) ||
    keys.length === 0 ||
    keys.length > MEDAL_KEYS.size ||
    keys.some((key) => typeof key !== 'string' || !MEDAL_KEYS.has(key))
  ) {
    return null
  }
  return keys as string[]
}

const router = Router()

// ── GET /users/me/achievements ───────────────────────────────────
router.get('/', authRateLimit, async (req: AuthRequest, res: Response) => {
  try {
    const evaluation = await runEvaluation(req.user!._id, new Date())
    if (!evaluation) {
      res.status(404).json({ error: 'Não achamos essa pessoa.' })
      return
    }

    res.json(presentAchievements(evaluation.state))
  } catch (err) {
    console.error('[GET /users/me/achievements]', err)
    handleDataError(res, err, 'Não foi possível abrir suas conquistas. Tente de novo.')
  }
})

// ── PATCH /users/me/achievements/seen ────────────────────────────
router.patch('/seen', authRateLimit, writeRateLimit, async (req: AuthRequest, res: Response) => {
  try {
    const keys = medalKeysOf(req.body)
    if (!keys) {
      res.status(400).json({ error: 'Não foi possível salvar. Tente de novo.' })
      return
    }

    const now = new Date()
    const mine = { user_id: req.user!._id, key: { $in: keys }, unlocked_at: { $ne: null } }
    await UserAchievement.updateMany(
      { ...mine, announced_at: null },
      { $set: { announced_at: now } },
    )
    const result = await UserAchievement.updateMany(
      { ...mine, seen_at: null },
      { $set: { seen_at: now } },
    )

    res.json({ seen: result.modifiedCount })
  } catch (err) {
    console.error('[PATCH /users/me/achievements/seen]', err)
    handleDataError(res, err, 'Não foi possível salvar. Tente de novo.')
  }
})

// ── PATCH /users/me/achievements/announced ───────────────────────
router.patch(
  '/announced',
  authRateLimit,
  writeRateLimit,
  async (req: AuthRequest, res: Response) => {
    try {
      const keys = medalKeysOf(req.body)
      if (!keys) {
        res.status(400).json({ error: 'Não foi possível salvar. Tente de novo.' })
        return
      }

      const result = await UserAchievement.updateMany(
        {
          user_id: req.user!._id,
          key: { $in: keys },
          unlocked_at: { $ne: null },
          announced_at: null,
        },
        { $set: { announced_at: new Date() } },
      )

      res.json({ announced: result.modifiedCount })
    } catch (err) {
      console.error('[PATCH /users/me/achievements/announced]', err)
      handleDataError(res, err, 'Não foi possível salvar. Tente de novo.')
    }
  },
)

// ── POST /users/me/achievements/:key ─────────────────────────────
router.post('/:key', authRateLimit, writeRateLimit, async (req: AuthRequest, res: Response) => {
  try {
    const achievement = screenAchievement(String(req.params.key))
    if (!achievement) {
      res.status(404).json({ error: 'Não achamos essa conquista.' })
      return
    }

    let ref: string | null = null
    if (screenUseOf(achievement) === 'book') {
      const bookId: unknown = req.body?.ref
      if (typeof bookId !== 'string' || !isValidObjectId(bookId)) {
        res.status(400).json({ error: 'Não foi possível salvar. Tente de novo.' })
        return
      }
      if (!(await Book.exists({ _id: bookId }))) {
        res.status(404).json({ error: 'Não achamos esse livro. Ele pode ter saído do catálogo.' })
        return
      }
      ref = bookId
    }

    const now = new Date()
    const earned = await recordScreenUse(req.user!._id, achievement, ref, now)
    if (earned.length === 0) {
      res.json({ earned })
      return
    }

    const evaluation = await runEvaluation(req.user!._id, now)
    const followers = evaluation ? presentPlans(evaluation.state, evaluation.earned) : []

    res.json({ earned: [...earned, ...followers] })
  } catch (err) {
    console.error('[POST /users/me/achievements/:key]', err)
    handleDataError(res, err, 'Não foi possível salvar. Tente de novo.')
  }
})

export default router
