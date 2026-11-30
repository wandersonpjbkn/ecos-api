const PUBLIC_FIELDS = [
  '_id',
  'titulo',
  'authors',
  'categoria',
  'midia',
  'subgeneros',
  'quem_nome',
  'quem_user_id',
  'porque',
  'isbn',
  'publisher',
  'cover_url',
  'synopsis',
  'page_count',
  'published_year',
  'added_at',
] as const

const publicClubReading = (reading: unknown) => {
  if (!reading || typeof reading !== 'object') return null
  const { month, rating } = reading as { month?: unknown; rating?: unknown }
  return { month, rating: rating ?? null }
}

export const publicBook = (book: object) => ({
  ...Object.fromEntries(
    PUBLIC_FIELDS.filter((field) => field in book).map((field) => [
      field,
      (book as Record<string, unknown>)[field],
    ]),
  ),
  featured: Boolean((book as { featured?: unknown }).featured),
  clubReading: publicClubReading((book as { clubReading?: unknown }).clubReading),
})
