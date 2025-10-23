const db = require('../config/db');

const getUsersPage = async (req, res, next) => {
    const { searchBy, query } = req.query;

    try {
        let where = [];
        let params = [];

        if (query && String(query).trim() !== '') {
            const q = String(query).trim();

            if (searchBy === 'username') {
                params.push(`%${q}%`);
                where.push(`login_id ILIKE $${params.length}`);
            } else if (searchBy === 'role') {
                const qLower = q.toLowerCase();
                if (qLower === 'admin' || qLower === 'user') {
                    params.push(qLower === 'admin');
                    where.push(`is_admin = $${params.length}`);
                } else {
                    return res.render('pages/users', {
                        title: 'User Management',
                        users: [],
                        searchBy,
                        query
                    });
                }
            }else {
                params.push(`%${q}%`);
                where.push(`login_id ILIKE $${params.length}`);
            }
        }

        const sql = `
            SELECT account_id, login_id, is_admin
            FROM "Account"
            ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
            ORDER BY account_id
        `;
        const result = await db.pool.query(sql, params);

        const users = result.rows.map(r => ({
            id: r.account_id,
            username: r.login_id,
            role: r.is_admin ? 'admin' : 'user'
        }));

        res.render('pages/users', {
            title: 'User Management',
            users,
            searchBy,
            query
        });
    } catch (err) {
        next(err);
    }
};

module.exports = {
    getUsersPage
};
