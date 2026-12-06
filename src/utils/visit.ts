import type { Types } from 'mongoose'

import { UserVisit } from '@/models/UserVisit.js'

const DAY_MS = 24 * 60 * 60 * 1000

const clockFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
})

export interface ClubClock {
  day: string
  hour: number
}

export const clubClock = (date: Date): ClubClock => {
  const parts = Object.fromEntries(
    clockFormat.formatToParts(date).map(({ type, value }) => [type, value]),
  )
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) }
}

export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS)

export const recordVisit = async (
  userId: Types.ObjectId,
  previousSeenAt: Date | null,
  now: Date,
): Promise<void> => {
  const current = clubClock(now)
  const previous = previousSeenAt ? clubClock(previousSeenAt) : null
  const night = current.hour < 4
  const dawn = current.hour >= 5 && current.hour < 7

  const sameDay = previous?.day === current.day
  if (sameDay && !night && !dawn) return

  const flags = { ...(night && { night: true }), ...(dawn && { dawn: true }) }

  if (sameDay) {
    await UserVisit.updateOne(
      { user_id: userId, day: current.day },
      { $set: flags },
      { upsert: false },
    )
    return
  }

  await UserVisit.updateOne(
    { user_id: userId, day: current.day },
    {
      $setOnInsert: {
        days_since_previous: previous ? daysBetween(previous.day, current.day) : null,
      },
      ...(Object.keys(flags).length > 0 && { $set: flags }),
    },
    { upsert: true },
  )
}
