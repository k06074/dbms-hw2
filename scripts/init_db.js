const db = require('../config/db');

const initDB = async () => {
  try {
    await db.pool.query('BEGIN');

    console.log('Deleting existing tables...');

    const dropOrder = [
      'Review',
      'Fine',
      'Loan',
      'BookCopy',
      'BookCategory',
      'BookAuthor',
      'Category',
      'Author',
      'Book',
      'Account',
    ];

    for (const table of dropOrder) {
      await db.pool.query(`DROP TABLE IF EXISTS "${table}" CASCADE`);
    }

    console.log('Creating new tables...');

    await db.pool.query(`
      CREATE TABLE "Account" (
        account_id     INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        login_id       VARCHAR(50)  NOT NULL UNIQUE,
        password_hash  VARCHAR(255) NOT NULL,
        is_admin       BOOLEAN      NOT NULL DEFAULT FALSE,
        student_no     CHAR(10)
      );
    `);

    await db.pool.query(`
      CREATE TABLE "Book" (
        book_id  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        title    VARCHAR(255) NOT NULL
      );
    `);

    await db.pool.query(`
      CREATE TABLE "Author" (
        author_id  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        name       VARCHAR(100) NOT NULL
      );
    `);

    await db.pool.query(`
      CREATE TABLE "Category" (
        category_id  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        name         VARCHAR(100) NOT NULL
      );
    `);

    await db.pool.query(`
      CREATE TABLE "BookCopy" (
        copy_id       INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        book_id       INTEGER NOT NULL REFERENCES "Book"(book_id) ON DELETE RESTRICT ON UPDATE CASCADE,
        is_available  BOOLEAN NOT NULL DEFAULT TRUE
      );
    `);

    await db.pool.query(`
      CREATE TABLE "BookAuthor" (
        book_id    INTEGER NOT NULL REFERENCES "Book"(book_id) ON DELETE CASCADE ON UPDATE CASCADE,
        author_id  INTEGER NOT NULL REFERENCES "Author"(author_id) ON DELETE RESTRICT ON UPDATE CASCADE,
        PRIMARY KEY (book_id, author_id)
      );
    `);

    await db.pool.query(`
      CREATE TABLE "BookCategory" (
        book_id      INTEGER NOT NULL REFERENCES "Book"(book_id) ON DELETE CASCADE ON UPDATE CASCADE,
        category_id  INTEGER NOT NULL REFERENCES "Category"(category_id) ON DELETE RESTRICT ON UPDATE CASCADE,
        PRIMARY KEY (book_id, category_id)
      );
    `);

    await db.pool.query(`
      CREATE TABLE "Loan" (
        loan_id     INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        account_id  INTEGER  NOT NULL REFERENCES "Account"(account_id) ON DELETE RESTRICT ON UPDATE CASCADE,
        copy_id     INTEGER  NOT NULL REFERENCES "BookCopy"(copy_id) ON DELETE RESTRICT ON UPDATE CASCADE,
        loaned_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        due_at      TIMESTAMP NOT NULL,
        returned_at TIMESTAMP NULL
      );
    `);

    await db.pool.query(`
      CREATE TABLE "Fine" (
        fine_id    INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        account_id INTEGER NOT NULL REFERENCES "Account"(account_id) ON DELETE RESTRICT ON UPDATE CASCADE,
        loan_id    INTEGER NOT NULL REFERENCES "Loan"(loan_id)       ON DELETE RESTRICT ON UPDATE CASCADE,
        amount     NUMERIC(10,2) NOT NULL,
        is_paid    BOOLEAN NOT NULL DEFAULT FALSE
      );
    `);

    await db.pool.query(`
      CREATE TABLE "Review" (
        review_id   INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        account_id  INTEGER NOT NULL REFERENCES "Account"(account_id) ON DELETE RESTRICT ON UPDATE CASCADE,
        book_id     INTEGER NOT NULL REFERENCES "Book"(book_id)       ON DELETE RESTRICT ON UPDATE CASCADE,
        rating      SMALLINT NOT NULL,
        CONSTRAINT uk_review_account_book UNIQUE (account_id, book_id),
        CONSTRAINT ck_review_rating CHECK (rating BETWEEN 1 AND 5)
      );
    `);

    await db.pool.query(`CREATE INDEX IF NOT EXISTS idx_bookcopy_book_id       ON "BookCopy"(book_id);`);
    await db.pool.query(`CREATE INDEX IF NOT EXISTS idx_bookauthor_author      ON "BookAuthor"(author_id);`);
    await db.pool.query(`CREATE INDEX IF NOT EXISTS idx_bookcategory_category  ON "BookCategory"(category_id);`);
    await db.pool.query(`CREATE INDEX IF NOT EXISTS idx_loan_account           ON "Loan"(account_id);`);
    await db.pool.query(`CREATE INDEX IF NOT EXISTS idx_loan_copy              ON "Loan"(copy_id);`);
    await db.pool.query(`CREATE INDEX IF NOT EXISTS idx_loan_due_at            ON "Loan"(due_at);`);
    await db.pool.query(`CREATE INDEX IF NOT EXISTS idx_fine_account           ON "Fine"(account_id);`);
    await db.pool.query(`CREATE INDEX IF NOT EXISTS idx_fine_loan              ON "Fine"(loan_id);`);
    await db.pool.query(`CREATE INDEX IF NOT EXISTS idx_review_book            ON "Review"(book_id);`);

    await db.pool.query('COMMIT');
    console.log('Database initialization completed successfully.');
  } catch (err) {
    try { await db.pool.query('ROLLBACK'); } catch (_) {}
    console.error('Database initialization failed:', err);
  } finally {
    db.pool.end();
  }
};

initDB();
