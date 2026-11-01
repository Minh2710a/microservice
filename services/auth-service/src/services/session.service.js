import {
  redis,
  sessionKey,
  sessionsSetKey,
  SESSION_TTL_SECONDS,
} from '../config/redis.js';
import { parseUserAgent } from '../utils/userAgent.js';

// Parallel refresh calls (two tabs, React StrictMode...) may present the token that was
// rotated away a few milliseconds ago. Inside this window it is NOT treated as theft.
const REUSE_GRACE_MS = Number(process.env.REFRESH_REUSE_GRACE_SECONDS ?? 10) * 1000;

const MAX_UA_LENGTH = 300;
const cleanUa = (ua) => String(ua || '').slice(0, MAX_UA_LENGTH);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isValidSessionId = (sid) => typeof sid === 'string' && UUID_REGEX.test(sid);

const assertExecOk = (results) => {
  for (const [err] of results || []) {
    if (err) throw err;
  }
};

/**
 * Register a new device session after a successful sign in.
 * Throws if Redis is unavailable (callers must fail closed).
 */
export const createSession = async ({ userId, sid, jti, ip, userAgent }) => {
  const now = String(Date.now());
  const key = sessionKey(userId, sid);
  const setKey = sessionsSetKey(userId);

  const results = await redis
    .multi()
    .hset(key, {
      jti,
      ip: ip || '',
      user_agent: cleanUa(userAgent),
      created_at: now,
      last_active: now,
    })
    .expire(key, SESSION_TTL_SECONDS)
    .sadd(setKey, sid)
    .expire(setKey, SESSION_TTL_SECONDS)
    .exec();

  assertExecOk(results);
};

/**
 * Rotate the refresh token of one session.
 * @returns {Promise<'OK'|'NO_SESSION'|'RACE'|'REUSE'>}
 */
export const rotateSession = async ({ userId, sid, presentedJti, newJti, ip, userAgent }) => {
  const status = await redis.rotateSession(
    sessionKey(userId, sid),
    presentedJti,
    newJti,
    String(Date.now()),
    String(REUSE_GRACE_MS),
    String(SESSION_TTL_SECONDS),
    ip || '',
    cleanUa(userAgent)
  );

  if (status === 'OK') {
    // Keep the index alive as long as the session is alive (best effort)
    redis.expire(sessionsSetKey(userId), SESSION_TTL_SECONDS).catch(() => {});
  }

  return status;
};

/** Does this device session still exist? */
export const sessionExists = async (userId, sid) => {
  if (!sid) return false;
  return (await redis.exists(sessionKey(userId, sid))) === 1;
};

/** Remove one device session. Returns true if it existed. */
export const revokeSession = async (userId, sid) => {
  const results = await redis
    .multi()
    .del(sessionKey(userId, sid))
    .srem(sessionsSetKey(userId), sid)
    .exec();
  assertExecOk(results);
  return results[0][1] > 0;
};

/** Remove every session of the user except `keepSid`. Returns the number removed. */
export const revokeOtherSessions = async (userId, keepSid) => {
  const sids = await redis.smembers(sessionsSetKey(userId));
  const toRemove = sids.filter((sid) => sid !== keepSid);
  if (toRemove.length === 0) return 0;

  const multi = redis.multi();
  toRemove.forEach((sid) => multi.del(sessionKey(userId, sid)));
  multi.srem(sessionsSetKey(userId), ...toRemove);
  assertExecOk(await multi.exec());
  return toRemove.length;
};

/**
 * Remove ALL sessions of the user (reuse detection / forced logout everywhere).
 * Returns the number of sessions removed.
 */
export const revokeAllSessions = async (userId) => {
  const sids = await redis.smembers(sessionsSetKey(userId));

  const multi = redis.multi();
  sids.forEach((sid) => multi.del(sessionKey(userId, sid)));
  multi.del(sessionsSetKey(userId));
  assertExecOk(await multi.exec());
  return sids.length;
};

/**
 * List the user's logged-in devices, newest activity first.
 * Index entries whose hash has expired are cleaned up lazily.
 */
export const listSessions = async (userId, currentSid) => {
  const sids = await redis.smembers(sessionsSetKey(userId));
  if (sids.length === 0) return [];

  const pipeline = redis.pipeline();
  sids.forEach((sid) => pipeline.hgetall(sessionKey(userId, sid)));
  const results = await pipeline.exec();

  const sessions = [];
  const stale = [];

  results.forEach(([err, data], index) => {
    const sid = sids[index];
    if (err || !data || Object.keys(data).length === 0) {
      stale.push(sid);
      return;
    }

    const { browser, os } = parseUserAgent(data.user_agent);
    sessions.push({
      id: sid,
      ip: data.ip || null,
      browser,
      os,
      created_at: new Date(Number(data.created_at)).toISOString(),
      last_active: new Date(Number(data.last_active)).toISOString(),
      current: sid === currentSid,
    });
  });

  if (stale.length > 0) {
    redis.srem(sessionsSetKey(userId), ...stale).catch(() => {});
  }

  return sessions.sort((a, b) => new Date(b.last_active) - new Date(a.last_active));
};

/** Bump "last active" of the current device (no-op if the session is gone). */
export const touchSession = async (userId, sid) => {
  if (!sid) return;
  await redis.touchSession(sessionKey(userId, sid), String(Date.now()));
};

