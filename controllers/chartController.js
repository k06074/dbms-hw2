const db = require('../config/db');

const getChartsPage = async (req, res, next) => {
    const selectedCategoryId = req.query.categoryId ? Number(req.query.categoryId) : null;

    try {
        const { rows: categories } = await db.pool.query(`
        SELECT category_id AS id, name
        FROM "Category"
        ORDER BY name
    `);

        const { rows: popularBooks } = await db.pool.query(`
            WITH recent_loans AS (
            SELECT l.loan_id, l.copy_id
            FROM "Loan" l
            WHERE l.loaned_at >= NOW() - INTERVAL '3 months'
            ),
            auth AS (
            SELECT ba.book_id, STRING_AGG(a.name, ', ' ORDER BY a.name) AS author
            FROM "BookAuthor" ba
            JOIN "Author" a ON a.author_id = ba.author_id
            GROUP BY ba.book_id
            ),
            cat AS (
            SELECT bc.book_id, STRING_AGG(c.name, ', ' ORDER BY c.name) AS categories
            FROM "BookCategory" bc
            JOIN "Category" c ON c.category_id = bc.category_id
            GROUP BY bc.book_id
            )
            SELECT b.book_id,
                b.title,
                COALESCE(auth.author, '') AS author,
                COALESCE(cat.categories, '') AS categories,
                COUNT(rl.loan_id)::int AS borrow_count
            FROM recent_loans rl
            JOIN "BookCopy" c ON c.copy_id = rl.copy_id
            JOIN "Book" b ON b.book_id = c.book_id
            LEFT JOIN auth ON auth.book_id = b.book_id
            LEFT JOIN cat  ON cat.book_id  = b.book_id
            GROUP BY b.book_id, b.title, auth.author, cat.categories
            ORDER BY borrow_count DESC, b.title ASC
            LIMIT 100;
        `);

        let popularBooksByCategory = {};
        if (selectedCategoryId && Number.isInteger(selectedCategoryId)) {
            const catInfo = await db.pool.query(`
                    SELECT name
                    FROM "Category"
                    WHERE category_id = $1
                `, [selectedCategoryId]
            );
            const categoryName = catInfo.rows[0]?.name || 'Selected';

            const { rows: catBooks } = await db.pool.query(`
                    WITH recent_loans AS (
                        SELECT l.loan_id, l.copy_id
                        FROM "Loan" l
                        WHERE l.loaned_at >= NOW() - INTERVAL '3 months'
                    ),
                    auth AS (
                        SELECT ba.book_id, STRING_AGG(a.name, ', ' ORDER BY a.name) AS author
                        FROM "BookAuthor" ba
                        JOIN "Author" a ON a.author_id = ba.author_id
                        GROUP BY ba.book_id
                    ),
                    cat AS (
                        SELECT bc.book_id, STRING_AGG(c.name, ', ' ORDER BY c.name) AS categories
                        FROM "BookCategory" bc
                        JOIN "Category" c ON c.category_id = bc.category_id
                        GROUP BY bc.book_id
                    )
                    SELECT b.book_id,
                        b.title,
                        COALESCE(auth.author, '') AS author,
                        COALESCE(cat.categories, '') AS categories,
                        COUNT(rl.loan_id)::int AS borrow_count
                    FROM recent_loans rl
                    JOIN "BookCopy" c ON c.copy_id = rl.copy_id
                    JOIN "Book" b ON b.book_id = c.book_id
                    JOIN "BookCategory" bc ON bc.book_id = b.book_id
                    LEFT JOIN auth ON auth.book_id = b.book_id
                    LEFT JOIN cat  ON cat.book_id  = b.book_id
                    WHERE bc.category_id = $1
                    GROUP BY b.book_id, b.title, auth.author, cat.categories
                    ORDER BY borrow_count DESC, b.title ASC
                    LIMIT 100;
                `, [selectedCategoryId]
            );
            popularBooksByCategory[categoryName] = catBooks;
        }

        const { rows: topRatedBooks } = await db.pool.query(`
            WITH auth AS (
                SELECT ba.book_id, STRING_AGG(a.name, ', ' ORDER BY a.name) AS author
                FROM "BookAuthor" ba
                JOIN "Author" a ON a.author_id = ba.author_id
                GROUP BY ba.book_id
            ),
            cat AS (
                SELECT bc.book_id, STRING_AGG(c.name, ', ' ORDER BY c.name) AS categories
                FROM "BookCategory" bc
                JOIN "Category" c ON c.category_id = bc.category_id
                GROUP BY bc.book_id
            )
            SELECT b.book_id,
                b.title,
                COALESCE(auth.author, '') AS author,
                COALESCE(cat.categories, '') AS categories,
                ROUND(AVG(r.rating)::numeric, 1) AS avg_rating,
                COUNT(r.*)::int AS review_count
            FROM "Book" b
            JOIN "Review" r ON r.book_id = b.book_id
            LEFT JOIN auth ON auth.book_id = b.book_id
            LEFT JOIN cat  ON cat.book_id  = b.book_id
            GROUP BY b.book_id, b.title, auth.author, cat.categories
            HAVING COUNT(r.*) >= 1
            ORDER BY avg_rating DESC, review_count DESC, b.title ASC
            LIMIT 100;
        `);

        const { rows: topBorrowers } = await db.pool.query(`
            SELECT a.account_id,
                a.login_id,
                COUNT(l.loan_id)::int AS borrow_count
            FROM "Loan" l
            JOIN "Account" a ON a.account_id = l.account_id
            WHERE l.loaned_at >= NOW() - INTERVAL '3 months'
            GROUP BY a.account_id, a.login_id
            ORDER BY borrow_count DESC, a.login_id ASC
            LIMIT 100;
        `);

        res.render('pages/charts', {
            title: 'Charts',
            popularBooks,
            popularBooksByCategory,
            categories,
            selectedCategoryId,
            topRatedBooks,
            topBorrowers
        });
    } catch (err) {
        next(err);
    }
};

module.exports = { getChartsPage };
