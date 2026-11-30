const jwt = require("jsonwebtoken");
const { getPool } = require("../db");

async function authenticateHealthWorker(request) {
    const cookies = request.headers.cookie || "";

    const authCookie = cookies
        .split(";")
        .map(cookie => cookie.trim())
        .find(cookie => cookie.startsWith("authToken="));

    const token = authCookie
        ? authCookie.substring("authToken=".length)
        : null;

    if (!token || !process.env.JWT_SECRET) {
        return null;
    }

    try {
        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        if (decoded.role !== "HealthWorker") {
            return null;
        }

        const userID = Number(decoded.sub);

        if (!Number.isInteger(userID) || userID <= 0) {
            return null;
        }

        const pool = await getPool();

        const result = await pool.request()
            .input("userID", userID)
            .query(`
                SELECT
                Users.UserID,
                Users.Username,
                Users.UserRole,
                Staff.StaffID
                FROM Users
                INNER JOIN Staff
                    ON Staff.UserID = Users.UserID
                WHERE Users.UserID = @userID
                AND Users.UserRole = 'HealthWorker'
                AND Users.IsActive = 1
            `);

        if (result.recordset.length === 0) {
            return null;
        }

        return result.recordset[0];

    } catch (error) {
        console.error("Health Worker authentication error:", error);
        return null;
    }
}

module.exports = { authenticateHealthWorker };