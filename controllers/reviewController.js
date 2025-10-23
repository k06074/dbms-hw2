const db = require('../config/db');

const addBookReview = async (req, res, next) => {
  const userId = req.session.userId;
  if (!userId) return res.redirect('/login');

  const { bookInstanceId, rating } = req.body;
  const copyId = Number(bookInstanceId);
  const score = Number(rating);

  if (isNaN(copyId) || isNaN(score) || score < 1 || score > 5) {
    const err = new Error('Invalid input');
    err.status = 400;
    return next(err);
  }

  try {
    const bookRow = await db.pool.query(
      `
      SELECT c.book_id
      FROM "BookCopy" c
      WHERE c.copy_id = $1
      `,
      [copyId]
    );

    if (bookRow.rows.length === 0) {
      const err = new Error('book copy not found');
      err.status = 404;
      return next(err);
    }

    const bookId = bookRow.rows[0].book_id;

    await db.pool.query(
      `
      INSERT INTO "Review"(account_id, book_id, rating)
      VALUES ($1, $2, $3)
      ON CONFLICT (account_id, book_id)
      DO UPDATE SET rating = EXCLUDED.rating
      `,
      [userId, bookId, score]
    );

    res.redirect('/books');
  } catch (err) {
    next(err);
  }
};


module.exports = {
  addBookReview
};