/**
 * Host half of `m-session-delete`.
 *
 * Exposes POST /api/m-session-delete/delete so the sidebar delete button can
 * remove a Session directly (not archive). On DSH 0.4+ it prefers the official
 * `workspaceRegistry.deleteSession` API. When the requested Session is loaded
 * in the current Host, its live Agent still holds the write handle, so the
 * official API rejects; the plugin then falls back to removing the stored
 * files and workspace/archive/pin references for the Session and its
 * subagent/side-conversation descendants.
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

function describeDeleteError(error) {
  if (Number.isInteger(error?.status)) return [String(error.message), error.status]
  const name = String(error?.name ?? '')
  if (name === 'WorkspaceUnknownSessionError') return ['找不到这个会话，可能已经被删除', 404]
  if (name === 'WorkspaceSessionDeleteOriginError') return ['这是一个子代理会话，请删除它的主会话', 409]
  if (name === 'WorkspaceSessionDeleteUnsupportedError') return ['当前会话存储不支持删除', 501]
  if (name === 'WorkspaceSessionReleaseTimeoutError') return ['会话释放超时，稍后再试', 409]
  if (name === 'SessionAlreadyOwnedError' || name === 'WorkspaceSessionOwnedError') return ['会话正被另一个进程占用，稍后再试', 409]
  if (name === 'WorkspaceSessionDeleteFailedError') {
    return [`删除会话失败：${String(error?.message ?? error)}`, 500]
  }
  return [String(error?.message ?? error), 500]
}

export function apply(ctx) {
  const home = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
  const sessionsRoot = join(home, 'sessions')
  /** Sessions deleted in this Host process, hidden from list/search until restart. */
  const removed = new Set()

  // Keep a deleted Session out of Session lists and search in this Host process.
  let patchesInstalled = false
  const installQueryFilters = () => {
    if (patchesInstalled) return
    patchesInstalled = true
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
        ctx.effect(() => () => { if (query.listSessions === wrapped) query.listSessions = original }, 'm-session-delete: list filter')
      }
      if (query && typeof query.searchSessions === 'function') {
        const original = query.searchSessions
        const wrapped = async function (request, exec) {
          const page = await original.call(this, request, exec)
          if (removed.size === 0 || !page || !Array.isArray(page.items)) return page
          return { ...page, items: page.items.filter(item => !removed.has(item?.header?.id ?? item?.sessionId)) }
        }
        query.searchSessions = wrapped
        ctx.effect(() => () => { if (query.searchSessions === wrapped) query.searchSessions = original }, 'm-session-delete: search filter')
      }
    } catch (error) {
      ctx.logger?.warn?.('m-session-delete: could not hide deleted sessions from list/search', error)
    }
  }

  const hasLive = (sessionId) => Boolean(ctx.get('sessions')?.get?.(sessionId) || ctx.get('agents')?.get?.(sessionId))

  const announceRemoved = (ids) => {
    installQueryFilters()
    for (const id of ids) {
      if (!id) continue
      removed.add(id)
      try { ctx.emit('api-session/removed', id) } catch (error) {
        ctx.logger?.warn?.('m-session-delete: could not announce removal', error)
      }
    }
  }

  /** Drop cached Session projections for removed ids, in storage and on disk. */
  const eraseProjectionCache = async (sessionIds) => {
    let ok = true
    let table
    try { table = ctx.get('storageDomain')?.get?.('session_projcache')?.table?.('sessions') } catch {}
    for (const sessionId of sessionIds) {
      const uuid = sessionId.startsWith('session-') ? sessionId.slice('session-'.length) : sessionId
      for (const key of [sessionId, uuid]) {
        if (table && typeof table.delete === 'function') {
          try { await table.delete(key) } catch { ok = false }
        }
        try {
          await rm(join(home, 'storages', 'session_projcache', 'sessions', `${key}.json`), { force: true })
        } catch { ok = false }
      }
    }
    if (!ok) ctx.logger?.warn?.('m-session-delete: some projection-cache cleanup failed')
  }

  /** Subagent / side-conversation descendants of a Session, root excluded. */
  const collectDescendants = async (rootId) => {
    let records = []
    try {
      const query = ctx.get('sessionQuery')
      if (query && typeof query.listSessions === 'function') records = await query.listSessions() ?? []
    } catch (error) {
      ctx.logger?.warn?.('m-session-delete: could not list Sessions for descendant cleanup', error)
      return []
    }
    const byParent = new Map()
    for (const record of records) {
      const header = record?.header ?? record
      if (!header?.id || !header.parentSession) continue
      if (header.origin !== 'subagent' && header.origin !== 'side') continue
      const children = byParent.get(header.parentSession) ?? []
      children.push(header.id)
      byParent.set(header.parentSession, children)
    }
    const ids = []
    const seen = new Set([rootId])
    const queue = [rootId]
    while (queue.length > 0) {
      const parent = queue.shift()
      for (const child of byParent.get(parent) ?? []) {
        if (seen.has(child)) continue
        seen.add(child)
        ids.push(child)
        queue.push(child)
      }
    }
    return ids
  }

  const clearReferences = async (sessionId) => {
    try {
      const registry = ctx.get('workspaceRegistry')
      if (!registry) return
      if (registry.archivedSessionIds?.includes?.(sessionId) && typeof registry.unarchiveSession === 'function') await registry.unarchiveSession(sessionId)
      if (registry.pinnedSessionIds?.includes?.(sessionId) && typeof registry.unpinSession === 'function') await registry.unpinSession(sessionId)
      const workspace = typeof registry.resolveBySession === 'function' ? registry.resolveBySession(sessionId) : undefined
      if (workspace && typeof workspace.detachSession === 'function') await workspace.detachSession(sessionId)
    } catch (error) {
      ctx.logger?.warn?.(`m-session-delete: could not clear workspace/pin/archive state for ${sessionId}`, error)
    }
  }

  const deleteManually = async (rootId) => {
    const descendants = await collectDescendants(rootId)
    const ids = [rootId, ...descendants]
    const live = ids.some(hasLive)

    let projectEntries = []
    try { projectEntries = await readdir(sessionsRoot, { withFileTypes: true }) } catch (error) { if (error?.code !== 'ENOENT') throw error }
    let deletedDirs = 0
    for (const sessionId of ids) {
      let removedAny = false
      for (const entry of projectEntries) {
        if (!entry.isDirectory()) continue
        const dir = join(sessionsRoot, entry.name, sessionId)
        let stat
        try { stat = await lstat(dir) } catch (error) { if (error?.code === 'ENOENT') continue; throw error }
        if (stat.isSymbolicLink()) await rm(dir, { force: true })
        else if (stat.isDirectory()) await rm(dir, { recursive: true, force: true })
        else continue
        removedAny = true
        deletedDirs += 1
      }
      if (removedAny || hasLive(sessionId)) await clearReferences(sessionId)
    }
    if (deletedDirs === 0 && !live) throw httpError('找不到这个会话，可能已经被删除', 404)

    await eraseProjectionCache(ids)
    announceRemoved(ids)
    return { ok: true, sessionId: rootId, deleted: ids, deletedDirs, live, mode: 'filesystem' }
  }

  const deleteSession = async (sessionId) => {
    const agent = ctx.get('agents')?.get?.(sessionId)
    if (agent?.status === 'running') throw httpError('这个会话正在运行，先等它停下来再删除', 409)

    const registry = ctx.get('workspaceRegistry')
    if (registry && typeof registry.deleteSession === 'function') {
      try {
        const ids = await registry.deleteSession(sessionId)
        const deleted = Array.isArray(ids) && ids.length > 0 ? ids : [sessionId]
        await eraseProjectionCache(deleted)
        announceRemoved(deleted)
        return { ok: true, sessionId, deleted, mode: 'workspace-registry' }
      } catch (error) {
        const name = String(error?.name ?? '')
        let retryManually = name === 'WorkspaceSessionReleaseTimeoutError'
        if (!retryManually && name === 'SessionAlreadyOwnedError') {
          // A Session loaded in this Host keeps its Agent's write handle in the
          // Web session controller. If one of the deletion set is live here, the
          // lock is ours and manual cleanup is safe; otherwise another process
          // owns it and deletion must be refused.
          const descendants = await collectDescendants(sessionId)
          retryManually = [sessionId, ...descendants].some(hasLive)
        }
        if (!retryManually) throw error
        ctx.logger?.warn?.(`m-session-delete: official delete failed (${name}); falling back to filesystem removal`)
      }
    }
    return deleteManually(sessionId)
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
        const [message, status] = describeDeleteError(error)
        return json({ error: message }, status)
      }
    },
  })
  ctx.effect(() => dispose, 'm-session-delete: route')
}
