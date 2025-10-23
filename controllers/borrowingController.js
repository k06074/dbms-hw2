const db = require('../config/db');

async function upsertOverdueFinesForUser(userId) {
  const overdue = await db.pool.query(`
      SELECT l.loan_id,
      GREATEST(0, (CURRENT_DATE - l.due_at::date))::int AS days_overdue
      FROM "Loan" l
      WHERE l.account_id = $1
        AND l.returned_at IS NULL
        AND l.due_at::date < CURRENT_DATE
    `, [userId]
  );

  for (const row of overdue.rows) {
    const amount = row.days_overdue * 100;

    const existing = await db.pool.query(`
        SELECT fine_id, is_paid
        FROM "Fine"
        WHERE account_id = $1 AND loan_id = $2
        ORDER BY fine_id DESC
        LIMIT 1
      `, [userId, row.loan_id]
    );

    if (existing.rows.length === 0) {
      await db.pool.query(`
          INSERT INTO "Fine"(account_id, loan_id, amount, is_paid)
          VALUES ($1, $2, $3, FALSE)
        `, [userId, row.loan_id, amount]
      );
    } else if (existing.rows[0].is_paid === false) {
      await db.pool.query(`
          UPDATE "Fine"
          SET amount = $1
          WHERE fine_id = $2
        `, [amount, existing.rows[0].fine_id]
      );
    }
  }
}

const getBorrowingsPage = async (req, res, next) => {
  const userId = req.session.userId;
  if (!userId) return res.redirect('/login');

  try {
    await db.pool.query('BEGIN');

    await upsertOverdueFinesForUser(userId);

    const { rows } = await db.pool.query(`
        WITH auth AS (
          SELECT ba.book_id, STRING_AGG(a.name, ', ' ORDER BY a.name) AS author
          FROM "BookAuthor" ba
          JOIN "Author" a ON a.author_id = ba.author_id
          GROUP BY ba.book_id
        )
        SELECT
          l.loan_id AS id,
          l.copy_id AS book_instance_id,
          b.title AS book_title,
          COALESCE(auth.author, '') AS book_author,
          TO_CHAR(l.loaned_at, 'YYYY.MM.DD') AS borrow_date,
          CASE WHEN l.returned_at IS NOT NULL
              THEN TO_CHAR(l.returned_at, 'YYYY.MM.DD')
              ELSE NULL END AS return_date,
          CASE WHEN l.returned_at IS NULL THEN 'borrowed' ELSE 'returned' END AS status,
          r.rating AS user_rating,
          f.fine_id AS fine_id,
          COALESCE(f.amount, 0)::int AS fine_amount,
          f.is_paid AS is_paid
        FROM "Loan" l
        JOIN "BookCopy" c ON c.copy_id = l.copy_id
        JOIN "Book" b ON b.book_id = c.book_id
        LEFT JOIN auth ON auth.book_id = b.book_id
        LEFT JOIN "Review" r
          ON r.book_id = b.book_id AND r.account_id = $1
        LEFT JOIN "Fine" f
          ON f.loan_id = l.loan_id AND f.account_id = $1
        WHERE l.account_id = $1
        ORDER BY l.loaned_at DESC, l.loan_id DESC
      `, [userId]
    );

    const sumRes = await db.pool.query(`
        SELECT COALESCE(SUM(amount), 0)::int AS total_unpaid 
        FROM "Fine" 
        WHERE account_id = $1 AND is_paid = FALSE
      `, [userId]
    );

    await db.pool.query('COMMIT');

    res.render('pages/borrowings', {
      title: 'My Borrowing History',
      borrowings: rows,
      totalUnpaid: sumRes.rows[0].total_unpaid
    });
  } catch (err) {
    try { await db.pool.query('ROLLBACK'); } catch (_) { }
    next(err);
  }
};

const postPayFine = async (req, res, next) => {
  const userId = req.session.userId;
  if (!userId) return res.redirect('/login');
  const fineId = Number(req.params.id);

  try {
    const own = await db.pool.query(`
        SELECT fine_id FROM "Fine" 
        WHERE fine_id = $1 AND account_id = $2 AND is_paid = FALSE
      `, [fineId, userId]
    );
    if (own.rows.length === 0) {
      const e = new Error('Fine not found or already paid');
      e.status = 404;
      return next(e);
    }

    await db.pool.query(`
        UPDATE "Fine" SET is_paid = TRUE 
        WHERE fine_id = $1
      `, [fineId]
    );  

    res.redirect('/borrowings');
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getBorrowingsPage,
  postPayFine
};
