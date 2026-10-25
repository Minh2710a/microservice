import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { query } from '../config/db.js';
import { setRefreshToken, getRefreshToken, deleteRefreshToken } from '../config/redis.js';

dotenv.config();

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'super_secret_access_jwt_key_amazon_clone_min_32_chars';
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'super_secret_refresh_jwt_key_amazon_clone_min_32_chars';
const ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
const REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '7d';

// 7 days in milliseconds
const COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

// Cookie settings for refresh token
const getCookieOptions = () => {
  const isProduction = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProduction, // Set true in production (HTTPS)
    sameSite: isProduction ? 'none' : 'lax',
    maxAge: COOKIE_MAX_AGE,
    path: '/',
  };
};

// Cookie settings for clearing cookies immediately
const getClearCookieOptions = () => {
  const isProduction = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    path: '/',
    expires: new Date(0),
    maxAge: 0,
  };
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

    const trimmedEmail = email.trim().toLowerCase();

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

    // Generate JWT access & refresh tokens
    const accessToken = jwt.sign(
      {
        userId: user.id,
        email: user.email,
        role: user.role,
      },
      ACCESS_SECRET,
      { expiresIn: ACCESS_EXPIRES_IN }
    );

    const refreshToken = jwt.sign(
      {
        userId: user.id,
      },
      REFRESH_SECRET,
      { expiresIn: REFRESH_EXPIRES_IN }
    );

    // Save refresh token to Upstash Redis: key = auth:rt:<userId>, TTL 7 days
    try {
      await setRefreshToken(user.id, refreshToken);
    } catch (redisError) {
      console.warn('[Redis] Unable to persist refresh token to Redis cache:', redisError.message);
    }

    // Set refresh token in httpOnly cookie
    res.cookie('refreshToken', refreshToken, getCookieOptions());

    // Also set a readable session indicator cookie for frontend Next.js middleware detection
    res.cookie('auth_session', '1', {
      maxAge: COOKIE_MAX_AGE,
      path: '/',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      secure: process.env.NODE_ENV === 'production',
    });

    return res.status(200).json({
      success: true,
      message: 'Signed in successfully.',
      accessToken,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        created_at: user.created_at,
      },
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
 */
export const signout = async (req, res) => {
  try {
    const refreshToken = req.cookies?.refreshToken;

    if (refreshToken) {
      try {
        const decoded = jwt.decode(refreshToken);
        if (decoded?.userId) {
          await deleteRefreshToken(decoded.userId);
        }
      } catch (err) {
        console.warn('[Signout] Token decode/delete error:', err.message);
      }
    }

    // Explicitly delete cookies by sending maxAge: 0 and past expires
    const clearOpts = getClearCookieOptions();
    res.cookie('refreshToken', '', clearOpts);
    res.cookie('auth_session', '', { ...clearOpts, httpOnly: false });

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
 */
export const refresh = async (req, res) => {
  try {
    const refreshToken = req.cookies?.refreshToken;

    if (!refreshToken) {
      const clearOpts = getClearCookieOptions();
      res.cookie('auth_session', '', { ...clearOpts, httpOnly: false });
      return res.status(401).json({
        success: false,
        message: 'Refresh token not found in cookies.',
      });
    }

    // Verify refresh token signature & expiration
    let decoded;
    try {
      decoded = jwt.verify(refreshToken, REFRESH_SECRET);
    } catch (err) {
      const clearOpts = getClearCookieOptions();
      res.cookie('refreshToken', '', clearOpts);
      res.cookie('auth_session', '', { ...clearOpts, httpOnly: false });
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired refresh token.',
      });
    }

    // Verify token exists in Upstash Redis cache (Key: auth:rt:<userId>)
    let storedToken = null;
    try {
      storedToken = await getRefreshToken(decoded.userId);
    } catch (redisError) {
      console.warn('[Redis] Failed to query Redis cache during refresh:', redisError.message);
    }

    // Must exist in Redis and must match the cookie token (handles Sign Out properly)
    if (!storedToken || storedToken !== refreshToken) {
      const clearOpts = getClearCookieOptions();
      res.cookie('refreshToken', '', clearOpts);
      res.cookie('auth_session', '', { ...clearOpts, httpOnly: false });
      return res.status(401).json({
        success: false,
        message: 'Refresh token has expired or has been revoked.',
      });
    }

    // Fetch user details from NeonDB
    const userResult = await query(
      'SELECT id, full_name, email, role, created_at FROM users WHERE id = $1 LIMIT 1',
      [decoded.userId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User no longer exists.',
      });
    }

    const user = userResult.rows[0];

    // Issue a new access token
    const newAccessToken = jwt.sign(
      {
        userId: user.id,
        email: user.email,
        role: user.role,
      },
      ACCESS_SECRET,
      { expiresIn: ACCESS_EXPIRES_IN }
    );

    return res.status(200).json({
      success: true,
      accessToken: newAccessToken,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        created_at: user.created_at,
      },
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
