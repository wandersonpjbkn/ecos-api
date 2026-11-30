import type { Response, NextFunction } from 'express'
import type { AuthRequest } from '@/types/index.ts'

const isString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const isObjectId = (v: unknown): boolean => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v)
const isOptionalString = (v: unknown): boolean =>
  v === undefined || v === null || typeof v === 'string'

// ── Books ─────────────────────────────────────────────────────────

type BookField = keyof typeof FIELD

const FIELD = {
  titulo: 'o título',
  authors: 'o autor',
  categoria: 'o gênero',
  midia: 'o formato',
  quem_nome: 'quem mencionou',
  quem_user_id: 'quem mencionou',
  subgeneros: 'os subgêneros',
  porque: 'o comentário',
  synopsis: 'a sinopse',
  isbn: 'o ISBN',
  isbn_source: 'a origem do ISBN',
  cover_url: 'a capa',
  cover_source: 'a origem da capa',
  publisher: 'a editora',
  page_count: 'o número de páginas',
  published_year: 'o ano',
} as const

const ALIAS: Record<string, BookField> = {
  description: 'synopsis',
  coverUrl: 'cover_url',
  coverSource: 'cover_source',
  pageCount: 'page_count',
  publishedYear: 'published_year',
}

const REQUIRED_TEXT: BookField[] = ['titulo']
const IDS: BookField[] = ['categoria', 'midia']
const isIdList = (v: unknown): v is unknown[] => Array.isArray(v) && v.every(isObjectId)
const OPTIONAL_TEXT: BookField[] = ['porque', 'synopsis', 'isbn', 'cover_url', 'publisher']
const POSITIVE_INT: BookField[] = ['page_count', 'published_year']

const ADMIN_FIELDS = [...Object.keys(FIELD), ...Object.keys(ALIAS)]
const MEMBER_FIELDS = Object.keys(FIELD).filter(
  (field) => !['quem_nome', 'quem_user_id', 'cover_source', 'isbn_source'].includes(field),
)

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const bookFieldsError = (
  body: Record<string, unknown>,
  allowed: readonly string[],
  required: readonly BookField[],
): string | null => {
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key))
  if (unknown.length > 0) {
    console.warn('[validate] book fields not allowed:', unknown.join(', '))
    return 'Não foi possível salvar o livro. Tente de novo.'
  }

  const value = (field: BookField) =>
    body[field] ?? body[Object.keys(ALIAS).find((alias) => ALIAS[alias] === field) ?? '']

  const filled = (field: BookField) => {
    if (field === 'authors') return value(field) !== undefined
    return IDS.includes(field) ? isObjectId(value(field)) : isString(value(field))
  }
  for (const field of required) {
    if (!filled(field)) return `Falta ${FIELD[field]}.`
  }
  for (const field of REQUIRED_TEXT) {
    if (value(field) !== undefined && !isString(value(field))) return `Falta ${FIELD[field]}.`
  }
  for (const field of IDS) {
    if (value(field) !== undefined && !isObjectId(value(field)))
      return `${capitalize(FIELD[field])} não é válido.`
  }
  const userId = body.quem_user_id
  if (userId !== undefined && userId !== null && userId !== '' && !isObjectId(userId))
    return 'Escolha alguém da lista.'
  if (!isOptionalString(body.quem_nome)) return 'Escolha alguém da lista.'
  const { authors, subgeneros: subgenres } = body
  if (authors !== undefined) {
    if (!isIdList(authors)) return 'Algum autor não é válido.'
    if (authors.length === 0) return 'Falta o autor.'
    if (new Set(authors).size !== authors.length) return 'O mesmo autor está duas vezes.'
  }
  if (subgenres !== undefined && !isIdList(subgenres)) return 'Algum subgênero não é válido.'
  for (const field of OPTIONAL_TEXT) {
    if (!isOptionalString(value(field))) return `${capitalize(FIELD[field])} precisa ser um texto.`
  }
  for (const field of POSITIVE_INT) {
    const number = value(field)
    if (
      number !== undefined &&
      number !== null &&
      !(Number.isInteger(number) && (number as number) > 0)
    ) {
      return `${capitalize(FIELD[field])} precisa ser um número inteiro maior que zero.`
    }
  }
  const source = value('cover_source')
  if (source !== undefined && !['manual', 'google', 'openlibrary'].includes(source as string)) {
    return 'A origem da capa não é válida.'
  }
  const isbnSource = value('isbn_source')
  if (isbnSource !== undefined && !['person', 'search'].includes(isbnSource as string)) {
    return 'A origem do ISBN não é válida.'
  }
  return null
}

const bookValidator =
  (allowed: readonly string[], required: readonly BookField[]) =>
  (req: AuthRequest, res: Response, next: NextFunction): void => {
    const error = bookFieldsError(req.body, allowed, required)
    if (error) {
      res.status(400).json({ error })
      return
    }
    next()
  }

export const validateCreateBook = bookValidator(ADMIN_FIELDS, [
  'titulo',
  'authors',
  'categoria',
  'midia',
])
export const validateReplaceBook = bookValidator(ADMIN_FIELDS, [
  'titulo',
  'authors',
  'categoria',
  'midia',
])
export const validateUpdateBook = bookValidator(ADMIN_FIELDS, [])
export const validateMemberUpdateBook = bookValidator(MEMBER_FIELDS, [])

// ── Users ─────────────────────────────────────────────────────────

export const validateUpdateRole = (req: AuthRequest, res: Response, next: NextFunction): void => {
  const { role } = req.body
  if (!['admin', 'editor', 'viewer'].includes(role)) {
    res.status(400).json({ error: 'Esse nível não existe.' })
    return
  }
  next()
}

export const validateUpdateStatus = (req: AuthRequest, res: Response, next: NextFunction): void => {
  const { status } = req.body
  if (!['active', 'suspended'].includes(status)) {
    res.status(400).json({ error: 'Essa opção de acesso não existe.' })
    return
  }
  next()
}

// ── Catalog entities ──────────────────────────────────────────────

export const validateCreateNamed = (req: AuthRequest, res: Response, next: NextFunction): void => {
  const { nome } = req.body
  if (!isString(nome)) {
    res.status(400).json({ error: 'Falta o nome.' })
    return
  }
  if (nome.trim().length > 60) {
    res.status(400).json({ error: 'O nome pode ter até 60 letras.' })
    return
  }
  next()
}
// ── Book search ─────────────────────────────────────────

export const validateBookSearch = (req: AuthRequest, res: Response, next: NextFunction): void => {
  const { title, author, isbn } = req.body ?? {}
  if (!isString(title) || !isString(author)) {
    res.status(400).json({ error: 'Preencha o título e o autor para buscar.' })
    return
  }
  if (
    title.length > 200 ||
    author.length > 200 ||
    (isbn !== undefined && !isOptionalString(isbn))
  ) {
    res.status(400).json({ error: 'Não foi possível buscar. Confira o título, o autor e o ISBN.' })
    return
  }
  if (typeof isbn === 'string' && isbn.trim() && !/^[\dXx\s-]{10,20}$/.test(isbn.trim())) {
    res.status(400).json({ error: 'O ISBN tem 10 ou 13 números.' })
    return
  }
  next()
}

export const validateFeatured = (req: AuthRequest, res: Response, next: NextFunction): void => {
  const keys = Object.keys(req.body ?? {})
  if (typeof req.body?.featured !== 'boolean' || keys.length !== 1) {
    res.status(400).json({ error: 'Não foi possível salvar o destaque. Tente de novo.' })
    return
  }
  next()
}

const CLUB_READING_FIELDS = ['month', 'rating']
const isMonth = (v: unknown): boolean => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v)
const isRating = (v: unknown): boolean =>
  v === undefined ||
  v === null ||
  (typeof v === 'number' && v >= 0.5 && v <= 5 && Number.isInteger(v * 2))

const isClubReading = (reading: unknown): boolean => {
  if (reading === null) return true
  if (typeof reading !== 'object' || Array.isArray(reading)) return false
  const fields = reading as Record<string, unknown>
  return (
    Object.keys(fields).every((key) => CLUB_READING_FIELDS.includes(key)) &&
    isMonth(fields.month) &&
    isRating(fields.rating)
  )
}

export const validateClubReading = (req: AuthRequest, res: Response, next: NextFunction): void => {
  const keys = Object.keys(req.body ?? {})
  if (keys.length !== 1 || !('clubReading' in req.body) || !isClubReading(req.body.clubReading)) {
    res.status(400).json({ error: 'Não foi possível salvar a leitura do encontro. Tente de novo.' })
    return
  }
  next()
}

// ── Params ────────────────────────────────────────────────────────

export const validateObjectId =
  (param: string) =>
  (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!isObjectId(req.params[param])) {
      res.status(400).json({ error: 'Esse endereço não existe.' })
      return
    }
    next()
  }
