import { query, withTransaction } from '../config/db.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE_REGEX = /^\+?[0-9][0-9\s.-]{7,19}$/;
const STATUSES = ['pending', 'approved', 'rejected'];

const APPLICATION_COLUMNS = `id, user_id, shop_name, description, phone, business_address, tax_code,
  status, review_note, reviewed_at, created_at`;

const text = (value) => (typeof value === 'string' ? value.trim() : '');

const serverError = (res, error, label) => {
  console.error(`[${label}]:`, error);
  return res.status(500).json({ success: false, message: 'Server error while handling seller application.' });
};

/**
 * POST /api/auth/seller/apply   (customer)
 * Creates a PENDING shop application that an admin has to review.
 */
export const applyForSeller = async (req, res) => {
  const errors = {};
  const value = {
    shop_name: text(req.body?.shop_name),
    description: text(req.body?.description),
    phone: text(req.body?.phone),
    business_address: text(req.body?.business_address),
    tax_code: text(req.body?.tax_code) || null,
  };

  if (value.shop_name.length < 3) errors.shop_name = 'Shop name must be at least 3 characters.';
  else if (value.shop_name.length > 150) errors.shop_name = 'Shop name must be at most 150 characters.';
  if (value.description.length < 10) errors.description = 'Please describe your shop (at least 10 characters).';
  else if (value.description.length > 2000) errors.description = 'Description must be at most 2000 characters.';
  if (!PHONE_REGEX.test(value.phone)) errors.phone = 'A valid contact phone number is required.';
  if (!value.business_address) errors.business_address = 'Business address is required.';
  else if (value.business_address.length > 255) errors.business_address = 'Must be at most 255 characters.';
  if (value.tax_code && value.tax_code.length > 50) errors.tax_code = 'Must be at most 50 characters.';

  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ success: false, message: 'Please correct the highlighted fields.', errors });
  }

  try {
    // Role from the database (the token's role may be stale right after an approval)
    const userResult = await query('SELECT role FROM users WHERE id = $1 LIMIT 1', [req.user.userId]);
    const role = userResult.rows[0]?.role;

    if (role === 'seller') {
      return res.status(409).json({ success: false, message: 'Your account is already a seller account.' });
    }
    if (role !== 'customer') {
      return res.status(403).json({ success: false, message: 'This account type cannot apply as a seller.' });
    }

    const inserted = await query(
      `INSERT INTO seller_applications (user_id, shop_name, description, phone, business_address, tax_code)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${APPLICATION_COLUMNS}`,
      [req.user.userId, value.shop_name, value.description, value.phone, value.business_address, value.tax_code]
    );

    return res.status(201).json({ success: true, application: inserted.rows[0] });
  } catch (error) {
    // Unique partial index: only one PENDING application per user
    if (error.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'You already have an application waiting for review.',
      });
    }
    return serverError(res, error, 'ApplyForSeller Controller Error');
  }
};

/**
 * GET /api/auth/seller/application   (any signed in user)
 * Latest application of the current user (or null).
 */
export const getMyApplication = async (req, res) => {
  try {
    const result = await query(
      `SELECT ${APPLICATION_COLUMNS} FROM seller_applications
       WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [req.user.userId]
    );
    return res.status(200).json({ success: true, application: result.rows[0] || null });
  } catch (error) {
    return serverError(res, error, 'GetMyApplication Controller Error');
  }
};

/**
 * GET /api/auth/admin/seller-applications?status=pending&limit=20&offset=0   (admin)
 */
export const listApplications = async (req, res) => {
  try {
    const status = STATUSES.includes(req.query.status) ? req.query.status : 'pending';
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

    const result = await query(
      `SELECT a.id, a.user_id, a.shop_name, a.description, a.phone, a.business_address, a.tax_code,
              a.status, a.review_note, a.reviewed_at, a.created_at,
              u.full_name AS applicant_name, u.email AS applicant_email
       FROM seller_applications a
       JOIN users u ON u.id = a.user_id
       WHERE a.status = $1
       ORDER BY a.created_at ASC
       LIMIT $2 OFFSET $3`,
      [status, limit, offset]
    );

    return res.status(200).json({ success: true, applications: result.rows });
  } catch (error) {
    return serverError(res, error, 'ListApplications Controller Error');
  }
};

/**
 * Shared approve / reject logic. Locks the application row so that two admins cannot
 * review the same application at the same time.
 */
const reviewApplication = async (req, res, { approve }) => {
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) {
    return res.status(404).json({ success: false, message: 'Application not found.' });
  }

  const note = text(req.body?.note);
  if (!approve && note.length < 3) {
    return res.status(400).json({ success: false, message: 'A reason is required to reject an application.' });
  }
  if (note.length > 1000) {
    return res.status(400).json({ success: false, message: 'Note must be at most 1000 characters.' });
  }

  try {
    const outcome = await withTransaction(async (client) => {
      const found = await client.query(
        'SELECT id, user_id, status FROM seller_applications WHERE id = $1 FOR UPDATE',
        [id]
      );
      if (found.rows.length === 0) return { error: 404 };
      if (found.rows[0].status !== 'pending') return { error: 409 };

      const updated = await client.query(
        `UPDATE seller_applications
         SET status = $2, review_note = $3, reviewed_by = $4, reviewed_at = NOW()
         WHERE id = $1
         RETURNING ${APPLICATION_COLUMNS}`,
        [id, approve ? 'approved' : 'rejected', note || null, req.user.userId]
      );

      if (approve) {
        await client.query(`UPDATE users SET role = 'seller' WHERE id = $1 AND role = 'customer'`, [
          found.rows[0].user_id,
        ]);
      }

      return { application: updated.rows[0] };
    });

    if (outcome.error === 404) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }
    if (outcome.error === 409) {
      return res.status(409).json({ success: false, message: 'This application has already been reviewed.' });
    }

    return res.status(200).json({ success: true, application: outcome.application });
  } catch (error) {
    return serverError(res, error, approve ? 'ApproveApplication Controller Error' : 'RejectApplication Controller Error');
  }
};

/** POST /api/auth/admin/seller-applications/:id/approve   (admin) */
export const approveApplication = (req, res) => reviewApplication(req, res, { approve: true });

/** POST /api/auth/admin/seller-applications/:id/reject   (admin, body: { note }) */
export const rejectApplication = (req, res) => reviewApplication(req, res, { approve: false });

