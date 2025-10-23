const db = require('../config/db');
const adminCode = '2018008195'; // 관리자 코드

const getLoginPage = (req, res) => {
    const error = req.session.error;
    req.session.error = null;
    res.render('pages/login', { title: 'Login', error });
};

const getRegisterPage = (req, res) => {
    const error = req.session.error;
    req.session.error = null;
    res.render('pages/register', { title: 'Register', error });
};

const logoutAndGetHomePage = (req, res, next) => {
    req.session.destroy(err => {
        if (err) {
            return next(err);
        }
        res.redirect('/');
    });
};

const postLogin = async (req, res, next) => {
    const { username, password } = req.body;
    try {
        const result = await db.pool.query(
            `SELECT account_id, login_id, password_hash, is_admin
            FROM "Account"
            WHERE login_id = $1`,
            [username]
        );

        console.log(result.rows);

        if (result.rows.length === 0) {
            console.log('존재하지 않는 사용자입니다.');
            return res.redirect('/login');
        }

        const user = result.rows[0];

        if (user.password_hash !== password) {
            console.log('비밀번호가 일치하지 않습니다.');
            return res.redirect('/login');
        }

        req.session.userId = user.account_id;
        req.session.username = user.login_id;
        req.session.role = user.is_admin ? 'admin' : 'user';

        res.redirect('/');
    } catch (err) {
        return next(err);
    }
};

const postRegister = async (req, res, next) => {
    const { username, password, role, admin_code } = req.body;

    try {
        let isAdmin = false;

        if (role === 'admin') {
            if (admin_code !== adminCode) {
                console.log('관리자 코드가 올바르지 않습니다.');
                return res.redirect('/register');
            }
            isAdmin = true;
        }

        const existing = await db.pool.query(
            `SELECT account_id FROM "Account" WHERE login_id = $1`,
            [username]
        );

        if (existing.rows.length > 0) {
            console.log('이미 존재하는 사용자입니다.');
            return res.redirect('/register');
        }

        await db.pool.query(
            `INSERT INTO "Account" (login_id, password_hash, is_admin)
            VALUES ($1, $2, $3)`,
            [username, password, isAdmin]
        );
        res.redirect('/login');
    } catch (err) {
        return next(err);
    }
};

module.exports = {
    getLoginPage,
    getRegisterPage,
    logoutAndGetHomePage,
    postLogin,
    postRegister,
};