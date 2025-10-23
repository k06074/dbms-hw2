const db = require('../config/db');

const getCategoriesPage = async (req, res, next) => {
    try {
        const { rows } = await db.pool.query(`
            SELECT category_id, name
            FROM "Category"
            ORDER BY category_id
        `);

        const categories = rows.map(r => ({
            id: r.category_id,
            name: r.name,
        }));

        res.render('pages/categories', {
            title: 'Category Management',
            categories,
        });
    } catch (err) {
        next(err);
    }
};

const postDeleteCategory = async (req, res, next) => {
    const categoryId = Number(req.params.id);
    try {
        await db.pool.query('BEGIN');
        await db.pool.query(`DELETE FROM "BookCategory" WHERE category_id = $1`, [categoryId]);
        await db.pool.query(`DELETE FROM "Category"     WHERE category_id = $1`, [categoryId]);
        await db.pool.query('COMMIT');

        res.redirect('/categories');
    } catch (err) {
        next(err);
    }
};


const postAddCategory = async (req, res, next) => {
    const name = (req.body.name || '').trim();

    try {
        const exists = await db.pool.query(
            `SELECT 1 FROM "Category" WHERE LOWER(name) = LOWER($1)`,
            [name]
        );

        if (exists.rows.length > 0) {
            const { rows } = await db.pool.query(`SELECT category_id, name FROM "Category" ORDER BY category_id`);
            return res.render('pages/categories', {
                title: 'Category Management',
                categories: rows.map(r => ({ id: r.category_id, name: r.name })),
            });
        }

        await db.pool.query(
            `INSERT INTO "Category" (name) VALUES ($1)`,
            [name]
        );

        res.redirect('/categories');
    } catch (err) {
        next(err);
    }
};

module.exports = {
    getCategoriesPage,
    postDeleteCategory,
    postAddCategory,
};