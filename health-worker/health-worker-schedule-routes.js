
const { sql, getPool } = require("../db");
const { authenticateHealthWorker } = require("./health-worker-auth");

async function handleHealthWorkerScheduleRoutes(
    request,
    response,
    requestPath
) {
    const sendJSON = (statusCode, data) => {
        response.writeHead(statusCode, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store"
        });

        response.end(JSON.stringify(data));
    };

      const isScheduleRoute =
        requestPath === "/api/health-worker/schedules" ||
        /^\/api\/health-worker\/schedules\/\d+(?:\/status)?$/.test(requestPath);

    if (!isScheduleRoute) {
        return false;
    }

    const healthWorker = await authenticateHealthWorker(request);

    if (!healthWorker) {
        sendJSON(401, {
            success: false,
            message: "Authentication required."
        });

        return true;
    }

    // GET: Retrieve schedules
    if (
        request.method === "GET" &&
        requestPath === "/api/health-worker/schedules"
    ) {
        try {
            const url = new URL(request.url, "http://localhost:3000");
            const date = url.searchParams.get("date");
            const startDate = url.searchParams.get("startDate");
            const endDate = url.searchParams.get("endDate");

            const pool = await getPool();
            const dbRequest = pool.request();

            let dateCondition = "";

            if (date) {
                dbRequest.input("date", sql.Date, date);
                dateCondition = "AND s.ScheduleDate = @date";
            } else if (startDate && endDate) {
                if (startDate > endDate) {
                    sendJSON(400, {
                        success: false,
                        message: "Invalid schedule date range."
                    });

                    return true;
                }

                dbRequest
                    .input("startDate", sql.Date, startDate)
                    .input("endDate", sql.Date, endDate);

                dateCondition = `
                    AND s.ScheduleDate BETWEEN @startDate AND @endDate
                `;
            }

            const result = await dbRequest.query(`
                SELECT
                    s.ScheduleID,
                    s.StaffID,
                    s.ScheduleDate,
                    s.StartTime,
                    s.EndTime,
                    s.Capacity,
                    s.ScheduleStatus,
                    s.CreatedAt,
                    COUNT(
                        CASE
                            WHEN a.AppointmentStatus IN ('Pending', 'Approved')
                            THEN 1
                        END
                    ) AS BookedCount
                FROM Schedules s
                LEFT JOIN Appointments a
                    ON s.ScheduleID = a.ScheduleID
                WHERE 1 = 1
                    ${dateCondition}
                GROUP BY
                    s.ScheduleID,
                    s.StaffID,
                    s.ScheduleDate,
                    s.StartTime,
                    s.EndTime,
                    s.Capacity,
                    s.ScheduleStatus,
                    s.CreatedAt
                ORDER BY
                    s.ScheduleDate ASC,
                    s.StartTime ASC
            `);

            sendJSON(200, {
                success: true,
                schedules: result.recordset
            });

            return true;

        } catch (error) {
            console.error("Schedule retrieval error:", error);

            sendJSON(500, {
                success: false,
                message: "Unable to retrieve schedules."
            });

            return true;
        }
    }

    // POST: Create a schedule
    if (
        request.method === "POST" &&
        requestPath === "/api/health-worker/schedules"
    ) {
        try {
            const body = await readRequestBody(request);

            if (!body) {
                sendJSON(400, {
                    success: false,
                    message: "Invalid request data."
                });

                return true;
            }

            const scheduleDate = body.scheduleDate;
            const startTime = body.startTime;
            const endTime = body.endTime;
            const capacity = Number(body.capacity);
            const staffID = Number(healthWorker.StaffID);
            const scheduleStatus = body.scheduleStatus || "Available";

            if (
                !isValidDate(scheduleDate) ||
                !isValidTime(startTime) ||
                !isValidTime(endTime) ||
                startTime >= endTime ||
                !["Available", "Closed"].includes(scheduleStatus) ||
                !Number.isInteger(capacity) ||
                capacity <= 0 ||
                !Number.isInteger(staffID) ||
                staffID <= 0
            ) {
                sendJSON(400, {
                    success: false,
                    message: "Please provide valid schedule details."
                });

                return true;
            }

            if (scheduleDate < getLocalDate()) {
                sendJSON(400, {
                    success: false,
                    message: "Past schedules cannot be created."
                });

                return true;
            }

            const pool = await getPool();

            const staffResult = await pool.request()
                .input("staffID", sql.Int, staffID)
                .query(`
                    SELECT StaffID
                    FROM Staff
                    WHERE StaffID = @staffID
                `);

            if (staffResult.recordset.length === 0) {
                sendJSON(404, {
                    success: false,
                    message: "Staff member not found."
                });

                return true;
            }

            if (scheduleStatus === "Closed") {
                const conflictResult = await pool.request()
                    .input("staffID", sql.Int, staffID)
                    .input("scheduleDate", sql.Date, scheduleDate)
                    .input("startTime", sql.VarChar(8), startTime)
                    .input("endTime", sql.VarChar(8), endTime)
                    .query(`
                    SELECT TOP 1 s.ScheduleID
                    FROM Schedules AS s
                    INNER JOIN Appointments AS a
                        ON a.ScheduleID = s.ScheduleID
                    WHERE s.StaffID = @staffID
                    AND s.ScheduleDate = @scheduleDate
                    AND s.StartTime < @endTime
                    AND s.EndTime > @startTime
                    AND a.AppointmentStatus IN ('Pending', 'Approved')
                `);

                if (conflictResult.recordset.length > 0) {
                    sendJSON(409, {
                        success: false,
                        message: "This time overlaps with an existing appointment."
                    });

                    return true;
                }
            }

            const result = await pool.request()
                .input("staffID", sql.Int, staffID)
                .input("scheduleDate", sql.Date, scheduleDate)
                .input("startTime", sql.VarChar(8), startTime)
                .input("endTime", sql.VarChar(8), endTime)
                .input("capacity", sql.Int, capacity)
                .input("scheduleStatus", sql.VarChar(20), scheduleStatus)
                .query(`
                    INSERT INTO Schedules (
                        StaffID,
                        ScheduleDate,
                        StartTime,
                        EndTime,
                        Capacity,
                        ScheduleStatus
                    )
                    OUTPUT INSERTED.ScheduleID
                    VALUES (
                        @staffID,
                        @scheduleDate,
                        @startTime,
                        @endTime,
                        @capacity,
                        @scheduleStatus
                    )
                `);

            sendJSON(201, {
                success: true,
                message: "Schedule created successfully.",
                scheduleID: result.recordset[0].ScheduleID
            });

            return true;

        } catch (error) {
            console.error("Schedule creation error:", error);

            sendJSON(500, {
                success: false,
                message: "Unable to create schedule."
            });

            return true;
        }
    }

    // PATCH: Update schedule details
    const updateMatch = requestPath.match(
        /^\/api\/health-worker\/schedules\/(\d+)$/
    );

    if (request.method === "PATCH" && updateMatch) {
        try {
            const scheduleID = Number(updateMatch[1]);
            const body = await readRequestBody(request);

            if (!body) {
                sendJSON(400, {
                    success: false,
                    message: "Invalid request data."
                });

                return true;
            }

            const scheduleDate = body.scheduleDate;
            const startTime = body.startTime;
            const endTime = body.endTime;
            const capacity = Number(body.capacity);

            if (
                !isValidDate(scheduleDate) ||
                !isValidTime(startTime) ||
                !isValidTime(endTime) ||
                startTime >= endTime ||
                !Number.isInteger(capacity) ||
                capacity <= 0
            ) {
                sendJSON(400, {
                    success: false,
                    message: "Please provide valid schedule details."
                });

                return true;
            }

            const pool = await getPool();
            const transaction = new sql.Transaction(pool);

            await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);

            try {
                const existing = await new sql.Request(transaction)
                    .input("scheduleID", sql.Int, scheduleID)
                    .query(`
                        SELECT ScheduleID, ScheduleStatus
                        FROM Schedules WITH (UPDLOCK, HOLDLOCK)
                        WHERE ScheduleID = @scheduleID
                    `);

                if (existing.recordset.length === 0) {
                    await transaction.rollback();

                    sendJSON(404, {
                        success: false,
                        message: "Schedule not found."
                    });

                    return true;
                }

                const bookingResult = await new sql.Request(transaction)
                    .input("scheduleID", sql.Int, scheduleID)
                    .query(`
                        SELECT COUNT(*) AS BookedCount
                        FROM Appointments
                        WHERE ScheduleID = @scheduleID
                          AND AppointmentStatus IN ('Pending', 'Approved')
                    `);

                const bookedCount = bookingResult.recordset[0].BookedCount;

                if (capacity < bookedCount) {
                    await transaction.rollback();

                    sendJSON(409, {
                        success: false,
                        message: "Capacity cannot be lower than the existing bookings."
                    });

                    return true;
                }

                if (scheduleDate < getLocalDate()) {
                    await transaction.rollback();

                    sendJSON(400, {
                        success: false,
                        message: "Schedules cannot be moved to a past date."
                    });

                    return true;
                }

                await new sql.Request(transaction)
                    .input("scheduleID", sql.Int, scheduleID)
                    .input("scheduleDate", sql.Date, scheduleDate)
                    .input("startTime", sql.VarChar(8), startTime)
                    .input("endTime", sql.VarChar(8), endTime)
                    .input("capacity", sql.Int, capacity)
                    .query(`
                        UPDATE Schedules
                        SET
                            ScheduleDate = @scheduleDate,
                            StartTime = @startTime,
                            EndTime = @endTime,
                            Capacity = @capacity
                        WHERE ScheduleID = @scheduleID
                    `);

                await transaction.commit();

                sendJSON(200, {
                    success: true,
                    message: "Schedule updated successfully."
                });

                return true;

            } catch (error) {
                await transaction.rollback();
                throw error;
            }

        } catch (error) {
            console.error("Schedule update error:", error);

            sendJSON(500, {
                success: false,
                message: "Unable to update schedule."
            });

            return true;
        }
    }

    // PATCH: Open or close a schedule
    const statusMatch = requestPath.match(
        /^\/api\/health-worker\/schedules\/(\d+)\/status$/
    );

    if (request.method === "PATCH" && statusMatch) {
        try {
            const scheduleID = Number(statusMatch[1]);
            const body = await readRequestBody(request);
            const status = body?.status;

            if (!["Available", "Closed"].includes(status)) {
                sendJSON(400, {
                    success: false,
                    message: "Invalid schedule status."
                });

                return true;
            }

            const pool = await getPool();

            const result = await pool.request()
                .input("scheduleID", sql.Int, scheduleID)
                .input("status", sql.NVarChar(20), status)
                .query(`
                    UPDATE Schedules
                    SET ScheduleStatus = @status
                    WHERE ScheduleID = @scheduleID
                `);

            if (result.rowsAffected[0] === 0) {
                sendJSON(404, {
                    success: false,
                    message: "Schedule not found."
                });

                return true;
            }

            sendJSON(200, {
                success: true,
                message: status === "Available"
                    ? "Schedule opened successfully."
                    : "Schedule closed successfully."
            });

            return true;

        } catch (error) {
            console.error("Schedule status update error:", error);

            sendJSON(500, {
                success: false,
                message: "Unable to update schedule status."
            });

            return true;
        }
    }

    return false;
}

async function readRequestBody(request) {
    const chunks = [];
    let totalSize = 0;

    for await (const chunk of request) {
        totalSize += chunk.length;

        if (totalSize > 8192) {
            return null;
        }

        chunks.push(chunk);
    }

    try {
        return JSON.parse(
            Buffer.concat(chunks).toString("utf8")
        );
    } catch {
        return null;
    }
}

function isValidDate(value) {
    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
        return false;
    }

    const date = new Date(`${value}T00:00:00Z`);

    return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
    );
}

function isValidTime(value) {
    return (
        typeof value === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)
    );
}

function getLocalDate() {
    const now = new Date();

    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

module.exports = { handleHealthWorkerScheduleRoutes };