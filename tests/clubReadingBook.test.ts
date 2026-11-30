import express from 'express'
import type { NextFunction, Response } from 'express'
import { Types } from 'mongoose'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CONFIGURABLE, DEFAULT_PERMISSIONS } from '@/constants/index.js'
import { Book } from '@/models/Book.js'
import { Permission } from '@/models/Permission.js'
import bookRoutes from '@/routes/books.js'
import type { AuthRequest } from '@/types/index.ts'

const userId = new Types.ObjectId()
const bookId = new Types.ObjectId()

vi.mock('@/middleware/authenticate.js', () => ({
  authenticate: (req: AuthRequest, _res: Response, next: NextFunction) => {
    req.user = {
      _id: userId,
      supabase_uid: 'uid',
      email: 'editor@ecos.test',
      name: 'Editor',
      role: 'editor',
    }
    next()
  },
}))

const buildApp = () => {
  const app = express()
  app.use(express.json())
  app.use('/books', bookRoutes)
  return app
}

type ClubReading = { month: string; rating: number | null } | null

const storedBook = (clubReading: ClubReading) => {
  const doc: Record<string, unknown> = {
    _id: bookId,
    titulo: 'Circe',
    clubReading,
    save: vi.fn(async () => doc),
    toObject: () => ({ _id: bookId, titulo: 'Circe', clubReading: doc.clubReading }),
  }
  return doc
}

const query = (result: unknown) => {
  const chain: Record<string, unknown> = {}
  for (const step of ['populate', 'sort', 'select']) chain[step] = () => chain
  chain.lean = () => Promise.resolve(result)
  return chain as never
}

const allowOnly = (resource: string, actions: string[]) =>
  vi
    .spyOn(Permission, 'findOne')
    .mockImplementation(((filter: { resource: string }) =>
      Promise.resolve({ actions: filter.resource === resource ? actions : [] })) as never)

const patch = (body: unknown) =>
  request(buildApp())
    .patch(`/books/${bookId}/club-reading`)
    .send(body as object)

describe('PATCH /books/:id/club-reading', () => {
  beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined))
  afterEach(() => vi.restoreAllMocks())

  it('marks the book with the month and the club rating', async () => {
    allowOnly('clubReading', ['update'])
    const book = storedBook(null)
    vi.spyOn(Book, 'findById').mockResolvedValue(book as never)

    const res = await patch({ clubReading: { month: '2026-03', rating: 4.5 } })

    expect(res.status).toBe(200)
    expect(Permission.findOne).toHaveBeenCalledWith({ role: 'editor', resource: 'clubReading' })
    expect(book.clubReading).toEqual({ month: '2026-03', rating: 4.5 })
    expect(book.save).toHaveBeenCalled()
    expect(res.body.clubReading).toEqual({ month: '2026-03', rating: 4.5 })
  })

  it('marks the book without a rating yet', async () => {
    allowOnly('clubReading', ['update'])
    const book = storedBook(null)
    vi.spyOn(Book, 'findById').mockResolvedValue(book as never)

    const res = await patch({ clubReading: { month: '2027-01' } })

    expect(res.status).toBe(200)
    expect(book.clubReading).toEqual({ month: '2027-01', rating: null })
    expect(res.body.clubReading).toEqual({ month: '2027-01', rating: null })
  })

  it('unmarks the book', async () => {
    allowOnly('clubReading', ['update'])
    const book = storedBook({ month: '2026-03', rating: 4 })
    vi.spyOn(Book, 'findById').mockResolvedValue(book as never)

    const res = await patch({ clubReading: null })

    expect(res.status).toBe(200)
    expect(book.clubReading).toBeNull()
    expect(res.body.clubReading).toBeNull()
  })

  it('refuses whoever lacks the club reading permission, even with the highlight one', async () => {
    allowOnly('featured', ['update'])
    const findById = vi.spyOn(Book, 'findById')

    const res = await patch({ clubReading: { month: '2026-03', rating: 4 } })

    expect(res.status).toBe(403)
    expect(findById).not.toHaveBeenCalled()
  })

  it.each([
    ['month out of range', { clubReading: { month: '2026-13', rating: 4 } }],
    ['month in another format', { clubReading: { month: '03/2026', rating: 4 } }],
    ['month missing', { clubReading: { rating: 4 } }],
    ['rating zero', { clubReading: { month: '2026-03', rating: 0 } }],
    ['rating above five', { clubReading: { month: '2026-03', rating: 5.5 } }],
    ['rating off the half steps', { clubReading: { month: '2026-03', rating: 4.3 } }],
    ['rating as text', { clubReading: { month: '2026-03', rating: '4' } }],
    ['extra field in the reading', { clubReading: { month: '2026-03', rating: 4, by: 'x' } }],
    ['extra field in the body', { clubReading: { month: '2026-03', rating: 4 }, titulo: 'Outro' }],
    ['reading as a yes or no', { clubReading: true }],
    ['empty body', {}],
  ])('refuses %s', async (_case, body) => {
    allowOnly('clubReading', ['update'])
    const findById = vi.spyOn(Book, 'findById')

    const res = await patch(body)

    expect(res.status).toBe(400)
    expect(findById).not.toHaveBeenCalled()
  })

  it('answers 404 when the book is gone', async () => {
    allowOnly('clubReading', ['update'])
    vi.spyOn(Book, 'findById').mockResolvedValue(null)

    const res = await patch({ clubReading: { month: '2026-03', rating: 4 } })

    expect(res.status).toBe(404)
  })
})

describe('club reading outside its own route', () => {
  afterEach(() => vi.restoreAllMocks())

  it('cannot be set through the regular book edit', async () => {
    allowOnly('books', ['update'])
    const findById = vi.spyOn(Book, 'findById')

    const res = await request(buildApp())
      .patch(`/books/${bookId}`)
      .send({ clubReading: { month: '2026-03', rating: 4 } })

    expect(res.status).toBe(400)
    expect(findById).not.toHaveBeenCalled()
  })

  it('cannot be set when adding a book', async () => {
    allowOnly('books', ['create'])
    const create = vi.spyOn(Book, 'create')

    const res = await request(buildApp())
      .post('/books')
      .send({
        titulo: 'Circe',
        authors: ['Madeline Miller'],
        categoria: String(new Types.ObjectId()),
        midia: String(new Types.ObjectId()),
        clubReading: { month: '2026-03', rating: 4 },
      })

    expect(res.status).toBe(400)
    expect(create).not.toHaveBeenCalled()
  })

  it('reaches the public catalog with only the month and the rating', async () => {
    vi.spyOn(Book, 'find').mockReturnValue(
      query([
        { _id: bookId, titulo: 'Circe', clubReading: { month: '2026-03', rating: 4.5, note: 'x' } },
        { _id: new Types.ObjectId(), titulo: 'Berserk', clubReading: null },
        { _id: new Types.ObjectId(), titulo: 'Dom Casmurro' },
      ]),
    )

    const res = await request(buildApp()).get('/books')

    expect(res.status).toBe(200)
    expect(res.body.map((book: { clubReading: ClubReading }) => book.clubReading)).toEqual([
      { month: '2026-03', rating: 4.5 },
      null,
      null,
    ])
  })
})

describe('club reading permission defaults', () => {
  it('lets Administrator and Editor mark, and nobody else', () => {
    const clubReading = DEFAULT_PERMISSIONS.filter(({ resource }) => resource === 'clubReading')

    expect(clubReading.map(({ role, actions }) => [role, [...actions]])).toEqual([
      ['admin', ['update']],
      ['editor', ['update']],
      ['viewer', []],
    ])
    expect(CONFIGURABLE.clubReading).toEqual(['update'])
  })
})
