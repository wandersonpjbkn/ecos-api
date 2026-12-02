import type { Response } from 'express'
import { Types } from 'mongoose'

import { Book } from '@/models/Book.js'
import { titleKey } from '@/utils/global.js'

type SameBook = { _id: Types.ObjectId; titulo: string }
type Identity = { titulo: string; authors: ReadonlyArray<string | Types.ObjectId> }

const authorSet = (authors: Identity['authors']) =>
  [...authors.map(String)].sort((a, b) => a.localeCompare(b)).join(',')

export const findSameBook = async (
  { titulo, authors }: Identity,
  except?: Types.ObjectId,
): Promise<SameBook | undefined> => {
  const key = titleKey(titulo)
  if (!key) return undefined
  const ids = authors.map((id) => new Types.ObjectId(String(id)))
  const sameAuthors = await Book.find({
    ...(except ? { _id: { $ne: except } } : {}),
    authors: { $all: ids, $size: ids.length },
  })
    .select('titulo')
    .lean()
  return sameAuthors.find((candidate) => titleKey(candidate.titulo) === key)
}

export const identityAfterEdit = (
  current: Identity,
  body: Record<string, unknown>,
): Identity | null => {
  const next: Identity = {
    titulo: typeof body.titulo === 'string' ? body.titulo : current.titulo,
    authors: Array.isArray(body.authors) ? (body.authors as string[]) : current.authors,
  }
  const changed =
    titleKey(next.titulo) !== titleKey(current.titulo) ||
    authorSet(next.authors) !== authorSet(current.authors)
  return changed ? next : null
}

export const refuseSameBook = (res: Response, existing: SameBook) => {
  res.status(409).json({
    error: `O livro "${existing.titulo}" já está no catálogo.`,
    book: { _id: String(existing._id), titulo: existing.titulo },
  })
}
