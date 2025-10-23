const db = require('../config/db');

const getBooksPage = async (req, res, next) => {
    const { query: searchQuery, searchBy, sortedBy, sortOrder } = req.query;
    const sortedByWithDefault = req.query.sortBy || 'title';
    const sortOrderWithDefault = req.query.sortOrder || 'asc';

    try {
        const params = [];
        const whereClauses = [];

        if (searchQuery && String(searchQuery).trim() !== '') {
            const q = `%${String(searchQuery).trim()}%`;
            if (searchBy === 'author') {
                params.push(q);
                whereClauses.push(`auth.author ILIKE $${params.length}`);
            } else if (searchBy === 'category') {
                params.push(q);
                whereClauses.push(`cat.categories ILIKE $${params.length}`);
            } else {
                params.push(q);
                whereClauses.push(`b.title ILIKE $${params.length}`);
            }
        }

        const sortMap = {
            title: 'b.title',
            author: 'auth.author',
            categories: 'cat.categories',
            total_quantity: 'COALESCE(cnt.total_quantity, 0)',
            available_quantity: 'COALESCE(cnt.available_quantity, 0)'
        };
        const safeSortBy = sortMap[sortedByWithDefault] || sortMap.title;
        const safeOrder = (String(sortOrderWithDefault).toLowerCase() === 'desc') ? 'DESC' : 'ASC';

        const { rows } = await db.pool.query(`
            WITH cnt AS (
                SELECT b.book_id,
                        COUNT(c.copy_id) AS total_quantity,
                        COUNT(*) FILTER (WHERE c.is_available) AS available_quantity
                FROM "Book" b
                LEFT JOIN "BookCopy" c ON c.book_id = b.book_id
                GROUP BY b.book_id
            ),
            auth AS (
                SELECT ba.book_id,
                        STRING_AGG(a.name, ', ' ORDER BY a.name) AS author
                FROM "BookAuthor" ba
                JOIN "Author" a ON a.author_id = ba.author_id
                GROUP BY ba.book_id
            ),
            cat AS (
                SELECT bc.book_id,
                        STRING_AGG(c.name, ', ' ORDER BY c.name) AS categories
                FROM "BookCategory" bc
                JOIN "Category" c ON c.category_id = bc.category_id
                GROUP BY bc.book_id
            )
            SELECT b.book_id AS id,
                b.title,
                COALESCE(auth.author, '') AS author,
                COALESCE(cat.categories, '') AS categories,
                COALESCE(cnt.total_quantity, 0) AS total_quantity,
                COALESCE(cnt.available_quantity, 0) AS available_quantity
            FROM "Book" b
            LEFT JOIN cnt  ON cnt.book_id  = b.book_id
            LEFT JOIN auth ON auth.book_id = b.book_id
            LEFT JOIN cat  ON cat.book_id  = b.book_id
            ${whereClauses.length ? 'WHERE ' + whereClauses.join(' AND ') : ''}
            ORDER BY ${safeSortBy} ${safeOrder}, b.book_id ASC
        `, params);

        const books = rows.map(r => ({
            id: r.id,
            title: r.title,
            author: r.author,
            categories: r.categories,
            total_quantity: Number(r.total_quantity),
            available_quantity: Number(r.available_quantity)
        }));

        res.render('pages/books', {
            title: 'All Books',
            books,
            sortBy: sortedByWithDefault,
            sortOrder: sortOrderWithDefault,
            query: searchQuery,
            searchBy: searchBy
        });
    } catch (err) {
        next(err);
    }
};

const getAddBookPage = async (req, res, next) => {
    try {
        const categories = await db.pool.query(`
            SELECT category_id AS id, name
            FROM "Category"
            ORDER BY name
        `);
        const authors = await db.pool.query(`
            SELECT author_id AS id, name
            FROM "Author"
            ORDER BY name
        `);

        res.render('pages/add-book', {
            title: 'Add New Book',
            categories: categories.rows,
            authors: authors.rows,
        });
    } catch (err) {
        next(err);
    }
};

const postAddBook = async (req, res, next) => {
    const { title, authors, quantity, categories } = req.body;

    try {
        const toArray = (v) => {
            if (Array.isArray(v)) return v.flatMap(x => String(x).split(',')).map(s => s.trim()).filter(Boolean);
            if (typeof v === 'string') return v.split(',').map(s => s.trim()).filter(Boolean);
            return [];
        };

        const splitIdsAndNames = (arr) => {
            const ids = [];
            const names = [];
            for (const item of arr) {
                const m = /^id\s*:\s*(\d+)$/i.exec(item);
                if (m) ids.push(Number(m[1]));
                else names.push(item);
            }
            return { ids: [...new Set(ids)], names: [...new Set(names.map(s => s.trim()).filter(Boolean))] };
        };

        const authorInput = toArray(authors);
        const categoryInput = toArray(categories);
        const { ids: authorIds, names: authorNames } = splitIdsAndNames(authorInput);
        const { ids: categoryIds, names: categoryNames } = splitIdsAndNames(categoryInput);
        const qty = Math.max(0, Number(quantity) || 0);

        await db.pool.query('BEGIN');

        const bookRes = await db.pool.query(`
                INSERT INTO "Book"(title)
                VALUES ($1)
                RETURNING book_id
            `, [String(title || '').trim()]
        );
        const bookId = bookRes.rows[0].book_id;

        for (const aid of authorIds) {
            await db.pool.query(`
                    INSERT INTO "BookAuthor"(book_id, author_id) VALUES ($1, $2)
                    ON CONFLICT DO NOTHING
                `, [bookId, aid]
            );
        }

        for (const nameRaw of authorNames) {
            const name = nameRaw.trim();
            if (!name) continue;
            const found = await db.pool.query(`
                    SELECT author_id
                    FROM "Author"
                    WHERE LOWER(name) = LOWER($1)
                `, [name]
            );
            let authorId;
            if (found.rows.length) {
                authorId = found.rows[0].author_id;
            } else {
                const ins = await db.pool.query(`
                    INSERT INTO "Author"(name)
                    VALUES ($1)
                    RETURNING author_id
                `, [name]);
                authorId = ins.rows[0].author_id;
            }
            await db.pool.query(`
                    INSERT INTO "BookAuthor"(book_id, author_id)
                    VALUES ($1, $2)
                    ON CONFLICT DO NOTHING
                `, [bookId, authorId]
            );
        }

        for (const cid of categoryIds) {
            await db.pool.query(`
                    INSERT INTO "BookCategory"(book_id, category_id)
                    VALUES ($1, $2)
                    ON CONFLICT DO NOTHING
                `, [bookId, cid]
            );
        }

        for (const nameRaw of categoryNames) {
            const name = nameRaw.trim();
            if (!name) continue;
            const found = await db.pool.query(`
                    SELECT category_id FROM "Category"
                    WHERE LOWER(name) = LOWER($1)
                `, [name]
            );
            let categoryId;
            if (found.rows.length) {
                categoryId = found.rows[0].category_id;
            } else {
                const ins = await db.pool.query(`
                        INSERT INTO "Category"(name)
                        VALUES ($1)
                        RETURNING category_id
                    `, [name]
                );
                categoryId = ins.rows[0].category_id;
            }
            await db.pool.query(`
                    INSERT INTO "BookCategory"(book_id, category_id)
                    VALUES ($1, $2)
                    ON CONFLICT DO NOTHING
                `, [bookId, categoryId]
            );
        }

        if (qty > 0) {
            await db.pool.query(`
                    INSERT INTO "BookCopy"(book_id, is_available)
                    SELECT $1, TRUE
                    FROM generate_series(1, $2)
                `, [bookId, qty]
            );
        }

        await db.pool.query('COMMIT');
        res.redirect('/books');
    } catch (err) {
        try { await db.pool.query('ROLLBACK'); } catch (_) { }
        next(err);
    }
};

const postDeleteBookInstance = async (req, res, next) => {
    const bookInstanceId = Number(req.params.id);

    try {
        await db.pool.query('BEGIN');

        const copy = await db.pool.query(`
                SELECT copy_id, book_id
                FROM "BookCopy"
                WHERE copy_id = $1
            `, [bookInstanceId]
        );
        if (copy.rows.length === 0) {
            await db.pool.query('ROLLBACK');
            return res.redirect('/books');
        }
        const bookId = copy.rows[0].book_id;

        await db.pool.query(`
                DELETE FROM "BookCopy"
                WHERE copy_id = $1
            `, [bookInstanceId]
        );

        const remain = await db.pool.query(`
                SELECT COUNT(*)::int AS cnt
                FROM "BookCopy"
                WHERE book_id = $1
            `, [bookId]
        );

        if (remain.rows[0].cnt === 0) {
            await db.pool.query(`
                    DELETE FROM "BookAuthor"
                    WHERE book_id = $1
                `, [bookId]
            );
            await db.pool.query(`
                    DELETE FROM "BookCategory"
                    WHERE book_id = $1
            `, [bookId]);
            await db.pool.query(`
                    DELETE FROM "Book"
                    WHERE book_id = $1
            `, [bookId]);
        }

        await db.pool.query('COMMIT');
        res.redirect('/books');
    } catch (err) {
        next(err);
    }
};

const postBorrowBook = async (req, res, next) => {
    const bookInstanceId = Number(req.params.id);
    const userId = req.session.userId;

    if (!userId) {
        return res.redirect('/login');
    }

    try {
        await db.pool.query('BEGIN');

        const countActive = await db.pool.query(`
                SELECT COUNT(*)::int AS cnt
                FROM "Loan"
                WHERE account_id = $1 AND returned_at IS NULL
            `, [userId]
        );
        if (countActive.rows[0].cnt >= 3) {
            const err = new Error('borrowing limit 3');
            err.status = 400;
            console.log('더 이상 책을 빌릴 수 없습니다.');
            await db.pool.query('ROLLBACK');
            return next(err);
        }

        const hasOverdue = await db.pool.query(`
                SELECT 1
                FROM "Loan"
                WHERE account_id = $1
                    AND returned_at IS NULL
                    AND due_at < NOW()
                LIMIT 1
            `, [userId]
        );
        if (hasOverdue.rows.length > 0) {
            const err = new Error('overdue user cannot borrow');
            err.status = 400;
            console.log('연체 상태에서는 대출할 수 없습니다.');
            await db.pool.query('ROLLBACK');
            return next(err);
        }

        const copy = await db.pool.query(`
                SELECT copy_id, book_id, is_available
                FROM "BookCopy"
                WHERE copy_id = $1
                FOR UPDATE
            `, [bookInstanceId]
        );
        if (copy.rows.length === 0 || !copy.rows[0].is_available) {
            const err = new Error('not available');
            err.status = 400;
            console.log('책을 빌릴 수 없습니다.');
            await db.pool.query('ROLLBACK');
            return next(err);
        }

        const bookId = copy.rows[0].book_id;
        const alreadyBorrowedSameBook = await db.pool.query(`
                SELECT 1
                FROM "Loan" l
                JOIN "BookCopy" c ON c.copy_id = l.copy_id
                WHERE l.account_id = $1
                    AND l.returned_at IS NULL
                    AND c.book_id = $2
                LIMIT 1
            `, [userId, bookId]
        );
        if (alreadyBorrowedSameBook.rows.length > 0) {
            const err = new Error('already borrowed same book');
            err.status = 400;
            console.log('동일한 도서를 2권 이상 대출할 수 없습니다.');
            await db.pool.query('ROLLBACK');
            return next(err);
        }

        await db.pool.query(`
                UPDATE "BookCopy"
                SET is_available = FALSE
                WHERE copy_id = $1
            `, [bookInstanceId]
        );

        const dueAt = await db.pool.query(`SELECT NOW() + INTERVAL '7 days' AS due_at`);
        await db.pool.query(`
                INSERT INTO "Loan"(account_id, copy_id, loaned_at, due_at)
                VALUES ($1, $2, NOW(), $3)
            `, [userId, bookInstanceId, dueAt.rows[0].due_at]
        );

        await db.pool.query('COMMIT');
        res.redirect('/books');
    } catch (err) {
        next(err);
    }
};

const postReturnBook = async (req, res, next) => {
    const borrowingId = Number(req.params.id);
    const userId = req.session.userId;

    if (!userId) {
        return res.redirect('/login');
    }

    try {
        await db.pool.query('BEGIN');

        const loan = await db.pool.query(`
                SELECT loan_id, account_id, copy_id
                FROM "Loan"
                WHERE loan_id = $1 AND returned_at IS NULL
                FOR UPDATE
            `, [borrowingId]
        );

        if (loan.rows.length === 0 || loan.rows[0].account_id !== userId) {
            const err = new Error('not borrowed');
            err.status = 400;
            console.log('대출 내역이 없습니다.');
            await db.pool.query('ROLLBACK');
            return next(err);
        }

        const copyId = loan.rows[0].copy_id;

        await db.pool.query(`
            UPDATE "Loan"
            SET returned_at = NOW()
            WHERE loan_id = $1
            `, [borrowingId]
        );
        await db.pool.query(`
            UPDATE "BookCopy"
            SET is_available = TRUE
            WHERE copy_id = $1
            `, [copyId]
        );

        await db.pool.query('COMMIT');
        res.redirect('/borrowings');
    } catch (err) {
        next(err);
    }
};

const getBookInstances = async (req, res, next) => {
    const bookId = Number(req.params.id);

    try {
        const { rows } = await db.pool.query(`
                SELECT c.copy_id AS id, c.book_id, l.loan_id AS borrowing_id, a.login_id AS borrowed_by,
                TO_CHAR(l.loaned_at, 'YYYY.MM.DD') AS borrow_date,
                CASE WHEN l.loan_id IS NOT NULL THEN 'borrowed' ELSE 'available' END AS status
                FROM "BookCopy" c
                LEFT JOIN "Loan" l
                ON l.copy_id = c.copy_id
                AND l.returned_at IS NULL
                LEFT JOIN "Account" a
                ON a.account_id = l.account_id
                WHERE c.book_id = $1
                ORDER BY c.copy_id
            `, [bookId]
        );
        res.json(rows);
    } catch (err) {
        next(err);
    }
};

module.exports = {
    getBooksPage,
    getAddBookPage,
    postAddBook,
    postDeleteBookInstance,
    postBorrowBook,
    postReturnBook,
    getBookInstances
};