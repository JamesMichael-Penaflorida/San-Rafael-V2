
const sql = require("mssql/msnodesqlv8");

const config = {
    server: "JAHAMES\\SQLEXPRESS",
    database: "SanRafaelHealthCenterDB",

    options: {
        trustedConnection: true,
        trustServerCertificate: true
    },

    pool: {
        max: 10,
        min: 0,
        idleTimeoutMillis: 30000
    }
};

let poolPromise;

function getPool() {
    if (!poolPromise) {
        poolPromise = new sql.ConnectionPool(config)
            .connect()
            .catch(error => {
                poolPromise = null;
                throw error;
            });
    }

    return poolPromise;
}

module.exports = {
    sql,
    getPool
};
