import * as Sentry from '@sentry/node'

import { Book } from '@/models/Book.js'
import { Favorite } from '@/models/Favorite.js'
import { ReadingStatus } from '@/models/ReadingStatus.js'
import { User } from '@/models/User.js'

type MarkCollection = {
  distinct: (field: 'user_id' | 'book_id') => PromiseLike<unknown[]>
  deleteMany: (filter: object) => PromiseLike<{ deletedCount?: number }>
}

const missing = (all: unknown[], present: unknown[]): unknown[] => {
  const kept = new Set(present.map(String))
  return all.filter((id) => !kept.has(String(id)))
}

const sweep = async (marks: MarkCollection, label: string): Promise<void> => {
  const [userIds, bookIds] = await Promise.all([
    marks.distinct('user_id'),
    marks.distinct('book_id'),
  ])
  const [users, books] = await Promise.all([
    User.distinct('_id', { _id: { $in: userIds } }),
    Book.distinct('_id', { _id: { $in: bookIds } }),
  ])
  const goneUsers = missing(userIds, users)
  const goneBooks = missing(bookIds, books)
  if (!goneUsers.length && !goneBooks.length) return

  const { deletedCount } = await marks.deleteMany({
    $or: [{ user_id: { $in: goneUsers } }, { book_id: { $in: goneBooks } }],
  })
  console.log(`✅ ${deletedCount ?? 0} ${label} sem pessoa ou sem livro removido(s)`)
}

export const removeOrphanMarks = async (): Promise<void> => {
  try {
    const [people, catalog] = await Promise.all([
      User.estimatedDocumentCount(),
      Book.estimatedDocumentCount(),
    ])
    if (!people || !catalog) {
      console.warn('⚠️ Limpeza de marcas órfãs pulada: coleção de pessoas ou de livros vazia')
      return
    }
    await sweep(ReadingStatus, 'marca(s) de leitura')
    await sweep(Favorite, 'favorito(s)')
  } catch (err) {
    console.error('❌ Erro ao limpar marcas órfãs:', err)
    Sentry.captureException(err, { tags: { boot: 'migrate-orphan-readings' } })
  }
}
