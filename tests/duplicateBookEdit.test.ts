import express from 'express'
import type { NextFunction, Response } from 'express'
import { Types } from 'mongoose'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Book } from '@/models/Book.js'
import { Permission } from '@/models/Permission.js'
import bookRoutes from '@/routes/books.js'
import userRoutes from '@/routes/users.js'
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
vi.mock('@/middleware/rateLimit.js', () => {
  const pass = (_req: unknown, _res: unknown, next: NextFunction) => next()
  return { authRateLimit: pass, enrichmentRateLimit: pass, writeRateLimit: pass }
})

const machado = new Types.ObjectId()
const domCasmurro = { _id: new Types.ObjectId(), titulo: 'Dom Casmurro', authors: [machado] }

const editable = () => {
  const book = new Book({
    titulo: 'Quincas Borba',
    authors: [machado],
    categoria: new Types.ObjectId(),
    midia: new Types.ObjectId(),
    quem_user_id: userId,
    added_by: userId,
  })
  vi.spyOn(Book, 'findById').mockResolvedValue(book)
  const save = vi.spyOn(book, 'save').mockResolvedValue(book)
  return { book, save }
}

const candidates = (books: unknown[]) =>
  vi
    .spyOn(Book, 'find')
    .mockReturnValue({ select: () => ({ lean: () => Promise.resolve(books) }) } as never)

const app = express().use(express.json()).use('/books', bookRoutes).use('/users', userRoutes)

beforeEach(() => {
  vi.spyOn(Permission, 'findOne').mockResolvedValue({ actions: ['read', 'create', 'update'] })
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => vi.restoreAllMocks())

describe('duplicate lock on edits', () => {
  it('refuses a PATCH that turns a book into one already in the catalog', async () => {
    const { book, save } = editable()
    const find = candidates([domCasmurro])

    const res = await request(app).patch(`/books/${book._id}`).send({ titulo: 'dom casmurro' })

    expect(res.status).toBe(409)
    expect(res.body.book).toEqual({ _id: String(domCasmurro._id), titulo: 'Dom Casmurro' })
    expect(find).toHaveBeenCalledWith({
      _id: { $ne: book._id },
      authors: { $all: [machado], $size: 1 },
    })
    expect(save).not.toHaveBeenCalled()
  })

  it('refuses a PUT that does the same', async () => {
    const { book, save } = editable()
    candidates([domCasmurro])

    const res = await request(app)
      .put(`/books/${book._id}`)
      .send({
        titulo: 'Dom Casmurro',
        authors: [String(machado)],
        categoria: String(book.categoria),
        midia: String(book.midia),
      })

    expect(res.status).toBe(409)
    expect(save).not.toHaveBeenCalled()
  })

  it('refuses the owner edit that does the same', async () => {
    const { book, save } = editable()
    candidates([domCasmurro])

    const res = await request(app)
      .patch(`/users/me/books/${book._id}`)
      .send({ titulo: 'Dom Casmurro' })

    expect(res.status).toBe(409)
    expect(save).not.toHaveBeenCalled()
  })

  it('leaves edits that keep the title and authors alone', async () => {
    const { book, save } = editable()
    const find = candidates([domCasmurro])

    const res = await request(app)
      .patch(`/books/${book._id}`)
      .send({ titulo: 'quincas borba', authors: [String(machado)], porque: 'Releitura do clube.' })

    expect(res.status).toBe(200)
    expect(find).not.toHaveBeenCalled()
    expect(save).toHaveBeenCalledOnce()
  })
})
