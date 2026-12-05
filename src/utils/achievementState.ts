import type { Types } from 'mongoose'

import { Autor } from '@/models/Autor.js'
import { Book } from '@/models/Book.js'
import { ClaimHistory } from '@/models/ClaimHistory.js'
import { ReadingStatus } from '@/models/ReadingStatus.js'
import { User } from '@/models/User.js'
import { UserAchievement } from '@/models/UserAchievement.js'
import { UserVisit } from '@/models/UserVisit.js'
import type {
  AchievementRecord,
  AchievementState,
  ClaimFact,
  EditFact,
  MentionFact,
  VisitFact,
} from '@/utils/achievementRules.js'

interface StoredRecord extends AchievementRecord {
  key: string
}

interface MentionedBook {
  _id: Types.ObjectId
  categoria: Types.ObjectId
  authors: Types.ObjectId[]
  porque?: string
  page_count?: number
  published_year?: number
}

interface EditedBook {
  _id: Types.ObjectId
  edit_history: { field: string; previous_value?: string; edited_by: Types.ObjectId }[]
}

interface StoredClaim {
  action: ClaimFact['action']
  claim_name?: string
  previous_claim_names?: string[]
  affected_books: number
}

const toMention = (book: MentionedBook): MentionFact => ({
  category: String(book.categoria),
  authors: book.authors.map(String),
  reason: Boolean(book.porque?.trim()),
  pages: book.page_count ?? null,
  year: book.published_year ?? null,
})

const toEdits = (books: EditedBook[], userId: Types.ObjectId): EditFact[] =>
  books.flatMap((book) =>
    book.edit_history
      .filter(({ edited_by }) => String(edited_by) === String(userId))
      .map(({ field, previous_value }) => ({
        book: String(book._id),
        field,
        filledEmpty: !previous_value,
      })),
  )

const toClaim = (claim: StoredClaim): ClaimFact => ({
  action: claim.action,
  name: claim.claim_name ?? null,
  previousNames: claim.previous_claim_names ?? [],
  affected: claim.affected_books,
})

const loadOwnFacts = (userId: Types.ObjectId) =>
  Promise.all([
    User.findById(userId).select('created_at').lean(),
    UserVisit.find({ user_id: userId })
      .select('day night dawn days_since_previous -_id')
      .lean<VisitFact[]>(),
    UserAchievement.find({ user_id: userId })
      .select('key unlocked_at count progress -_id')
      .lean<StoredRecord[]>(),
    UserAchievement.findOne({ unlocked_at: { $ne: null } })
      .sort({ unlocked_at: 1 })
      .select('unlocked_at -_id')
      .lean(),
    Book.find({ quem_user_id: userId })
      .select('categoria authors porque page_count published_year')
      .lean<MentionedBook[]>(),
    Book.find({ 'edit_history.edited_by': userId }).select('edit_history').lean<EditedBook[]>(),
    ClaimHistory.find({ user_id: userId })
      .sort({ performed_at: 1 })
      .select('action claim_name previous_claim_names affected_books -_id')
      .lean<StoredClaim[]>(),
    Book.countDocuments({ added_by: userId, quem_user_id: { $ne: userId } }),
    Autor.countDocuments({ created_by: userId }),
    ReadingStatus.distinct('book_id', { user_id: userId, status: 'lido' }),
  ])

const loadSharedFacts = async (
  userId: Types.ObjectId,
  mentioned: MentionedBook[],
  readBookIds: unknown[],
) => {
  const mentionedIds = mentioned.map(({ _id }) => _id)
  const myAuthors = [...new Set(mentioned.flatMap(({ authors }) => authors.map(String)))]

  const [firsts, othersAuthors, readers, readFromOthers] = await Promise.all([
    Book.aggregate<{ _id: Types.ObjectId; first: Types.ObjectId | null }>([
      { $sort: { added_at: 1, _id: 1 } },
      { $group: { _id: '$categoria', first: { $first: '$quem_user_id' } } },
    ]),
    Book.distinct('authors', { authors: { $in: myAuthors }, quem_user_id: { $ne: userId } }),
    ReadingStatus.distinct('user_id', {
      book_id: { $in: mentionedIds },
      status: 'lido',
      user_id: { $ne: userId },
    }),
    Book.countDocuments({ _id: { $in: readBookIds }, quem_user_id: { $ne: userId } }),
  ])

  const othersSet = new Set(othersAuthors.map(String))

  return {
    firstInCategories: firsts.filter(({ first }) => String(first) === String(userId)).length,
    sharedAuthors: myAuthors.filter((author) => othersSet.has(author)).length,
    readersOfMine: readers.length,
    readMentionedByOthers: readFromOthers,
  }
}

export const loadAchievementState = async (
  userId: Types.ObjectId,
  now: Date,
): Promise<AchievementState | null> => {
  const [
    user,
    visits,
    records,
    first,
    mentioned,
    edited,
    claims,
    addedForOthers,
    authorsCreated,
    readBookIds,
  ] = await loadOwnFacts(userId)
  if (!user) return null

  return {
    now,
    userId,
    createdAt: user.created_at,
    visits,
    records: new Map(records.map(({ key, ...record }) => [key, record])),
    clubStart: first?.unlocked_at ?? null,
    mentions: mentioned.map(toMention),
    addedForOthers,
    edits: toEdits(edited, userId),
    claims: claims.map(toClaim),
    authorsCreated,
    ...(await loadSharedFacts(userId, mentioned, readBookIds)),
  }
}
