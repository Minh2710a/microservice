import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';

/**
 * Create an admin account, or promote an existing user to admin.
 *
 *   npm run create-admin -- --email admin@example.com --password "S3cret!pass" --name "Site Admin"
 *
 * Alternatively use env vars ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME.
 * If the user already exists only the role is changed (the password is NOT touched).
 */
const getArg = (name) => {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 ? process.argv[index + 1] : undefined;
};

const email = (getArg('email') || process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = getArg('password') || process.env.ADMIN_PASSWORD || '';
const fullName = (getArg('name') || process.env.ADMIN_NAME || 'Administrator').trim();

const run = async () => {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('[create-admin] A valid --email is required.');
    process.exit(1);
  }

  try {
    const existing = await pool.query('SELECT id, role FROM users WHERE email = $1 LIMIT 1', [email]);

    if (existing.rows.length > 0) {
      await pool.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [existing.rows[0].id]);
      console.log(`[create-admin] Existing user ${email} (was "${existing.rows[0].role}") is now an admin.`);
    } else {
      if (password.length < 8) {
        console.error('[create-admin] New admin needs --password with at least 8 characters.');
        process.exit(1);
      }
      const passwordHash = await bcrypt.hash(password, 10);
      await pool.query(
        `INSERT INTO users (full_name, email, password_hash, role) VALUES ($1, $2, $3, 'admin')`,
        [fullName, email, passwordHash]
      );
      console.log(`[create-admin] Admin account created for ${email}.`);
    }

    process.exit(0);
  } catch (error) {
    console.error('[create-admin] Failed:', error.message);
    process.exit(1);
  }
};

run();

