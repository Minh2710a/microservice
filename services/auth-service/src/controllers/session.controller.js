import {
  listSessions,
  revokeSession,
  revokeOtherSessions,
  touchSession,
  isValidSessionId,
} from '../services/session.service.js';

const storeUnavailable = (res, error, label) => {
  console.error(`[${label}]:`, error);
  return res.status(503).json({
    success: false,
    code: 'SESSION_STORE_UNAVAILABLE',
    message: 'Session service is temporarily unavailable.',
  });
};

/**
 * GET /api/auth/sessions
 * Devices currently signed in to this account (the calling device is flagged `current`).
 */
export const getSessions = async (req, res) => {
  try {
    const { userId, sid } = req.user;
    await touchSession(userId, sid);
    const sessions = await listSessions(userId, sid);
    return res.status(200).json({ success: true, sessions });
  } catch (error) {
    return storeUnavailable(res, error, 'GetSessions Controller Error');
  }
};

/**
 * DELETE /api/auth/sessions/:sid
 * Sign out one specific device. (To sign out the current device use /signout.)
 */
export const deleteSession = async (req, res) => {
  try {
    const { userId, sid: currentSid } = req.user;
    const { sid } = req.params;

    if (!isValidSessionId(sid)) {
      return res.status(404).json({ success: false, message: 'Session not found.' });
    }
    if (sid === currentSid) {
      return res.status(400).json({
        success: false,
        message: 'Use sign out to end the current session.',
      });
    }

    const removed = await revokeSession(userId, sid);
    if (!removed) {
      return res.status(404).json({ success: false, message: 'Session not found.' });
    }

    return res.status(200).json({ success: true, message: 'Device signed out.' });
  } catch (error) {
    return storeUnavailable(res, error, 'DeleteSession Controller Error');
  }
};

/**
 * POST /api/auth/sessions/logout-others
 * "Sign out of all other devices" — keeps only the calling device.
 */
export const logoutOtherSessions = async (req, res) => {
  try {
    const { userId, sid } = req.user;
    const removed = await revokeOtherSessions(userId, sid);
    return res.status(200).json({
      success: true,
      message:
        removed > 0
          ? `Signed out of ${removed} other device${removed > 1 ? 's' : ''}.`
          : 'There are no other devices signed in.',
      removed,
    });
  } catch (error) {
    return storeUnavailable(res, error, 'LogoutOtherSessions Controller Error');
  }
};

