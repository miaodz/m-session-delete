/**
 * Host half of `m-session-delete`.
 *
 * Exposes POST /api/m-session-delete/delete so the sidebar delete button can
 * remove a Session's stored content directly (not archive). The conversation
 * files under <DSH_HOME>/sessions are removed, pin/archive references are
 * cleared, and a live Session is hidden from list/search until the next Host
 * start.
 */
import { readdir, lstat, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const name = 'm-session-delete'
export const inject = ['connection']

export const DELETE_PATH = '/api/m-session-delete/delete'
const SESSION_ID = /^session-[A-Za-z0-9_-]{1,140}$/

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function httpError(message, status) {
  const error = new Error(message)
  error.status = status
  return error
}

export function apply(ctx) {
  const home = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
  const sessionsRoot = join(home, 'sessions')
  /** Live Sessions whose on-disk logs were deleted in this Host process. */
  const removed = new Set()

  // Keep a removed-but-still-live Session out of Session lists and search until restart.
  const patches = []
  try {
    const query = ctx.get('sessionQuery')
    if (query && typeof query.listSessions === 'function') {
      const original = query.listSessions
      const wrapped = async function (signal) {
        const records = await original.call(this, signal)
        if (removed.size === 0) return records
        return records.filter(record => !removed.has(record?.header?.id ?? record?.id))
      }
      query.listSessions = wrapped
      patches.push(() => { if (query.listSessions === wrapped) query.listSessions = original })
    }
    if (query && typeof query.searchSessions === 'function') {
      const original = query.searchSessions
      const wrapped = async function (request, exec) {
        const page = await original.call(this, request, exec)
        if (removed.size === 0 || !page || !Array.isArray(page.items)) return page
        return { ...page, items: page.items.filter(item => !removed.has(item?.header?.id ?? item?.sessionId)) }
      }
      query.searchSessions = wrapped
      patches.push(() => { if (query.searchSessions === wrapped) query.searchSessions = original })
    }
  } catch (error) {
    ctx.logger?.warn?.('m-session-delete: could not hide removed live sessions from list/search', error)
  }
  ctx.effect(() => () => { for (const restore of patches) { try { restore() } catch (_) {} } }, 'm-session-delete: list filter')

  const deleteSession = async (sessionId) => {
    const agent = ctx.get('agents')?.get?.(sessionId)
    if (agent?.status === 'running') throw httpError('这个会话正在运行，先等它停下来再删除', 409)
    const live = Boolean(ctx.get('sessions')?.get?.(sessionId) || agent)

    let projectEntries = []
    try { projectEntries = await readdir(sessionsRoot, { withFileTypes: true }) } catch (error) { if (error?.code !== 'ENOENT') throw error }
    let deletedDirs = 0
    for (const entry of projectEntries) {
      if (!entry.isDirectory()) continue
      const dir = join(sessionsRoot, entry.name, sessionId)
      let stat
      try { stat = await lstat(dir) } catch (error) { if (error?.code === 'ENOENT') continue; throw error }
      if (stat.isSymbolicLink()) await rm(dir, { force: true })
      else if (stat.isDirectory()) await rm(dir, { recursive: true, force: true })
      else continue
      deletedDirs += 1
    }
    if (deletedDirs === 0 && !live) throw httpError('找不到这个会话，可能已经被删除', 404)

    // Drop pin/archive references so the lists carry nothing stale.
    try {
      const registry = ctx.get('workspaceRegistry')
      if (registry) {
        if (registry.archivedSessionIds?.includes?.(sessionId) && typeof registry.unarchiveSession === 'function') await registry.unarchiveSession(sessionId)
        if (registry.pinnedSessionIds?.includes?.(sessionId) && typeof registry.unpinSession === 'function') await registry.unpinSession(sessionId)
      }
    } catch (error) {
      ctx.logger?.warn?.('m-session-delete: could not clear pinned/archived state', error)
    }

    if (live) removed.add(sessionId)
    try { ctx.emit('api-session/removed', sessionId) } catch (error) {
      ctx.logger?.warn?.('m-session-delete: could not announce removal', error)
    }
    return { ok: true, sessionId, deletedDirs, live }
  }

  const dispose = ctx.connection.fetch.register({
    path: DELETE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      let body
      try { body = await request.json() } catch { return json({ error: '请求体不是 JSON' }, 400) }
      const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : ''
      if (!SESSION_ID.test(sessionId)) return json({ error: '会话 ID 无效' }, 400)
      try {
        return json(await deleteSession(sessionId))
      } catch (error) {
        return json({ error: String(error?.message ?? error) }, Number.isInteger(error?.status) ? error.status : 500)
      }
    },
  })
  ctx.effect(() => dispose, 'm-session-delete: route')
}
