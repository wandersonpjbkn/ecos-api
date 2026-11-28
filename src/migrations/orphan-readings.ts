import * as Sentry from '@sentry/node'

import { Book } from '@/models/Book.js'
import { ReadingStatus } from '@/models/ReadingStatus.js'
import { User } from '@/models/User.js'

const missing = (all: unknown[], present: unknown[]): unknown[] => {
  const kept = new Set(present.map(String))
  return all.filter((id) => !kept.has(String(id)))
}

export const removeOrphanReadings = async (): Promise<void> => {
  try {
    const [userIds, bookIds] = await Promise.all([
      ReadingStatus.distinct('user_id'),
      ReadingStatus.distinct('book_id'),
    ])
    const [users, books] = await Promise.all([
      User.distinct('_id', { _id: { $in: userIds } }),
      Book.distinct('_id', { _id: { $in: bookIds } }),
    ])
    const goneUsers = missing(userIds, users)
    const goneBooks = missing(bookIds, books)
    if (!goneUsers.length && !goneBooks.length) return

    const { deletedCount } = await ReadingStatus.deleteMany({
      $or: [{ user_id: { $in: goneUsers } }, { book_id: { $in: goneBooks } }],
    })
    console.log(`✅ ${deletedCount} marca(s) de leitura sem pessoa ou sem livro removidas`)
  } catch (err) {
    console.error('❌ Erro ao limpar marcas de leitura órfãs:', err)
    Sentry.captureException(err, { tags: { boot: 'migrate-orphan-readings' } })
  }
}
