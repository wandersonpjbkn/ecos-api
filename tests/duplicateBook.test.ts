import express from 'express'
import type { NextFunction, Response } from 'express'
import { Types } from 'mongoose'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Book } from '@/models/Book.js'
import { Permission } from '@/models/Permission.js'
import bookRoutes from '@/routes/books.js'
import type { AuthRequest } from '@/types/index.ts'

const userId = new Types.ObjectId()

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
vi.mock('@/middleware/rateLimit.js', () => ({
  authRateLimit: (_req: unknown, _res: unknown, next: NextFunction) => next(),
  enrichmentRateLimit: (_req: unknown, _res: unknown, next: NextFunction) => next(),
}))

const machado = new Types.ObjectId()
const otherAuthor = new Types.ObjectId()
const existing = { _id: new Types.ObjectId(), titulo: 'Dom Casmurro', authors: [machado] }

const app = express().use(express.json()).use('/books', bookRoutes)

const send = (body: Record<string, unknown>) =>
  request(app)
    .post('/books')
    .send({
      titulo: 'Dom Casmurro',
      authors: [String(machado)],
      categoria: String(new Types.ObjectId()),
      midia: String(new Types.ObjectId()),
      ...body,
    })

const candidates = (books: unknown[]) =>
  vi
    .spyOn(Book, 'find')
    .mockReturnValue({ select: () => ({ lean: () => Promise.resolve(books) }) } as never)

beforeEach(() => {
  vi.spyOn(Permission, 'findOne').mockResolvedValue({ actions: ['read', 'create'] })
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => vi.restoreAllMocks())

describe('POST /books duplicate lock', () => {
  it('refuses the same title and authors with 409 and points to the book that exists', async () => {
    candidates([existing])
    const create = vi.spyOn(Book, 'create').mockResolvedValue({ toObject: () => existing } as never)

    const res = await send({ titulo: '  dom   CASMURRO ' })

    expect(res.status).toBe(409)
    expect(res.body).toEqual({
      error: 'O livro "Dom Casmurro" já está no catálogo.',
      book: { _id: String(existing._id), titulo: 'Dom Casmurro' },
    })
    expect(create).not.toHaveBeenCalled()
  })

  it('ignores accents when comparing titles', async () => {
    candidates([{ ...existing, titulo: 'Memórias Póstumas' }])
    vi.spyOn(Book, 'create').mockResolvedValue({ toObject: () => existing } as never)
    const res = await send({ titulo: 'memorias postumas' })
    expect(res.status).toBe(409)
  })

  it('looks only at books with exactly the same authors, in any order', async () => {
    const find = candidates([])
    vi.spyOn(Book, 'create').mockResolvedValue({
      toObject: () => ({ ...existing, _id: new Types.ObjectId() }),
    } as never)

    await send({ authors: [String(otherAuthor), String(machado)] })

    expect(find).toHaveBeenCalledWith({
      authors: { $all: [otherAuthor, machado], $size: 2 },
    })
  })

  it('creates the book when the title differs for the same authors', async () => {
    candidates([existing])
    const create = vi
      .spyOn(Book, 'create')
      .mockResolvedValue({ toObject: () => ({ ...existing, titulo: 'Quincas Borba' }) } as never)

    const res = await send({ titulo: 'Quincas Borba' })

    expect(res.status).toBe(201)
    expect(create).toHaveBeenCalledOnce()
  })

  it('tells apart titles written in other alphabets', async () => {
    candidates([{ ...existing, titulo: 'ノルウェイの森' }])
    vi.spyOn(Book, 'create').mockResolvedValue({
      toObject: () => ({ ...existing, titulo: '海辺のカフカ' }),
    } as never)

    const res = await send({ titulo: '海辺のカフカ' })

    expect(res.status).toBe(201)
  })

  it('still refuses the same title in another alphabet', async () => {
    candidates([{ ...existing, titulo: 'Война и мир' }])
    const res = await send({ titulo: '  война И МИР ' })
    expect(res.status).toBe(409)
  })

  it('never matches a title without letters or numbers', async () => {
    candidates([{ ...existing, titulo: '!!!' }])
    vi.spyOn(Book, 'create').mockResolvedValue({
      toObject: () => ({ ...existing, titulo: '???' }),
    } as never)

    const res = await send({ titulo: '???' })

    expect(res.status).toBe(201)
  })
})
