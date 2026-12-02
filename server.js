
require("dotenv").config();

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const { sql, getPool } = require("./db");
const { handlePatientRoutes } = require("./patient/patient-routes");
const { handleAppointmentRoutes } = require("./patient/appointment-routes");
const { authenticatePatient } = require("./patient/patient-auth");    
const { handleHealthWorkerDashboardRoutes } = require("./health-worker/health-worker-dashboard-routes");
const { handleHealthWorkerAppointmentRoutes } = require("./health-worker/health-worker-appointment-routes");
const { handleHealthWorkerScheduleRoutes } = require("./health-worker/health-worker-schedule-routes");
const { handleHealthWorkerReportsRoutes } = require("./health-worker/health-worker-reports-routes");    

//automation
const { startNoShowAutomation } = require("./automations/health-worker/no-show-automation");

const webRoot = __dirname;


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
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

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
                SELECT UserID, Username, UserRole
                FROM Users
                WHERE UserID = @userID
                  AND UserRole = 'HealthWorker'
                  AND IsActive = 1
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

const mimeTypes = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml"
};

const server = http.createServer(async (request, response) => {

    const requestPath = new URL(
        request.url,
        "http://localhost"
    ).pathname;

    const patientRouteHandled = await handlePatientRoutes(
        request,
        response,
        requestPath
    );

    if (patientRouteHandled) {
        return;
    }

    const appointmentRouteHandled = await handleAppointmentRoutes(
    request,
    response,
    requestPath
    );

    if (appointmentRouteHandled) return;

    const healthWorkerDashboardRouteHandled =
        await handleHealthWorkerDashboardRoutes(
            request,
            response,
            requestPath
        );

    if (healthWorkerDashboardRouteHandled) return;

    const healthWorkerAppointmentRouteHandled =
    await handleHealthWorkerAppointmentRoutes(
        request,
        response,
        requestPath
    );

    if (healthWorkerAppointmentRouteHandled) return;

    const healthWorkerScheduleRouteHandled =
    await handleHealthWorkerScheduleRoutes(
        request,
        response,
        requestPath
    );

    if (healthWorkerScheduleRouteHandled) return;

    const healthWorkerReportsRouteHandled =
    await handleHealthWorkerReportsRoutes(
        request,
        response,
        requestPath
    );

    if (healthWorkerReportsRouteHandled) return;

    // Health Worker Login API
    if (
        request.method === "POST" &&
        requestPath === "/api/health-worker/login"
    ) {
        try {
            // Read the incoming JSON request
            const chunks = [];
            let totalSize = 0;

            for await (const chunk of request) {
                totalSize += chunk.length;

                if (totalSize > 8192) {
                    response.writeHead(413, {
                        "Content-Type": "application/json"
                    });
                    response.end(JSON.stringify({
                        success: false,
                        message: "Request too large."
                    }));
                    return;
                }

                chunks.push(chunk);
            }

            const body = JSON.parse(
                Buffer.concat(chunks).toString("utf8")
            );

            const username = body.username?.trim();
            const password = body.password;

            if (
                typeof username !== "string" ||
                typeof password !== "string" ||
                !username ||
                !password
            ) {
                response.writeHead(400, {
                    "Content-Type": "application/json"
                });
                response.end(JSON.stringify({
                    success: false,
                    message: "Username and password are required."
                }));
                return;
            }

            if (!process.env.JWT_SECRET) {
                throw new Error("JWT_SECRET is not configured.");
            }

            // Find the Health Worker account
            const pool = await getPool();

            const result = await pool.request()
                .input("username", username)
                .query(`
                    SELECT
                        UserID,
                        Username,
                        PasswordHash,
                        UserRole,
                        IsActive
                    FROM Users
                    WHERE Username = @username
                `);

            const user = result.recordset[0];

            // Verify account status and role
            if (
                !user ||
                user.UserRole !== "HealthWorker" ||
                !user.IsActive
            ) {
                response.writeHead(401, {
                    "Content-Type": "application/json"
                });
                response.end(JSON.stringify({
                    success: false,
                    message: "Invalid username or password."
                }));
                return;
            }

            // Verify password against bcrypt hash
            const passwordMatches = await bcrypt.compare(
                password,
                user.PasswordHash
            );

            if (!passwordMatches) {
                response.writeHead(401, {
                    "Content-Type": "application/json"
                });
                response.end(JSON.stringify({
                    success: false,
                    message: "Invalid username or password."
                }));
                return;
            }

            // Generate authentication token
            const token = jwt.sign(
                { role: user.UserRole },
                process.env.JWT_SECRET,
                {
                    subject: String(user.UserID),
                    expiresIn: "1h"
                }
            );

            // Store token in an HTTP-only cookie
            const secureCookie =
                process.env.NODE_ENV === "production"
                    ? "; Secure"
                    : "";

            response.writeHead(200, {
                "Content-Type": "application/json",
                "Set-Cookie":
                    `authToken=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600${secureCookie}`
            });

            response.end(JSON.stringify({
                success: true,
                message: "Health Worker login successful."
            }));

        } catch (error) {
            console.error("Health Worker login error:", error);

            response.writeHead(500, {
                "Content-Type": "application/json"
            });

            response.end(JSON.stringify({
                success: false,
                message: "Unable to process login."
            }));
        }

        return;
    }

    // Existing server health check
    if (request.method === "GET" && requestPath === "/api/health") {
        response.writeHead(200, {
            "Content-Type": "application/json; charset=utf-8"
        });

        response.end(JSON.stringify({
            status: "ok",
            service: "san-rafael-patient-portal"
        }));

        return;
    }

    // SQL Server database connection check
    if (request.method === "GET" && requestPath === "/api/db-health") {
        try {
            const pool = await getPool();

            const result = await pool.request().query(`
                SELECT
                    DB_NAME() AS databaseName,
                    SUSER_SNAME() AS windowsLogin,
                    @@SERVERNAME AS serverName
            `);

            response.writeHead(200, {
                "Content-Type": "application/json; charset=utf-8"
            });

            response.end(JSON.stringify({
                status: "connected",
                database: result.recordset[0].databaseName,
                server: result.recordset[0].serverName
            }));

        } catch (error) {
            console.error("Database connection error:", error);

            response.writeHead(500, {
                "Content-Type": "application/json; charset=utf-8"
            });

            response.end(JSON.stringify({
                status: "error",
                message: "Database connection failed."
            }));
        }

        return;
    }


    // Health Worker logout API
    if (
        request.method === "POST" &&
        requestPath === "/api/health-worker/logout"
    ) {
        response.writeHead(200, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "Set-Cookie": "authToken=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"
        });

        response.end(JSON.stringify({
            success: true,
            message: "Logged out successfully."
        }));

        return;
    }


    // Create Patient Account API
    if (
        request.method === "POST" &&
        requestPath === "/api/health-worker/patients"
    ) {
        let transaction;
        let transactionStarted = false;

        try {
            // Verify Health Worker authentication
            const healthWorker = await authenticateHealthWorker(request);

            if (!healthWorker) {
                response.writeHead(401, {
                    "Content-Type": "application/json; charset=utf-8",
                    "Cache-Control": "no-store"
                });

                response.end(JSON.stringify({
                    success: false,
                    message: "Authentication required."
                }));

                return;
            }

            // Read JSON request body
            const chunks = [];
            let totalSize = 0;

            for await (const chunk of request) {
                totalSize += chunk.length;

                if (totalSize > 8192) {
                    response.writeHead(413, {
                        "Content-Type": "application/json; charset=utf-8"
                    });

                    response.end(JSON.stringify({
                        success: false,
                        message: "Request too large."
                    }));

                    return;
                }

                chunks.push(chunk);
            }

            const body = JSON.parse(
                Buffer.concat(chunks).toString("utf8")
            );

            // Read and validate patient information
            const firstName = body.firstName?.trim();
            const lastName = body.lastName?.trim();
            const username = body.username?.trim();
            const password = body.temporaryPassword;

            const dateOfBirth = body.dateOfBirth || null;
            const mobileNumber = body.mobileNumber?.trim() || null;
            const residentialAddress =
                body.residentialAddress?.trim() || null;

            if (
                typeof firstName !== "string" ||
                typeof lastName !== "string" ||
                typeof username !== "string" ||
                typeof password !== "string" ||
                !firstName ||
                !lastName ||
                !username ||
                !password
            ) {
                response.writeHead(400, {
                    "Content-Type": "application/json; charset=utf-8"
                });

                response.end(JSON.stringify({
                    success: false,
                    message: "Complete all required fields."
                }));

                return;
            }

            if (
                firstName.length > 100 ||
                lastName.length > 100 ||
                username.length > 100 ||
                (mobileNumber && mobileNumber.length > 20) ||
                (residentialAddress && residentialAddress.length > 255)
            ) {
                response.writeHead(400, {
                    "Content-Type": "application/json; charset=utf-8"
                });

                response.end(JSON.stringify({
                    success: false,
                    message: "One or more fields exceed the allowed length."
                }));

                return;
            }

            if (
                password.length < 8 ||
                Buffer.byteLength(password, "utf8") > 72
            ) {
                response.writeHead(400, {
                    "Content-Type": "application/json; charset=utf-8"
                });

                response.end(JSON.stringify({
                    success: false,
                    message: "Password must be at least 8 characters and no more than 72 UTF-8 bytes."
                }));

                return;
            }

            // Validate date of birth
            let birthDate = null;

            if (dateOfBirth !== null) {
                if (
                    typeof dateOfBirth !== "string" ||
                    !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)
                ) {
                    response.writeHead(400, {
                        "Content-Type": "application/json; charset=utf-8"
                    });

                    response.end(JSON.stringify({
                        success: false,
                        message: "Invalid date of birth."
                    }));

                    return;
                }

                const parsedDate = new Date(`${dateOfBirth}T00:00:00Z`);

                if (
                    Number.isNaN(parsedDate.getTime()) ||
                    parsedDate.toISOString().slice(0, 10) !== dateOfBirth ||
                    parsedDate > new Date()
                ) {
                    response.writeHead(400, {
                        "Content-Type": "application/json; charset=utf-8"
                    });

                    response.end(JSON.stringify({
                        success: false,
                        message: "Please enter a valid date of birth."
                    }));

                    return;
                }

                birthDate = parsedDate;
            }

            // Hash temporary password
            const passwordHash = await bcrypt.hash(password, 12);

            // Begin SQL transaction
            const pool = await getPool();

            transaction = new sql.Transaction(pool);
            await transaction.begin();
            transactionStarted = true;

            // Create Patient user account
            const userResult = await new sql.Request(transaction)
                .input("username", sql.NVarChar(100), username)
                .input("passwordHash", sql.NVarChar(255), passwordHash)
                .query(`
                    INSERT INTO Users (
                        Username,
                        PasswordHash,
                        UserRole,
                        IsActive
                    )
                    OUTPUT INSERTED.UserID
                    VALUES (
                        @username,
                        @passwordHash,
                        'Patient',
                        1
                    );
                `);

            const userID = userResult.recordset[0].UserID;

            // Create patient profile
            await new sql.Request(transaction)
                .input("userID", sql.Int, userID)
                .input("firstName", sql.NVarChar(100), firstName)
                .input("lastName", sql.NVarChar(100), lastName)
                .input("dateOfBirth", sql.Date, birthDate)
                .input("mobileNumber", sql.NVarChar(20), mobileNumber)
                .input(
                    "residentialAddress",
                    sql.NVarChar(255),
                    residentialAddress
                )
                .query(`
                    INSERT INTO Patients (
                        UserID,
                        FirstName,
                        LastName,
                        DateOfBirth,
                        MobileNumber,
                        ResidentialAddress
                    )
                    VALUES (
                        @userID,
                        @firstName,
                        @lastName,
                        @dateOfBirth,
                        @mobileNumber,
                        @residentialAddress
                    );
                `);

            await transaction.commit();
            transactionStarted = false;

            response.writeHead(201, {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": "no-store"
            });

            response.end(JSON.stringify({
                success: true,
                message: "Patient account created successfully."
            }));

        } catch (error) {
            if (transactionStarted && transaction) {
                try {
                    await transaction.rollback();
                } catch (rollbackError) {
                    console.error("Transaction rollback error:", rollbackError);
                }
            }

            console.error("Patient account creation error:", error);

            const isDuplicate =
                error.number === 2627 ||
                error.number === 2601;

            response.writeHead(isDuplicate ? 409 : 500, {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": "no-store"
            });

            response.end(JSON.stringify({
                success: false,
                message: isDuplicate
                    ? "That username is already taken."
                    : "Unable to create patient account."
            }));

        }

        return;
}


    // Allow only GET and HEAD requests for static files
    if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405, {
            Allow: "GET, HEAD"
        });

        response.end("Method not allowed");
        return;
    }


    // Protected Health Worker Session API
    if (
        request.method === "GET" &&
        requestPath === "/api/health-worker/session"
    ) {
        const healthWorker = await authenticateHealthWorker(request);

        if (!healthWorker) {
            response.writeHead(401, {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": "no-store"
            });

            response.end(JSON.stringify({
                success: false,
                message: "Authentication required."
            }));

            return;
        }

        response.writeHead(200, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store"
        });

        response.end(JSON.stringify({
            success: true,
            message: "Health Worker authenticated.",
            user: {
                userID: healthWorker.UserID,
                username: healthWorker.Username,
                role: healthWorker.UserRole
            }
        }));

        return;
    }


    // Proteksyon sa aming Health Worker HTML pages
        const isHealthWorkerPage =
            requestPath.startsWith("/health-worker-") &&
            requestPath.endsWith(".html") &&
            requestPath !== "/health-worker-login.html";

        if (
            isHealthWorkerPage &&
            (request.method === "GET" || request.method === "HEAD")
        ) {
                    
            try {
            const healthWorker = await authenticateHealthWorker(request);

            if (!healthWorker) {
                throw new Error("Authentication required.");
            }

                } catch (error) {
                response.writeHead(302, {
                "Location": "/health-worker-login.html",
                "Cache-Control": "no-store"
            });

            response.end();
            return;
            }

        }


        // Proteksyon sa Aming Patient HTML pages
        const patientProtectedPages = [
            "/dashboard.html",
            "/book-appointment.html",
            "/my-appointments.html",
            "/my-profile.html",
            "/health-center.html",
            "/notifications.html",
            "/appointment-request-submitted.html"
        ];

        const isPatientPage = patientProtectedPages.includes(requestPath);

        if (
            isPatientPage &&
            (request.method === "GET" || request.method === "HEAD")
        ) {
            try {
                const patient = await authenticatePatient(request);

                if (!patient) {
                    throw new Error("Patient authentication required.");
                }

            } catch (error) {
                response.writeHead(302, {
                    "Location": "/login.html",
                    "Cache-Control": "no-store"
                });

                response.end();
                return;
            }
        }


    // Serve existing frontend files
    const relativePath = requestPath === "/"
        ? "login.html"
        : decodeURIComponent(requestPath.slice(1));

    const filePath = path.resolve(webRoot, relativePath);

    if (
        filePath !== webRoot &&
        !filePath.startsWith(webRoot + path.sep)
    ) {
        response.writeHead(403);
        response.end("Forbidden");
        return;
    }

    fs.stat(filePath, (error, stats) => {

        if (error || !stats.isFile()) {
            response.writeHead(404);
            response.end("Not found");
            return;
        }

        const contentType =
            mimeTypes[path.extname(filePath)] ||
            "application/octet-stream";

        response.writeHead(200, {
            "Content-Type": contentType
        });

        if (request.method === "HEAD") {
            response.end();
            return;
        }

        fs.createReadStream(filePath).pipe(response);
    });

});

const port = Number(process.env.PORT) || 3000;

server.listen(port, () => {
    console.log(
        `San Rafael Health Center System running at http://localhost:${port}`
    );

     startNoShowAutomation();

});
