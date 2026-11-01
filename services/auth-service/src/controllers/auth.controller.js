import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import dotenv from 'dotenv';
import { query } from '../config/db.js';
import {
  createSession,
  rotateSession,
  revokeSession,
  revokeAllSessions,
} from '../services/session.service.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/tokens.js';
import { setAuthCookies, clearAuthCookies } from '../utils/cookies.js';

dotenv.config();

const publicUser = (user) => ({
  id: user.id,
  full_name: user.full_name,
  email: user.email,
  role: user.role,
  created_at: user.created_at,
});

const SESSION_STORE_UNAVAILABLE = {
  success: false,
  code: 'SESSION_STORE_UNAVAILABLE',
  message: 'Sign-in is temporarily unavailable. Please try again in a moment.',
};

/**
 * POST /api/auth/signup
 */
export const signup = async (req, res) => {
  try {
    const { full_name, email, password } = req.body;

    // Validate inputs
    if (!full_name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'All fields (full_name, email, password) are required.',
      });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid email address format.',
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long.',
      });
    }

    // Check if user already exists in NeonDB
    const existing = await query('SELECT id FROM users WHERE email = $1 LIMIT 1', [trimmedEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address already exists.',
      });
    }

    // Hash password
    const saltRounds = 10;
    const password_hash = await bcrypt.hash(password, saltRounds);

    // Insert user into NeonDB
    const insertQuery = `
      INSERT INTO users (full_name, email, password_hash, role)
      VALUES ($1, $2, $3, 'customer')
      RETURNING id, full_name, email, role, created_at
    `;
    const result = await query(insertQuery, [full_name.trim(), trimmedEmail, password_hash]);
    const newUser = result.rows[0];

    return res.status(201).json({
      success: true,
      message: 'User registered successfully.',
      user: newUser,
    });
  } catch (error) {
    console.error('[Signup Controller Error]:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error during sign up. Please try again.',
    });
  }
};

/**
 * POST /api/auth/signin
 */
export const signin = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      });
    }

    const trimmedEmail = String(email).trim().toLowerCase();

    // Query user by email from NeonDB
    const userResult = await query(
      'SELECT id, full_name, email, password_hash, role, created_at FROM users WHERE email = $1 LIMIT 1',
      [trimmedEmail]
    );

    if (userResult.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    const user = userResult.rows[0];

    // Verify password hash
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    // One session per device: sid identifies the device, jti the (single) valid refresh token
    const sid = randomUUID();
    const jti = randomUUID();

    // Save the session to Upstash Redis. Fail closed: without it the refresh token could
    // never be validated / rotated / revoked, so we must not hand out a refresh token.
    try {
      await createSession({
        userId: user.id,
        sid,
        jti,
        ip: req.ip,
        userAgent: req.get('user-agent'),
      });
    } catch (redisError) {
      console.error('[Redis] Unable to create session during sign in:', redisError.message);
      return res.status(503).json(SESSION_STORE_UNAVAILABLE);
    }

    const accessToken = signAccessToken(user, sid);
    const refreshToken = signRefreshToken({ userId: user.id, sid, jti });

    // Set refresh token in httpOnly cookie (+ readable session indicator cookie)
    setAuthCookies(res, refreshToken);

    return res.status(200).json({
      success: true,
      message: 'Signed in successfully.',
      accessToken,
      user: publicUser(user),
    });
  } catch (error) {
    console.error('[Signin Controller Error]:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error during sign in. Please try again.',
    });
  }
};

/**
 * POST /api/auth/signout
 * Signs out the CURRENT device only (other devices stay signed in).
 */
export const signout = async (req, res) => {
  try {
    const refreshToken = req.cookies?.refreshToken;

    if (refreshToken) {
      try {
        // Signature must be valid (expiry may have passed), otherwise anybody could forge
        // a token and delete somebody else's session.
        const decoded = verifyRefreshToken(refreshToken, { ignoreExpiration: true });
        if (decoded?.userId && decoded?.sid) {
          await revokeSession(decoded.userId, decoded.sid);
        }
      } catch (err) {
        console.warn('[Signout] Token verify/delete error:', err.message);
      }
    }

    clearAuthCookies(res);

    return res.status(200).json({
      success: true,
      message: 'Signed out successfully.',
    });
  } catch (error) {
    console.error('[Signout Controller Error]:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error during sign out.',
    });
  }
};

/**
 * POST /api/auth/refresh
 *
 * Refresh Token Rotation + Reuse Detection:
 *  - every call invalidates the presented refresh token and issues a brand new pair;
 *  - presenting an already-rotated token means it was copied by somebody else, so ALL
 *    sessions of that user are destroyed (forced sign out on every device).
 */
export const refresh = async (req, res) => {
  try {
    const refreshToken = req.cookies?.refreshToken;

    if (!refreshToken) {
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        message: 'Refresh token not found in cookies.',
      });
    }

    // Verify refresh token signature & expiration
    let decoded;
    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch (err) {
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired refresh token.',
      });
    }

    // Tokens issued before multi-device sessions existed have no sid/jti: force a new sign in
    if (!decoded.sid || !decoded.jti) {
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        code: 'SESSION_INVALID',
        message: 'Your session is outdated. Please sign in again.',
      });
    }

    // Atomically swap the token in Redis
    const newJti = randomUUID();
    let status;
    try {
      status = await rotateSession({
        userId: decoded.userId,
        sid: decoded.sid,
        presentedJti: decoded.jti,
        newJti,
        ip: req.ip,
        userAgent: req.get('user-agent'),
      });
    } catch (redisError) {
      console.error('[Redis] Failed to rotate refresh token:', redisError.message);
      // Do not clear cookies: the session may be perfectly fine, Redis is just unreachable
      return res.status(503).json(SESSION_STORE_UNAVAILABLE);
    }

    if (status === 'REUSE') {
      console.warn(
        `[Security] Refresh token reuse detected for user ${decoded.userId} (session ${decoded.sid}, ip ${req.ip}). Revoking ALL sessions.`
      );
      try {
        await revokeAllSessions(decoded.userId);
      } catch (redisError) {
        console.error('[Redis] Failed to revoke sessions after reuse detection:', redisError.message);
      }
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        code: 'TOKEN_REUSE_DETECTED',
        message: 'Suspicious activity detected. You have been signed out on all devices.',
      });
    }

    if (status === 'RACE') {
      // Another request (e.g. second tab) rotated this token an instant ago and its Set-Cookie
      // is on the way. Do NOT clear cookies, or we would wipe the freshly issued token.
      return res.status(409).json({
        success: false,
        code: 'REFRESH_IN_PROGRESS',
        message: 'The session was just refreshed by another request. Please retry.',
      });
    }

    if (status !== 'OK') {
      // NO_SESSION: signed out, revoked from another device, or expired
      clearAuthCookies(res);
      return res.status(401).json({
        success: false,
        message: 'Refresh token has expired or has been revoked.',
      });
    }

    // Fetch user details from NeonDB (role may have changed, e.g. seller approval)
    const userResult = await query(
      'SELECT id, full_name, email, role, created_at FROM users WHERE id = $1 LIMIT 1',
      [decoded.userId]
    );

    if (userResult.rows.length === 0) {
      try {
        await revokeAllSessions(decoded.userId);
      } catch (redisError) {
        console.warn('[Redis] Failed to clean sessions of deleted user:', redisError.message);
      }
      clearAuthCookies(res);
      return res.status(404).json({
        success: false,
        message: 'User no longer exists.',
      });
    }

    const user = userResult.rows[0];

    // Issue a brand new pair
    const newAccessToken = signAccessToken(user, decoded.sid);
    const newRefreshToken = signRefreshToken({ userId: user.id, sid: decoded.sid, jti: newJti });
    setAuthCookies(res, newRefreshToken);

    return res.status(200).json({
      success: true,
      accessToken: newAccessToken,
      user: publicUser(user),
    });
  } catch (error) {
    console.error('[Refresh Controller Error]:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error during token refresh.',
    });
  }
};

/**
 * GET /api/auth/me
 */
export const getCurrentUser = async (req, res) => {
  try {
    const userId = req.user?.userId;

    const result = await query(
      'SELECT id, full_name, email, role, created_at FROM users WHERE id = $1 LIMIT 1',
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    return res.status(200).json({
      success: true,
      user: result.rows[0],
    });
  } catch (error) {
    console.error('[GetCurrentUser Controller Error]:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error retrieving current user.',
    });
  }
};
