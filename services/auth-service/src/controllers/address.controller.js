import { query, withTransaction } from '../config/db.js';

const LABELS = ['home', 'company', 'other'];
const MAX_ADDRESSES_PER_USER = 10;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE_REGEX = /^\+?[0-9][0-9\s.-]{7,19}$/;

const COLUMNS = `id, label, recipient_name, phone, address_line, ward, district, city,
  postal_code, country, is_default, created_at, updated_at`;

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/** Validate & normalise the request body. Returns { errors, value }. */
const validateAddress = (body = {}) => {
  const errors = {};

  const value = {
    label: text(body.label) || 'home',
    recipient_name: text(body.recipient_name),
    phone: text(body.phone),
    address_line: text(body.address_line),
    ward: text(body.ward) || null,
    district: text(body.district) || null,
    city: text(body.city),
    postal_code: text(body.postal_code) || null,
    country: text(body.country) || 'Vietnam',
    is_default: body.is_default === true,
  };

  if (!LABELS.includes(value.label)) errors.label = `Label must be one of: ${LABELS.join(', ')}.`;
  if (!value.recipient_name) errors.recipient_name = 'Recipient name is required.';
  if (!value.phone) errors.phone = 'Phone number is required.';
  else if (!PHONE_REGEX.test(value.phone)) errors.phone = 'Phone number is not valid.';
  if (!value.address_line) errors.address_line = 'Street address is required.';
  if (!value.city) errors.city = 'City / province is required.';

  const maxLengths = {
    recipient_name: 255, phone: 30, address_line: 255, ward: 100,
    district: 100, city: 100, postal_code: 20, country: 100,
  };
  for (const [field, max] of Object.entries(maxLengths)) {
    if (value[field] && value[field].length > max) {
      errors[field] = `Must be at most ${max} characters.`;
    }
  }

  return { errors, value };
};

const invalid = (res, errors) =>
  res.status(400).json({
    success: false,
    message: 'Please correct the highlighted fields.',
    errors,
  });

const notFound = (res) =>
  res.status(404).json({ success: false, message: 'Address not found.' });

const serverError = (res, error, label) => {
  console.error(`[${label}]:`, error);
  return res.status(500).json({ success: false, message: 'Server error while handling address.' });
};

/**
 * GET /api/auth/addresses
 */
export const listAddresses = async (req, res) => {
  try {
    const result = await query(
      `SELECT ${COLUMNS} FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC`,
      [req.user.userId]
    );
    return res.status(200).json({ success: true, addresses: result.rows });
  } catch (error) {
    return serverError(res, error, 'ListAddresses Controller Error');
  }
};

/**
 * POST /api/auth/addresses
 * The first address of a user automatically becomes the default one.
 */
export const createAddress = async (req, res) => {
  const { errors, value } = validateAddress(req.body);
  if (Object.keys(errors).length > 0) return invalid(res, errors);

  try {
    const address = await withTransaction(async (client) => {
      // Lock the user row so that two concurrent requests cannot both pass the limit check
      await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [req.user.userId]);

      const count = await client.query('SELECT COUNT(*)::int AS total FROM addresses WHERE user_id = $1', [
        req.user.userId,
      ]);
      if (count.rows[0].total >= MAX_ADDRESSES_PER_USER) {
        const err = new Error('LIMIT_REACHED');
        err.code = 'LIMIT_REACHED';
        throw err;
      }

      const makeDefault = value.is_default || count.rows[0].total === 0;
      if (makeDefault) {
        await client.query('UPDATE addresses SET is_default = FALSE WHERE user_id = $1 AND is_default', [
          req.user.userId,
        ]);
      }

      const inserted = await client.query(
        `INSERT INTO addresses
           (user_id, label, recipient_name, phone, address_line, ward, district, city, postal_code, country, is_default)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING ${COLUMNS}`,
        [
          req.user.userId, value.label, value.recipient_name, value.phone, value.address_line,
          value.ward, value.district, value.city, value.postal_code, value.country, makeDefault,
        ]
      );
      return inserted.rows[0];
    });

    return res.status(201).json({ success: true, address });
  } catch (error) {
    if (error.code === 'LIMIT_REACHED') {
      return res.status(409).json({
        success: false,
        message: `You can save up to ${MAX_ADDRESSES_PER_USER} addresses. Delete one to add another.`,
      });
    }
    return serverError(res, error, 'CreateAddress Controller Error');
  }
};

/**
 * PUT /api/auth/addresses/:id
 * Sending is_default=true makes it the default. To change the default, use the
 * dedicated endpoint below; is_default=false never removes the only default.
 */
export const updateAddress = async (req, res) => {
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) return notFound(res);

  const { errors, value } = validateAddress(req.body);
  if (Object.keys(errors).length > 0) return invalid(res, errors);

  try {
    const address = await withTransaction(async (client) => {
      const existing = await client.query(
        'SELECT id FROM addresses WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [id, req.user.userId]
      );
      if (existing.rows.length === 0) return null;

      if (value.is_default) {
        await client.query('UPDATE addresses SET is_default = FALSE WHERE user_id = $1 AND is_default', [
          req.user.userId,
        ]);
      }

      const updated = await client.query(
        `UPDATE addresses SET
           label = $3, recipient_name = $4, phone = $5, address_line = $6, ward = $7,
           district = $8, city = $9, postal_code = $10, country = $11,
           is_default = (is_default OR $12), updated_at = NOW()
         WHERE id = $1 AND user_id = $2
         RETURNING ${COLUMNS}`,
        [
          id, req.user.userId, value.label, value.recipient_name, value.phone, value.address_line,
          value.ward, value.district, value.city, value.postal_code, value.country, value.is_default,
        ]
      );
      return updated.rows[0];
    });

    if (!address) return notFound(res);
    return res.status(200).json({ success: true, address });
  } catch (error) {
    return serverError(res, error, 'UpdateAddress Controller Error');
  }
};

/**
 * POST /api/auth/addresses/:id/default
 */
export const setDefaultAddress = async (req, res) => {
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) return notFound(res);

  try {
    const address = await withTransaction(async (client) => {
      const existing = await client.query(
        'SELECT id FROM addresses WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [id, req.user.userId]
      );
      if (existing.rows.length === 0) return null;

      await client.query('UPDATE addresses SET is_default = FALSE WHERE user_id = $1 AND is_default', [
        req.user.userId,
      ]);
      const updated = await client.query(
        `UPDATE addresses SET is_default = TRUE, updated_at = NOW()
         WHERE id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
        [id, req.user.userId]
      );
      return updated.rows[0];
    });

    if (!address) return notFound(res);
    return res.status(200).json({ success: true, address });
  } catch (error) {
    return serverError(res, error, 'SetDefaultAddress Controller Error');
  }
};

/**
 * DELETE /api/auth/addresses/:id
 * Deleting the default address promotes the most recently added remaining one.
 */
export const deleteAddress = async (req, res) => {
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) return notFound(res);

  try {
    const deleted = await withTransaction(async (client) => {
      const removed = await client.query(
        'DELETE FROM addresses WHERE id = $1 AND user_id = $2 RETURNING is_default',
        [id, req.user.userId]
      );
      if (removed.rows.length === 0) return false;

      if (removed.rows[0].is_default) {
        await client.query(
          `UPDATE addresses SET is_default = TRUE, updated_at = NOW()
           WHERE id = (
             SELECT id FROM addresses WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1
           )`,
          [req.user.userId]
        );
      }
      return true;
    });

    if (!deleted) return notFound(res);
    return res.status(200).json({ success: true, message: 'Address deleted.' });
  } catch (error) {
    return serverError(res, error, 'DeleteAddress Controller Error');
  }
};

