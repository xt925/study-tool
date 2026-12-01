import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { levelFromStars, mergeProgress, normalizePet } from '@study/core'
import Fastify from 'fastify'

import { genSalt, genToken, hashPassword, verifyPassword } from './auth.js'
import { SPEECH_QUOTA, quotaDay } from './config.js'
import { db, now } from './db.js'
import type {
  ParentNoteRow,
  ProgressRow,
  TokenRow,
  UserRow,
} from './db.js'
import { readSoeCredentials, signSoeUrl, type SoeEvalMode } from './soe.js'
import { buildWeekReport } from './report.js'

// 本地开发：存在 .env 就加载（Node 内置，无需 dotenv）；线上走环境变量。
// 依次尝试 monorepo 根目录和 apps/server 下的 .env，兼容不同 pm2 工作目录
for (const envPath of [
  join(process.cwd(), '.env'),
  join(dirname(fileURLToPath(import.meta.url)), '..', '.env'),
]) {
  try {
    process.loadEnvFile(envPath)
    break
  } catch {
    // 该路径没有 .env，试下一个
  }
}

type ProgressState = Parameters<typeof mergeProgress>[0]

const PORT = Number(process.env.PORT ?? 3000)
const HOST = process.env.HOST ?? '127.0.0.1'
const app = Fastify({ logger: true })

/** 兜底 normalize，避免脏数据导致 mergeProgress 崩溃 */
function normalizeProgress(raw: unknown): ProgressState {
  const p = (raw ?? {}) as Partial<ProgressState>
  return {
    version: typeof p.version === 'number' ? p.version : 1,
    deviceId: typeof p.deviceId === 'string' ? p.deviceId : 'server',
    dirty: false,
    stars: typeof p.stars === 'number' ? p.stars : 0,
    spentStars: typeof p.spentStars === 'number' ? p.spentStars : 0,
    pet: normalizePet(p.pet),
    ownedPets: Array.isArray(p.ownedPets) ? p.ownedPets : [],
    ownedOutfits: Array.isArray(p.ownedOutfits) ? p.ownedOutfits : [],
    equippedOutfits:
      p.equippedOutfits &&
      typeof p.equippedOutfits === 'object' &&
      !Array.isArray(p.equippedOutfits)
        ? p.equippedOutfits
        : {},
    learnedWords: Array.isArray(p.learnedWords) ? p.learnedWords : [],
    completedUnits: Array.isArray(p.completedUnits) ? p.completedUnits : [],
    speechScores: Array.isArray(p.speechScores) ? p.speechScores : [],
    listenResults:
      p.listenResults &&
      typeof p.listenResults === 'object' &&
      !Array.isArray(p.listenResults)
        ? p.listenResults
        : {},
    companion:
      p.companion &&
      typeof p.companion === 'object' &&
      !Array.isArray(p.companion) &&
      typeof (p.companion as { text?: unknown }).text === 'string'
        ? p.companion
        : null,
    dailyWords: p.dailyWords ?? {},
    reviewStates:
      p.reviewStates &&
      typeof p.reviewStates === 'object' &&
      !Array.isArray(p.reviewStates)
        ? p.reviewStates
        : {},
    reviewStats:
      p.reviewStats &&
      typeof p.reviewStats === 'object' &&
      !Array.isArray(p.reviewStats)
        ? p.reviewStats
        : { correct: 0, wrong: 0, delayedCorrect: 0, delayedWrong: 0 },
    wrongWords:
      p.wrongWords &&
      typeof p.wrongWords === 'object' &&
      !Array.isArray(p.wrongWords)
        ? p.wrongWords
        : {},
    wrongClearedAt:
      p.wrongClearedAt &&
      typeof p.wrongClearedAt === 'object' &&
      !Array.isArray(p.wrongClearedAt)
        ? p.wrongClearedAt
        : {},
    favorites:
      p.favorites &&
      typeof p.favorites === 'object' &&
      !Array.isArray(p.favorites)
        ? p.favorites
        : {},
    favoriteRemovedAt:
      p.favoriteRemovedAt &&
      typeof p.favoriteRemovedAt === 'object' &&
      !Array.isArray(p.favoriteRemovedAt)
        ? p.favoriteRemovedAt
        : {},
    streak: typeof p.streak === 'number' ? p.streak : 0,
    maxStreak: typeof p.maxStreak === 'number' ? p.maxStreak : 0,
    lastActiveDate:
      typeof p.lastActiveDate === 'string' ? p.lastActiveDate : '',
    achievements:
      p.achievements &&
      typeof p.achievements === 'object' &&
      !Array.isArray(p.achievements)
        ? p.achievements
        : {},
  }
}

// 认证：Authorization: Bearer <token> → 查 tokens 表
app.decorateRequest('user', null)

declare module 'fastify' {
  interface FastifyRequest {
    user: UserRow | null
  }
}

function requireAuth(
  req: import('fastify').FastifyRequest,
  reply: import('fastify').FastifyReply,
  done: (err?: Error) => void,
) {
  const header = req.headers.authorization ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  const row = token
    ? db
        .prepare<
          [string],
          TokenRow & Pick<UserRow, 'username' | 'role'>
        >(
          `SELECT t.token, t.user_id, t.created_at, u.username, u.role
           FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token = ?`,
        )
        .get(token)
    : undefined
  if (!row) {
    reply.code(401).send({ error: 'unauthorized' })
    return
  }
  req.user = {
    id: row.user_id,
    username: row.username,
    role: row.role,
  } as UserRow
  done()
}

app.post('/api/login', (req, reply) => {
  const { username, password } = (req.body ?? {}) as {
    username?: string
    password?: string
  }
  if (!username || !password) {
    return reply.code(400).send({ error: 'username and password required' })
  }
  const user = db
    .prepare<[string], UserRow>('SELECT * FROM users WHERE username = ?')
    .get(username)
  if (!user || !verifyPassword(password, user.salt, user.pass_hash)) {
    return reply.code(401).send({ error: 'invalid credentials' })
  }
  const token = genToken()
  db.prepare('INSERT INTO tokens (token, user_id, created_at) VALUES (?, ?, ?)').run(
    token,
    user.id,
    now(),
  )
  return { token, role: user.role }
})

app.post('/api/change-password', { preHandler: requireAuth }, (req, reply) => {
  const { oldPassword, newPassword } = (req.body ?? {}) as {
    oldPassword?: string
    newPassword?: string
  }
  if (!oldPassword || !newPassword) {
    return reply.code(400).send({ error: 'oldPassword and newPassword required' })
  }
  if (newPassword.length < 4) {
    return reply.code(400).send({ error: '新密码至少 4 位' })
  }
  const user = db
    .prepare<[number], UserRow>('SELECT * FROM users WHERE id = ?')
    .get(req.user!.id)
  if (!user || !verifyPassword(oldPassword, user.salt, user.pass_hash)) {
    // 用 400 而不是 401：此时登录态是有效的，错的只是提交的旧密码。
    // 前端把「带鉴权请求收到 401」统一当作 token 失效并清除登录态，用 401 会把人踢下线
    return reply.code(400).send({ error: '旧密码不正确' })
  }
  const salt = genSalt()
  db.prepare('UPDATE users SET salt = ?, pass_hash = ? WHERE id = ?').run(
    salt,
    hashPassword(newPassword, salt),
    user.id,
  )
  // 改密码后踢掉其他设备的登录态，当前 token 保留
  const currentToken = (req.headers.authorization ?? '').slice(7)
  db.prepare('DELETE FROM tokens WHERE user_id = ? AND token != ?').run(
    user.id,
    currentToken,
  )
  return { ok: true }
})

app.get('/api/progress', { preHandler: requireAuth }, (req) => {
  const row = db
    .prepare<[number], ProgressRow>('SELECT * FROM progress WHERE user_id = ?')
    .get(req.user!.id)
  return { progress: row ? JSON.parse(row.data) : null }
})

app.post('/api/progress', { preHandler: requireAuth }, (req, reply) => {
  const { progress } = (req.body ?? {}) as { progress?: unknown }
  if (!progress || typeof progress !== 'object') {
    return reply.code(400).send({ error: 'progress required' })
  }
  const uploaded = normalizeProgress(progress)
  const row = db
    .prepare<[number], ProgressRow>('SELECT * FROM progress WHERE user_id = ?')
    .get(req.user!.id)
  // 已有记录则用 core 的 mergeProgress 合并（星星取大/单词并集/每日取大）
  const merged = row
    ? mergeProgress(normalizeProgress(JSON.parse(row.data)), uploaded)
    : uploaded
  db.prepare(
    `INSERT INTO progress (user_id, data, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
  ).run(req.user!.id, JSON.stringify(merged), now())
  return { progress: merged }
})

app.get('/api/admin/summary', { preHandler: requireAuth }, (req, reply) => {
  if (req.user!.role !== 'admin') {
    return reply.code(403).send({ error: 'admin only' })
  }
  const rows = db
    .prepare<
      [],
      {
        id: number
        username: string
        role: string
        data: string | null
        updated_at: string | null
      }
    >(
      `SELECT u.id, u.username, u.role, p.data, p.updated_at
       FROM users u LEFT JOIN progress p ON p.user_id = u.id
       ORDER BY u.id`,
    )
    .all()
  const noteStmt = db.prepare<[number], ParentNoteRow>(
    'SELECT * FROM parent_notes WHERE user_id = ?',
  )
  const today = quotaDay()
  return {
    users: rows.map((r) => {
      const p = r.data ? normalizeProgress(JSON.parse(r.data)) : null
      const note = noteStmt.get(r.id)
      const dailyGoal = note?.daily_goal ?? 0
      return {
        username: r.username,
        role: r.role,
        stars: p?.stars ?? 0,
        level: levelFromStars(p?.stars ?? 0),
        learnedCount: p?.learnedWords.length ?? 0,
        completedUnitCount: p?.completedUnits.length ?? 0,
        lastActive: r.updated_at,
        // 家长端闭环：今日进度 / 目标 / 连续打卡 / 寄语
        todayWords: p?.dailyWords[today] ?? 0,
        streak: p?.streak ?? 0,
        maxStreak: p?.maxStreak ?? 0,
        dailyGoal,
        message: note?.message ?? '',
        // 近 7 天学习报告
        week: buildWeekReport(p, dailyGoal),
      }
    }),
  }
})

/** 孩子读取家长给自己设置的目标/寄语 */
app.get('/api/parent-note', { preHandler: requireAuth }, (req) => {
  const row = db
    .prepare<[number], ParentNoteRow>(
      'SELECT * FROM parent_notes WHERE user_id = ?',
    )
    .get(req.user!.id)
  return {
    dailyGoal: row?.daily_goal ?? 0,
    message: row?.message ?? '',
    updatedAt: row?.updated_at ?? null,
  }
})

/** 家长给某个孩子设置每日目标与寄语 */
app.put(
  '/api/admin/parent-note/:username',
  { preHandler: requireAuth },
  (req, reply) => {
    if (req.user!.role !== 'admin') {
      return reply.code(403).send({ error: 'admin only' })
    }
    const { username } = req.params as { username?: string }
    const { dailyGoal, message } = (req.body ?? {}) as {
      dailyGoal?: unknown
      message?: unknown
    }
    const goal = Math.floor(Number(dailyGoal))
    const msg = typeof message === 'string' ? message.trim() : ''
    if (!username || username.length > 64) {
      return reply.code(400).send({ error: 'username required' })
    }
    if (!Number.isInteger(goal) || goal < 0 || goal > 200) {
      return reply.code(400).send({ error: '每日目标需为 0~200 的整数' })
    }
    if (msg.length > 100) {
      return reply.code(400).send({ error: '寄语最多 100 个字' })
    }
    const target = db
      .prepare<[string], UserRow>('SELECT * FROM users WHERE username = ?')
      .get(username)
    if (!target) return reply.code(404).send({ error: '用户不存在' })
    if (target.role === 'admin') {
      return reply.code(400).send({ error: '不能给家长账号设置目标' })
    }
    const ts = now()
    db.prepare(
      `INSERT INTO parent_notes (user_id, daily_goal, message, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET daily_goal = excluded.daily_goal, message = excluded.message, updated_at = excluded.updated_at`,
    ).run(target.id, goal, msg, ts)
    return { ok: true, dailyGoal: goal, message: msg, updatedAt: ts }
  },
)

function getSpeechUsage(userId: number, wordId: string, date: string) {
  const accountUsed = db
    .prepare<[number, string], { count: number }>(
      'SELECT COUNT(*) AS count FROM speech_attempts WHERE user_id = ? AND quota_day = ?',
    )
    .get(userId, date)?.count ?? 0
  const wordUsed = db
    .prepare<[number, string, string], { count: number }>(
      'SELECT COUNT(*) AS count FROM speech_attempts WHERE user_id = ? AND quota_day = ? AND word_id = ?',
    )
    .get(userId, date, wordId)?.count ?? 0
  return {
    date,
    accountLimit: SPEECH_QUOTA.perAccountPerDay,
    accountUsed,
    accountRemaining: Math.max(0, SPEECH_QUOTA.perAccountPerDay - accountUsed),
    wordLimit: SPEECH_QUOTA.perWordPerDay,
    wordUsed,
    wordRemaining: Math.max(0, SPEECH_QUOTA.perWordPerDay - wordUsed),
  }
}

app.get('/api/speech/quota', { preHandler: requireAuth }, (req, reply) => {
  const { wordId } = req.query as { wordId?: string }
  if (!wordId || wordId.length > 128) {
    return reply.code(400).send({ error: 'wordId required' })
  }
  return getSpeechUsage(req.user!.id, wordId, quotaDay())
})

/**
 * 口语评测：返回一个「已签名的腾讯云 WSS 地址」，前端拿它直连腾讯推流音频。
 * 密钥不出服务端，地址 5 分钟内有效；评测次数消耗在腾讯侧。
 */
app.post('/api/speech/token', { preHandler: requireAuth }, (req, reply) => {
  const cred = readSoeCredentials()
  if (!cred) {
    return reply
      .code(503)
      .send({ error: '服务端未配置口语评测密钥（SOE_APP_ID / SOE_SECRET_ID / SOE_SECRET_KEY）' })
  }
  const { text, mode, wordId, attemptId, audioHash } = (req.body ?? {}) as {
    text?: string
    mode?: string
    wordId?: string
    attemptId?: string
    audioHash?: string
  }
  if (typeof text !== 'string' || text.trim() === '') {
    return reply.code(400).send({ error: 'text required' })
  }
  if (
    !wordId ||
    wordId.length > 128 ||
    !attemptId ||
    !/^[a-zA-Z0-9._:-]{8,100}$/.test(attemptId) ||
    !audioHash ||
    !/^[a-f0-9]{64}$/i.test(audioHash)
  ) {
    return reply.code(400).send({ error: '有效的 wordId、attemptId 和 audioHash 为必填项' })
  }
  const normalizedAudioHash = audioHash.toLowerCase()
  const evalMode: SoeEvalMode = mode === 'sentence' ? 'sentence' : 'word'
  const signed = signSoeUrl(cred, { text: text.trim(), mode: evalMode })
  const userId = req.user!.id
  const date = quotaDay()
  const reserveAttempt = db.transaction(() => {
    const duplicate = db
      .prepare<[number, string, string, string], { attempt_id: string }>(
        'SELECT attempt_id FROM speech_attempts WHERE user_id = ? AND quota_day = ? AND (attempt_id = ? OR audio_hash = ?) LIMIT 1',
      )
      .get(userId, date, attemptId, normalizedAudioHash)
    if (duplicate) return { error: 'duplicate' as const }

    const usage = getSpeechUsage(userId, wordId, date)
    if (usage.accountRemaining <= 0) return { error: 'account-limit' as const, usage }
    if (usage.wordRemaining <= 0) return { error: 'word-limit' as const, usage }

    db.prepare(
      `INSERT INTO speech_attempts
        (user_id, word_id, attempt_id, audio_hash, quota_day, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(userId, wordId, attemptId, normalizedAudioHash, date, now())
    return { usage: getSpeechUsage(userId, wordId, date) }
  })()

  if ('error' in reserveAttempt) {
    if (reserveAttempt.error === 'duplicate') {
      return reply
        .code(409)
        .send({ error: '这段录音今天已经用过一次评分机会，明天可继续用它评分，或现在重新录一段' })
    }
    const message = reserveAttempt.error === 'account-limit'
      ? `账号今日评分已达 ${SPEECH_QUOTA.perAccountPerDay} 次上限`
      : `这个单词今日评分已达 ${SPEECH_QUOTA.perWordPerDay} 次上限`
    return reply.code(429).send({ error: message, quota: reserveAttempt.usage })
  }

  return { ...signed, quota: reserveAttempt.usage }
})

app.listen({ port: PORT, host: HOST }).catch((err) => {
  app.log.error(err)
  process.exit(1)
})
