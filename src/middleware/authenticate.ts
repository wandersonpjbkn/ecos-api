import * as Sentry from '@sentry/node'
import type { Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import jwksClient from 'jwks-rsa'
import { MongoServerError } from 'mongodb'

import { User } from '@/models/User.js'
import type { AuthRequest, SupabaseJwtPayload } from '@/types/index.ts'
import { handleDataError } from '@/utils/httpErrors.js'
import { supabaseAccountExists } from '@/utils/supabaseAdmin.js'
import { recordVisit } from '@/utils/visit.js'

const client = jwksClient({
  jwksUri: `${process.env.SUPABASE_URL}/auth/v1/.well-known/jwks.json`,
  cache: true,
  cacheMaxEntries: 5,
  cacheMaxAge: 10 * 60 * 1000,
})

const getSigningKey = (kid: string): Promise<string> =>
  new Promise((resolve, reject) => {
    client.getSigningKey(kid, (err, key) => {
      if (err || !key) return reject(err ?? new Error('Chave não encontrada'))
      resolve(key.getPublicKey())
    })
  })

const recordVisitWithoutBlocking = async (
  ...args: Parameters<typeof recordVisit>
): Promise<void> => {
  try {
    await recordVisit(...args)
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) return
    console.error('[authenticate] Falha ao registrar a visita:', err)
    Sentry.captureException(err, { tags: { route: 'authenticate:visit' } })
  }
}

export const authenticate = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization

  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Entre na sua conta para continuar.' })
    return
  }

  const token = authHeader.slice(7)

  if (!process.env.SUPABASE_URL) {
    console.error('[authenticate] SUPABASE_URL não definida')
    res.status(500).json({ error: 'A plataforma está fora do ar agora. Tente daqui a pouco.' })
    return
  }

  let payload: SupabaseJwtPayload

  try {
    const decoded = jwt.decode(token, { complete: true })
    if (!decoded || typeof decoded === 'string') throw new Error('Token malformado')

    const kid = decoded.header.kid as string | undefined

    const publicKey = await getSigningKey(kid ?? '')

    payload = jwt.verify(token, publicKey, {
      algorithms: ['ES256'],
      audience: 'authenticated',
      issuer: `${process.env.SUPABASE_URL}/auth/v1`,
    }) as SupabaseJwtPayload
    if (!payload.email) throw new Error('Token sem e-mail')
  } catch (err) {
    console.error('[authenticate] Falha na verificação do token:', err)
    res.status(401).json({ error: 'Sua sessão venceu. Entre de novo.' })
    return
  }

  const email = payload.email!

  try {
    const now = new Date()
    let user = await User.findOneAndUpdate(
      { supabase_uid: payload.sub },
      { $set: { last_seen_at: now } },
      { new: false },
    )
    const previousSeenAt = user?.last_seen_at ?? null

    if (!user) {
      if (!(await supabaseAccountExists(payload.sub))) {
        res.status(401).json({ error: 'Sua sessão venceu. Entre de novo.' })
        return
      }

      const result = await User.findOneAndUpdate(
        { supabase_uid: payload.sub },
        {
          $set: { last_seen_at: now },
          $setOnInsert: { email, name: email.split('@')[0], role: 'viewer' },
        },
        {
          upsert: true,
          new: true,
          runValidators: true,
          setDefaultsOnInsert: true,
          includeResultMetadata: true,
        },
      )
      user = result.value!

      if (!result.lastErrorObject?.updatedExisting) {
        console.log(`[authenticate] Novo usuário criado: ${user.email} (viewer)`)
      }
    }

    if (user.status === 'suspended') {
      res.status(403).json({ error: 'Esta conta está suspensa.', code: 'account_suspended' })
      return
    }

    await recordVisitWithoutBlocking(user._id, previousSeenAt, now)

    req.user = {
      _id: user._id,
      supabase_uid: user.supabase_uid,
      email: user.email,
      name: user.name,
      role: user.role,
      hidden_midias: user.hidden_midias,
    }

    Sentry.setUser({
      id: String(user._id),
      email: user.email,
      username: user.name,
    })

    next()
  } catch (err) {
    console.error('[authenticate] Erro ao buscar usuário:', err)
    handleDataError(res, err, 'A plataforma está fora do ar agora. Tente daqui a pouco.')
  }
}
