
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { sql, getPool } = require("../db");
const { authenticatePatient } = require("./patient-auth");

async function handlePatientRoutes(req, res, pathname) {
    if (req.method === "POST" && pathname === "/api/patient/login") {
        try {
            let body = "";

            for await (const chunk of req) {
                body += chunk;

                if (body.length > 8192) {
                    res.writeHead(413);
                    res.end(JSON.stringify({
                        message: "Request is too large."
                    }));
                    return true;
                }
            }

            const { username, password } = JSON.parse(body);

            if (!username || !password) {
                res.writeHead(400, { "Content-Type": "application/json" });
                res.end(JSON.stringify({
                    message: "Username and password are required."
                }));
                return true;
            }

            const pool = await getPool();

            const result = await pool.request()
                .input("username", username.trim())
                .query(`
                    SELECT UserID, Username, PasswordHash, UserRole, IsActive
                    FROM Users
                    WHERE Username = @username
                      AND UserRole = 'Patient'
                `);

            const user = result.recordset[0];

            if (!user || !user.IsActive) {
                res.writeHead(401, { "Content-Type": "application/json" });
                res.end(JSON.stringify({
                    message: "Invalid username or password."
                }));
                return true;
            }

            const passwordMatches = await bcrypt.compare(
                password,
                user.PasswordHash
            );

            if (!passwordMatches) {
                res.writeHead(401, { "Content-Type": "application/json" });
                res.end(JSON.stringify({
                    message: "Invalid username or password."
                }));
                return true;
            }

            if (!process.env.JWT_SECRET) {
                throw new Error("JWT_SECRET is not configured.");
            }

            const token = jwt.sign(
                { role: "Patient" },
                process.env.JWT_SECRET,
                {
                    subject: String(user.UserID),
                    expiresIn: "1h"
                }
            );

            res.writeHead(200, {
                "Content-Type": "application/json",
                "Set-Cookie": `authToken=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600${process.env.NODE_ENV === "production" ? "; Secure" : ""}`
            });

            res.end(JSON.stringify({
                message: "Login successful.",
                redirect: "/dashboard.html"
            }));

            return true;

        } catch (error) {
            console.error("Patient login error:", error);

            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
                message: "Unable to log in. Please try again."
            }));

            return true;
        }
    }

    if (req.method === "POST" && pathname === "/api/patient/logout") {
        res.writeHead(200, {
            "Content-Type": "application/json",
            "Set-Cookie": "authToken=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"
        });

        res.end(JSON.stringify({
            message: "Logged out successfully."
        }));

        return true;
    }

    if (req.method === "GET" && pathname === "/api/patient/session") {
        try {
            const patient = await authenticatePatient(req);

            if (!patient) {
                res.writeHead(401, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    message: "Authentication required."
                }));

                return true;
            }

            const pool = await getPool();

            const result = await pool.request()
                .input("userID", patient.UserID)
                .query(`
                    SELECT
                        PatientID,
                        FirstName,
                        LastName
                    FROM Patients
                    WHERE UserID = @userID
                `);

            if (result.recordset.length === 0) {
                res.writeHead(404, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    message: "Patient record not found."
                }));

                return true;
            }

            res.writeHead(200, {
                "Content-Type": "application/json",
                "Cache-Control": "no-store"
            });

            res.end(JSON.stringify({
                success: true,
                patient: result.recordset[0]
            }));

            return true;

        } catch (error) {
            console.error("Patient session error:", error);

            res.writeHead(500, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                message: "Unable to retrieve patient information."
            }));

            return true;
        }
    }

    if (req.method === "GET" && pathname === "/api/patient/profile") {
        try {
            const patient = await authenticatePatient(req);

            if (!patient) {
                res.writeHead(401, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    message: "Authentication required."
                }));

                return true;
            }

            const pool = await getPool();

            const result = await pool.request()
                .input("userID", patient.UserID)
                .query(`
                    SELECT
                    PatientID,
                    FirstName,
                    LastName,
                    MobileNumber,
                    DateOfBirth,
                    ResidentialAddress
                FROM Patients
                WHERE UserID = @userID
                `);

            if (result.recordset.length === 0) {
                res.writeHead(404, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    message: "Patient record not found."
                }));

                return true;
            }

            res.writeHead(200, {
                "Content-Type": "application/json",
                "Cache-Control": "no-store"
            });

            res.end(JSON.stringify({
                success: true,
                patient: result.recordset[0]
            }));

            return true;

        } catch (error) {
            console.error("Patient profile error:", error);

            res.writeHead(500, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                message: "Unable to retrieve patient profile."
            }));

            return true;
        }
    }


    if (req.method === "POST" && pathname === "/api/patient/profile/update") {
        try {
            const patient = await authenticatePatient(req);

            if (!patient) {
                res.writeHead(401, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "Authentication required."
                }));

                return true;
            }

            let body = "";

            for await (const chunk of req) {
                body += chunk;

                if (body.length > 8192) {
                    res.writeHead(413, {
                        "Content-Type": "application/json"
                    });

                    res.end(JSON.stringify({
                        success: false,
                        message: "Request is too large."
                    }));

                    return true;
                }
            }

            const data = JSON.parse(body);

            const firstName = String(data.firstName || "").trim();
            const lastName = String(data.lastName || "").trim();
            const mobile = String(data.mobile || "").trim();
            const birthdate = String(data.birthdate || "").trim();
            const address = String(data.address || "").trim();

            if (!firstName || !lastName) {
                res.writeHead(400, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "First name and last name are required."
                }));

                return true;
            }

            if (
                firstName.length > 50 ||
                lastName.length > 50 ||
                mobile.length > 20 ||
                address.length > 255
            ) {
                res.writeHead(400, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "One or more fields exceed the allowed length."
                }));

                return true;
            }

            if (
                birthdate &&
                (
                    !/^\d{4}-\d{2}-\d{2}$/.test(birthdate) ||
                    Number.isNaN(Date.parse(birthdate)) ||
                    new Date(birthdate).toISOString().slice(0, 10) !== birthdate
                )
            ) {
                res.writeHead(400, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "Invalid date of birth."
                }));

                return true;
            }

            const pool = await getPool();

            await pool.request()
                .input("userID", sql.Int, patient.UserID)
                .input("firstName", sql.NVarChar(50), firstName)
                .input("lastName", sql.NVarChar(50), lastName)
                .input("mobile", sql.NVarChar(20), mobile || null)
                .input("birthdate", sql.Date, birthdate || null)
                .input("address", sql.NVarChar(255), address || null)
                .query(`
                    UPDATE Patients
                    SET
                    FirstName = @firstName,
                    LastName = @lastName,
                    MobileNumber = @mobile,
                    DateOfBirth = @birthdate,
                    ResidentialAddress = @address
                    WHERE UserID = @userID
                `);

            res.writeHead(200, {
                "Content-Type": "application/json",
                "Cache-Control": "no-store"
            });

            res.end(JSON.stringify({
                success: true,
                message: "Profile updated successfully."
            }));

            return true;

        } catch (error) {
            console.error("Patient profile update error:", error);

            res.writeHead(500, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                success: false,
                message: "Unable to update patient profile."
            }));

            return true;
        }
    }


    if (req.method === "POST" && pathname === "/api/patient/change-password") {
        try {
            const patient = await authenticatePatient(req);

            if (!patient) {
                res.writeHead(401, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "Authentication required."
                }));

                return true;
            }

            let body = "";

            for await (const chunk of req) {
                body += chunk;

                if (body.length > 8192) {
                    res.writeHead(413, {
                        "Content-Type": "application/json"
                    });

                    res.end(JSON.stringify({
                        success: false,
                        message: "Request is too large."
                    }));

                    return true;
                }
            }

            const data = JSON.parse(body);

            const currentPassword = String(data.currentPassword || "");
            const newPassword = String(data.newPassword || "");
            const confirmPassword = String(data.confirmPassword || "");

            if (!currentPassword || !newPassword || !confirmPassword) {
                res.writeHead(400, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "All password fields are required."
                }));

                return true;
            }

            if (
                Buffer.byteLength(newPassword, "utf8") < 8 ||
                Buffer.byteLength(newPassword, "utf8") > 72
            ) {
                res.writeHead(400, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "New password must be 8 to 72 bytes long."
                }));

                return true;
            }

            if (newPassword !== confirmPassword) {
                res.writeHead(400, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "New passwords do not match."
                }));

                return true;
            }

            if (currentPassword === newPassword) {
                res.writeHead(400, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "New password must be different from the current password."
                }));

                return true;
            }

            const pool = await getPool();

            const userResult = await pool.request()
                .input("userID", sql.Int, patient.UserID)
                .query(`
                    SELECT PasswordHash
                    FROM Users
                    WHERE UserID = @userID
                    AND UserRole = 'Patient'
                    AND IsActive = 1
                `);

            if (userResult.recordset.length === 0) {
                res.writeHead(404, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "Patient account not found."
                }));

                return true;
            }

            const passwordMatches = await bcrypt.compare(
                currentPassword,
                userResult.recordset[0].PasswordHash
            );

            if (!passwordMatches) {
                res.writeHead(400, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "Current password is incorrect."
                }));

                return true;
            }

            const newPasswordHash = await bcrypt.hash(newPassword, 12);

            await pool.request()
                .input("userID", sql.Int, patient.UserID)
                .input("passwordHash", sql.NVarChar(255), newPasswordHash)
                .query(`
                    UPDATE Users
                    SET PasswordHash = @passwordHash
                    WHERE UserID = @userID
                    AND UserRole = 'Patient'
                    AND IsActive = 1
                `);

            res.writeHead(200, {
                "Content-Type": "application/json",
                "Cache-Control": "no-store"
            });

            res.end(JSON.stringify({
                success: true,
                message: "Password updated successfully."
            }));

            return true;

        } catch (error) {
            console.error("Patient password update error:", error);

            res.writeHead(500, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                success: false,
                message: "Unable to update password."
            }));

            return true;
        }
    }

    if (
        req.method === "GET" &&
        pathname === "/api/patient/appointments"
    ) {
        try {
            const patient = await authenticatePatient(req);

            if (!patient) {
                res.writeHead(401, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "Authentication required."
                }));

                return true;
            }

            const pool = await getPool();

            const result = await pool.request()
                .input("userID", sql.Int, patient.UserID)
                .query(`
                SELECT
                    a.AppointmentID,
                    a.VisitPurpose,
                    a.AdditionalDetails,
                    a.AppointmentStatus,
                    s.ScheduleDate,
                    s.StartTime,
                    s.EndTime
                FROM Appointments AS a
                INNER JOIN Patients AS p
                    ON a.PatientID = p.PatientID
                INNER JOIN Schedules AS s
                    ON a.ScheduleID = s.ScheduleID
                WHERE p.UserID = @userID
                ORDER BY
                    s.ScheduleDate DESC,
                    s.StartTime DESC
            `);

            res.writeHead(200, {
                "Content-Type": "application/json",
                "Cache-Control": "no-store"
            });

            res.end(JSON.stringify({
                success: true,
                appointments: result.recordset
            }));

            return true;

        } catch (error) {
            console.error("Patient appointments error:", error);

            res.writeHead(500, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                success: false,
                message: "Unable to retrieve appointment history."
            }));

            return true;
        }
    }

    return false;   

}

module.exports = { handlePatientRoutes };