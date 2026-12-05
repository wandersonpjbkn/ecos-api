import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { ACHIEVEMENTS, FAMILY_NAMES, MEDALS, type Difficulty } from '@/constants/achievements.js'

const taxonomy = JSON.parse(
  readFileSync(new URL('./fixtures/taxonomy.json', import.meta.url), 'utf8'),
) as Record<'categorias' | 'midias' | 'subgeneros', string[]>

const ORDER: Record<Difficulty, number> = { copper: 0, silver: 1, gold: 2 }

const keysWhere = (pick: (key: (typeof ACHIEVEMENTS)[number]) => boolean) =>
  ACHIEVEMENTS.filter(pick)
    .map(({ key }) => key)
    .sort((a, b) => a.localeCompare(b))

const sorted = (keys: string[]) => [...keys].sort((a, b) => a.localeCompare(b))

describe('achievement definitions match the approved catalogue', () => {
  it('has 90 achievements and 112 medals: 53 copper, 38 silver, 21 gold', () => {
    const byColor = (difficulty: Difficulty) =>
      MEDALS.filter((medal) => medal.difficulty === difficulty).length

    expect(ACHIEVEMENTS).toHaveLength(90)
    expect(MEDALS).toHaveLength(112)
    expect([byColor('copper'), byColor('silver'), byColor('gold')]).toEqual([53, 38, 21])
  })

  it('hides only the ten where the surprise is the point', () => {
    expect(keysWhere((achievement) => achievement.hidden)).toEqual(
      sorted([
        'lost_page',
        'empty_search',
        'logo_taps',
        'founding_date',
        'indecisive',
        'reread',
        'ghost',
        'monday_echo',
        'halloween',
        'friday13',
      ]),
    )
  })

  it('marks as screen triggers only what the browser alone can see', () => {
    expect(keysWhere((achievement) => achievement.screen)).toEqual(
      sorted([
        'lost_page',
        'empty_search',
        'logo_taps',
        'founding_date',
        'indecisive',
        'ghost',
        'monday_echo',
        'your_echo',
        'home_screen',
        'offline',
        'patience',
        'to_the_end',
        'club_messenger',
        'digger',
        'other_order',
        'found',
        'echo_ear',
        'where_to_find',
      ]),
    )
  })

  it('names every medal after its achievement and color, once', () => {
    const achievementKeys = ACHIEVEMENTS.map(({ key }) => key)
    const medalKeys = MEDALS.map(({ key }) => key)

    expect(new Set(achievementKeys).size).toBe(achievementKeys.length)
    expect(new Set(medalKeys).size).toBe(medalKeys.length)
    for (const achievement of ACHIEVEMENTS)
      for (const medal of achievement.medals)
        expect(medal.key).toBe(`${achievement.key}_${medal.difficulty}`)
  })

  it('climbs in color and in effort along each series', () => {
    for (const { medals } of ACHIEVEMENTS)
      for (let step = 1; step < medals.length; step++) {
        const before = medals[step - 1]!
        const after = medals[step]!
        expect(ORDER[after.difficulty]).toBeGreaterThan(ORDER[before.difficulty])
        expect(after.threshold).toBeGreaterThan(before.threshold)
      }
  })

  it('asks for all ten hidden ones at Detective gold', () => {
    const detective = ACHIEVEMENTS.find(({ key }) => key === 'detective')
    const hidden = ACHIEVEMENTS.filter((achievement) => achievement.hidden).length

    expect(detective?.medals.map(({ threshold }) => threshold)).toEqual([5, hidden])
  })

  it('keeps the ones that can no longer be won in the Legacy family, at the end', () => {
    expect(keysWhere(({ family }) => family === 'legacy')).toEqual(
      sorted(['jurassic', 'pioneer', 'club_first']),
    )
    expect(ACHIEVEMENTS.slice(-3).map(({ family }) => family)).toEqual([
      'legacy',
      'legacy',
      'legacy',
    ])
    expect(FAMILY_NAMES.legacy).toBe('Legado')
  })

  it('hides the progress only where a bar would mislead', () => {
    expect(keysWhere(({ hidesProgress }) => hidesProgress)).toEqual(
      sorted(['welcome_back', 'collector']),
    )
  })

  it('describes Collector in medals, the unit it counts', () => {
    const collector = ACHIEVEMENTS.find(({ key }) => key === 'collector')

    for (const { description } of collector?.medals ?? []) {
      expect(description).toContain('medalhas')
      expect(description).not.toContain('conquistas')
    }
  })

  it('gives every achievement and medal a name, a family and a description', () => {
    for (const achievement of ACHIEVEMENTS) {
      expect(achievement.name.trim()).not.toBe('')
      expect(FAMILY_NAMES[achievement.family]?.trim()).toBeTruthy()
      for (const medal of achievement.medals) expect(medal.description.trim()).not.toBe('')
    }
  })
})

describe('content achievements count only what they list', () => {
  const listed = (field: 'categorias' | 'midias' | 'subgeneros') =>
    ACHIEVEMENTS.flatMap(({ content }) => content?.[field] ?? [])

  it('lists only slugs that exist in the catalogue taxonomy', () => {
    for (const field of ['categorias', 'midias', 'subgeneros'] as const)
      for (const slug of listed(field)) expect(taxonomy[field]).toContain(slug)
  })

  it('lists content for each achievement that is about a kind of book', () => {
    const withContent = keysWhere(({ content }) => Boolean(content))

    expect(withContent).toEqual(
      sorted([
        'fear_collector',
        'pantheon',
        'book_about_books',
        'three_media',
        'world_tour',
        'bitten',
        'rhyme',
        'halloween',
      ]),
    )
  })

  it('never turns a sensitive subject into an achievement', () => {
    const sensitive = [
      'suicidio',
      'luto',
      'saude-mental',
      '18',
      'hot',
      'identidade-de-genero',
      'lgbtqia',
    ]

    for (const slug of listed('subgeneros')) expect(sensitive).not.toContain(slug)
  })
})
