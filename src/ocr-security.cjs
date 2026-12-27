'use strict';

function createOcrAuthorizer({ fetchImpl = globalThis.fetch, getConfig = () => ({}), isOriginAllowed = () => false } = {}) {
  const isPublicKey = key => {
    if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key || '')) return true;
    if (!/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key || '')) return false;
    try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')).role === 'anon'; } catch { return false; }
  };
  return async function authorizeOcr({ origin, authorization, permission }) {
    if (!origin || !isOriginAllowed(origin)) return { ok: false, status: 403 };
    const match = typeof authorization === 'string' && authorization.match(/^Bearer ([A-Za-z0-9._~-]{20,4096})$/);
    if (!match) return { ok: false, status: 401 };
    const { url, publishableKey } = getConfig();
    let base;
    try { base = new URL(url); } catch { return { ok: false, status: 503 }; }
    if (base.protocol !== 'https:' || !base.hostname.endsWith('.supabase.co') || !isPublicKey(publishableKey)) return { ok: false, status: 503 };
    const token = match[1];
    try {
      const headers = { apikey: publishableKey, Authorization: `Bearer ${token}` };
      const identity = await fetchImpl(`${base.origin}/auth/v1/user`, { headers, signal: AbortSignal.timeout(7000) });
      if (!identity.ok) return { ok: false, status: 401 };
      const user = await identity.json();
      if (typeof user?.id !== 'string' || user.id.length > 100) return { ok: false, status: 401 };
      const workspaceResponse = await fetchImpl(`${base.origin}/rest/v1/rpc/get_rehber_workspace_state`, {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(7000)
      });
      if (!workspaceResponse.ok) return { ok: false, status: 403 };
      const rows = await workspaceResponse.json();
      const workspace = Array.isArray(rows) ? rows[0] : rows;
      if (!workspace?.organization_id || typeof workspace.member_role !== 'string') return { ok: false, status: 403 };
      const allowedPermissions = Array.isArray(permission) ? permission : [permission];
      if (workspace.member_role !== 'admin' && !allowedPermissions.some(key => workspace.member_permissions?.[key] === true)) return { ok: false, status: 403 };
      return { ok: true, userId: user.id };
    } catch {
      return { ok: false, status: 503 };
    }
  };
}

class OcrRequestLimiter {
  constructor({ maxActive = 2, maxPerUser = 1, maxPerMinute = 8, now = () => Date.now() } = {}) {
    this.maxActive = maxActive;
    this.maxPerUser = maxPerUser;
    this.maxPerMinute = maxPerMinute;
    this.now = now;
    this.active = new Map();
    this.attempts = new Map();
  }
  acquire(userId) {
    const now = this.now();
    const prior = (this.attempts.get(userId) || []).filter(time => now - time < 60_000);
    if (prior.length >= this.maxPerMinute || (this.active.get(userId) || 0) >= this.maxPerUser || [...this.active.values()].reduce((sum, count) => sum + count, 0) >= this.maxActive) {
      this.attempts.set(userId, prior);
      return null;
    }
    prior.push(now);
    this.attempts.set(userId, prior);
    this.active.set(userId, (this.active.get(userId) || 0) + 1);
    return () => {
      const count = this.active.get(userId) || 0;
      if (count <= 1) this.active.delete(userId); else this.active.set(userId, count - 1);
    };
  }
}

module.exports = { createOcrAuthorizer, OcrRequestLimiter };
