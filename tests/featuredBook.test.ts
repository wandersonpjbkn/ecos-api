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

const storedBook = (featured: { by: Types.ObjectId; at: Date } | null) => {
  const doc: Record<string, unknown> = {
    _id: bookId,
    titulo: 'A hora da estrela',
    featured,
    save: vi.fn(async () => doc),
    toObject: () => ({ _id: bookId, titulo: 'A hora da estrela', featured: doc.featured }),
  }
  return doc
}

const query = (result: unknown) => {
  const chain: Record<string, unknown> = {}
  for (const step of ['populate', 'sort', 'select']) chain[step] = () => chain
  chain.lean = () => Promise.resolve(result)
  return chain as never
}

const allow = (actions: string[]) => vi.spyOn(Permission, 'findOne').mockResolvedValue({ actions })

describe('PATCH /books/:id/featured', () => {
  beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined))
  afterEach(() => vi.restoreAllMocks())

  it('marks the book with who marked it and when, and answers only that it is featured', async () => {
    allow(['update'])
    const book = storedBook(null)
    vi.spyOn(Book, 'findById').mockResolvedValue(book as never)

    const res = await request(buildApp())
      .patch(`/books/${bookId}/featured`)
      .send({ featured: true })

    expect(res.status).toBe(200)
    expect(Permission.findOne).toHaveBeenCalledWith({ role: 'editor', resource: 'featured' })
    expect(book.featured).toEqual({ by: userId, at: expect.any(Date) })
    expect(book.save).toHaveBeenCalled()
    expect(res.body.featured).toBe(true)
    expect(JSON.stringify(res.body)).not.toContain(String(userId))
  })

  it('unmarks the book', async () => {
    allow(['update'])
    const book = storedBook({ by: userId, at: new Date() })
    vi.spyOn(Book, 'findById').mockResolvedValue(book as never)

    const res = await request(buildApp())
      .patch(`/books/${bookId}/featured`)
      .send({ featured: false })

    expect(res.status).toBe(200)
    expect(book.featured).toBeNull()
    expect(res.body.featured).toBe(false)
  })

  it('refuses whoever lacks the featured permission, even with permission to edit books', async () => {
    allow([])
    const findById = vi.spyOn(Book, 'findById')

    const res = await request(buildApp())
      .patch(`/books/${bookId}/featured`)
      .send({ featured: true })

    expect(res.status).toBe(403)
    expect(findById).not.toHaveBeenCalled()
  })

  it('refuses a body that is not a yes or no', async () => {
    allow(['update'])
    const findById = vi.spyOn(Book, 'findById')

    const res = await request(buildApp())
      .patch(`/books/${bookId}/featured`)
      .send({ featured: 'yes', titulo: 'Outro' })

    expect(res.status).toBe(400)
    expect(findById).not.toHaveBeenCalled()
  })

  it('answers 404 when the book is gone', async () => {
    allow(['update'])
    vi.spyOn(Book, 'findById').mockResolvedValue(null)

    const res = await request(buildApp())
      .patch(`/books/${bookId}/featured`)
      .send({ featured: true })

    expect(res.status).toBe(404)
  })
})

describe('featured outside its own route', () => {
  afterEach(() => vi.restoreAllMocks())

  it('cannot be set through the regular book edit', async () => {
    allow(['update'])
    const findById = vi.spyOn(Book, 'findById')

    const res = await request(buildApp()).patch(`/books/${bookId}`).send({ featured: true })

    expect(res.status).toBe(400)
    expect(findById).not.toHaveBeenCalled()
  })

  it('reaches the public catalog as a yes or no, never as who marked it', async () => {
    vi.spyOn(Book, 'find').mockReturnValue(
      query([
        { _id: bookId, titulo: 'A hora da estrela', featured: { by: userId, at: new Date() } },
        { _id: new Types.ObjectId(), titulo: 'Circe', featured: null },
        { _id: new Types.ObjectId(), titulo: 'Berserk' },
      ]),
    )

    const res = await request(buildApp()).get('/books')

    expect(res.status).toBe(200)
    expect(res.body.map((book: { featured: boolean }) => book.featured)).toEqual([
      true,
      false,
      false,
    ])
    expect(JSON.stringify(res.body)).not.toContain(String(userId))
  })
})

describe('featured permission defaults', () => {
  it('lets Administrator and Editor mark, and nobody else', () => {
    const featured = DEFAULT_PERMISSIONS.filter(({ resource }) => resource === 'featured')

    expect(featured.map(({ role, actions }) => [role, [...actions]])).toEqual([
      ['admin', ['update']],
      ['editor', ['update']],
      ['viewer', []],
    ])
    expect(CONFIGURABLE.featured).toEqual(['update'])
  })
})
