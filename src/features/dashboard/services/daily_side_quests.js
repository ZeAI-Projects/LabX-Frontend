import { localStore } from '../../../services/storage/local_storage.js'

export const SIDE_QUEST_CHANGE_EVENT = 'labx:side-quest-change'
export const DAILY_SIDE_QUESTS = Object.freeze([
  Object.freeze({ id: 'learning-note', title: 'Capture one useful insight', description: 'Turn something you learned today into one practical takeaway.', prompt: 'What did you learn, and how could you use it?', placeholder: 'Today I learned… I could use this to…', reward: 5, duration: '2 min' }),
  Object.freeze({ id: 'customer-question', title: 'Ask a better customer question', description: 'Draft one open question that helps you understand a customer’s experience.', prompt: 'Write your question and what you hope to learn from the answer.', placeholder: 'Tell me about the last time… This would help me understand…', reward: 5, duration: '3 min' }),
  Object.freeze({ id: 'small-next-step', title: 'Plan one small next step', description: 'Choose a manageable action to move your idea forward.', prompt: 'What will you do next, and what will “done” look like?', placeholder: 'My next step is… I will know it is done when…', reward: 10, duration: '3 min' }),
])

const formatDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
const clean = (value) => typeof value === 'string' ? value.trim() : ''
const accountId = (user) => clean(user?.id)
const storageKey = (id) => `labx.side-quests.v1.${encodeURIComponent(id)}`
const MOCK_HISTORY = Object.freeze([
  Object.freeze({ daysAgo: 0, questIds: Object.freeze(['learning-note', 'customer-question']) }),
  Object.freeze({ daysAgo: 1, questIds: Object.freeze(['learning-note']) }),
  Object.freeze({ daysAgo: 2, questIds: Object.freeze(['customer-question', 'small-next-step']) }),
  Object.freeze({ daysAgo: 3, questIds: Object.freeze(['small-next-step']) }),
  Object.freeze({ daysAgo: 4, questIds: Object.freeze(['learning-note', 'small-next-step']) }),
  Object.freeze({ daysAgo: 5, questIds: Object.freeze(['customer-question']) }),
])
const broadcast = (userId) => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SIDE_QUEST_CHANGE_EVENT, { detail: { userId } }))
}

// Side quests have their own sample coin ledger. They never write roadmap,
// achievement, leaderboard, or LabX Points records.
export function createDailySideQuestStore({ storage = localStore, now = () => Date.now(), emit = broadcast } = {}) {
  function mockHistory() {
    const [year, month, day] = formatDay.format(now()).split('-').map(Number)
    const istDayStart = Date.UTC(year, month - 1, day) - 330 * 60_000
    return MOCK_HISTORY.flatMap(({ daysAgo, questIds }) => questIds.map((questId) => {
      const quest = DAILY_SIDE_QUESTS.find((item) => item.id === questId)
      const scheduledTime = istDayStart - daysAgo * 86_400_000 + 9 * 60 * 60_000
      const completedAt = new Date(Math.min(scheduledTime, now())).toISOString()
      return {
        completionDate: formatDay.format(Date.parse(completedAt)),
        questId,
        questName: quest.title,
        completedAt,
        coinsEarned: quest.reward,
        isSample: true,
      }
    }))
  }

  function ledgerFor(user) {
    const id = accountId(user)
    if (!id) return []
    const saved = storage.readJSON(storageKey(id), null)
    if (saved?.userId !== id || !Array.isArray(saved.ledger)) return []
    const seen = new Set()
    const ledger = []
    for (const entry of saved.ledger) {
      const quest = DAILY_SIDE_QUESTS.find((item) => item.id === entry?.questId)
      const key = `${entry?.day}:${entry?.questId}`
      const valid = /^\d{4}-\d{2}-\d{2}$/.test(entry?.day || '')
        && Boolean(quest)
        && clean(entry.work) && Number.isFinite(Date.parse(entry.completedAt)) && !seen.has(key)
      if (!valid) continue
      seen.add(key)
      ledger.push({
        day: entry.day,
        questId: entry.questId,
        questName: clean(entry.questName) || quest.title,
        work: clean(entry.work),
        completedAt: entry.completedAt,
        coinsEarned: entry.coinsEarned === quest.reward ? entry.coinsEarned : quest.reward,
      })
    }
    return ledger
  }

  function snapshot(user, ledger = ledgerFor(user)) {
    const day = formatDay.format(now())
    const today = ledger.filter((entry) => entry.day === day)
    const quests = DAILY_SIDE_QUESTS.map((quest) => {
      const completion = today.find((entry) => entry.questId === quest.id)
      return { ...quest, status: completion ? 'completed' : 'available', work: completion?.work || '', completedAt: completion?.completedAt || null }
    })
    const rewardFor = (entry) => DAILY_SIDE_QUESTS.find((quest) => quest.id === entry.questId).reward
    return {
      day,
      quests,
      totalCount: quests.length,
      completedCount: today.length,
      earnedCoins: ledger.reduce((total, entry) => total + rewardFor(entry), 0),
      todayCoins: today.reduce((total, entry) => total + rewardFor(entry), 0),
      availableCoins: quests.filter((quest) => quest.status === 'available').reduce((total, quest) => total + quest.reward, 0),
    }
  }

  return {
    read: (user) => snapshot(user),
    readHistory(user) {
      if (!accountId(user)) return []
      const history = ledgerFor(user)
        .map(({ day, questId, questName, completedAt, coinsEarned }) => ({ completionDate: day, questId, questName, completedAt, coinsEarned }))
      const completedDays = new Set(history.map((entry) => entry.completionDate))
      const sampleHistory = mockHistory().filter((entry) => !completedDays.has(entry.completionDate))
      return [...history, ...sampleHistory].sort((left, right) => Date.parse(right.completedAt) - Date.parse(left.completedAt))
    },
    complete(user, questId, work, expectedDay) {
      const id = accountId(user)
      if (!id) throw new Error('Sign in to complete a daily quest.')
      const quest = DAILY_SIDE_QUESTS.find((item) => item.id === questId)
      if (!quest) throw new Error('This daily quest is unavailable. Choose another quest.')
      const completedAt = new Date(now()).toISOString()
      const day = formatDay.format(Date.parse(completedAt))
      if (expectedDay !== day) throw new Error('A new day has started in IST. Review today’s quest, then try again. Your response is still here.')
      const ledger = ledgerFor(user)
      // Re-read before a claim, so repeated clicks and an already completed quest
      // in another tab cannot award a second reward.
      if (ledger.some((entry) => entry.day === day && entry.questId === quest.id)) return { ...snapshot(user, ledger), claimed: false }
      if (!clean(work)) {
        const error = new Error('Add your response before completing this quest.')
        error.field = 'work'
        throw error
      }
      const next = [...ledger, { day, questId: quest.id, questName: quest.title, work: clean(work), completedAt, coinsEarned: quest.reward }]
      // A reward is only shown after the entire completion and coin ledger are
      // saved together. Failed storage writes preserve the previous balance.
      storage.writeJSONStrict(storageKey(id), { version: 1, userId: id, ledger: next })
      emit(id)
      return { ...snapshot(user, next), claimed: true }
    },
  }
}

export const dailySideQuestStore = createDailySideQuestStore()
export const getSideQuestCoinTotal = (user) => dailySideQuestStore.read(user).earnedCoins
