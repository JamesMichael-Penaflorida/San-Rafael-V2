
const { sql, getPool } = require("../db");
const { authenticateHealthWorker } = require("./health-worker-auth");

async function handleHealthWorkerAppointmentRoutes(
    request,
    response,
    requestPath
) {
    const sendJSON = (statusCode, data) => {
        response.writeHead(statusCode, {
            "Content-Type": "application/json"
        });
        response.end(JSON.stringify(data));
    };

    if (
        request.method === "GET" &&
        requestPath === "/api/health-worker/appointment-requests"
    ) {
        try {
            const healthWorker = await authenticateHealthWorker(request);

            if (!healthWorker) {
                sendJSON(401, {
                    success: false,
                    message: "Authentication required."
                });
                return true;
            }

            const url = new URL(
                request.url,
                "http://localhost:3000"
            );

            const status = url.searchParams.get("status") || "Pending";

            const allowedStatuses = [
                "All",
                "Pending",
                "Approved",
                "Completed",
                "Cancelled",
                "Rejected",
                "NoShow"
            ];

            if (!allowedStatuses.includes(status)) {
                sendJSON(400, {
                    success: false,
                    message: "Invalid appointment status."
                });
                return true;
            }

            const pool = await getPool();
            const dbRequest = pool.request();

            let statusCondition = "";

            if (status !== "All") {
                dbRequest.input("status", sql.NVarChar(20), status);
                statusCondition = "AND a.AppointmentStatus = @status";
            }

            const result = await dbRequest.query(`
                SELECT
                    a.AppointmentID,
                    a.PatientID,
                    p.FirstName,
                    p.LastName,
                    a.VisitPurpose,
                    a.AdditionalDetails,
                    a.AppointmentStatus,
                    a.DecisionNote,
                    a.RequestDate,
                    s.ScheduleDate,
                    s.StartTime,
                    s.EndTime
                FROM Appointments a
                INNER JOIN Patients p
                    ON a.PatientID = p.PatientID
                INNER JOIN Schedules s
                    ON a.ScheduleID = s.ScheduleID
                WHERE 1 = 1
                    ${statusCondition}
                ORDER BY
                    CASE
                        WHEN a.AppointmentStatus = 'Pending' THEN 0
                        ELSE 1
                    END,
                    a.RequestDate DESC
            `);

            sendJSON(200, {
                success: true,
                requests: result.recordset
            });

            return true;

        } catch (error) {
            console.error("Appointment request retrieval error:", error);

            sendJSON(500, {
                success: false,
                message: "Unable to retrieve appointment requests."
            });

            return true;
        }
    }

    if (
        request.method === "POST" &&
        requestPath === "/api/health-worker/appointment-decision"
    ) {
        try {
            const healthWorker = await authenticateHealthWorker(request);

            if (!healthWorker) {
                sendJSON(401, {
                    success: false,
                    message: "Authentication required."
                });
                return true;
            }

            let body = "";

            for await (const chunk of request) {
                body += chunk;

                if (body.length > 10000) {
                    sendJSON(413, {
                        success: false,
                        message: "Request body is too large."
                    });
                    return true;
                }
            }

            let data;

            try {
                data = JSON.parse(body);
            } catch {
                sendJSON(400, {
                    success: false,
                    message: "Invalid request data."
                });
                return true;
            }

            const appointmentID = Number(data.appointmentID);
            const decision = data.decision;
            const decisionNote = typeof data.decisionNote === "string"
                ? data.decisionNote.trim()
                : "";

            if (
                !Number.isInteger(appointmentID) ||
                appointmentID <= 0
            ) {
                sendJSON(400, {
                    success: false,
                    message: "Invalid appointment ID."
                });
                return true;
            }

            if (!["Approved", "Rejected"].includes(decision)) {
                sendJSON(400, {
                    success: false,
                    message: "Invalid appointment decision."
                });
                return true;
            }

            if (decision === "Rejected" && !decisionNote) {
                sendJSON(400, {
                    success: false,
                    message: "A decision note is required when rejecting a request."
                });
                return true;
            }

            if (decisionNote.length > 500) {
                sendJSON(400, {
                    success: false,
                    message: "Decision note must not exceed 500 characters."
                });
                return true;
            }

            const pool = await getPool();
            const transaction = new sql.Transaction(pool);

            await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);

            try {
                const result = await new sql.Request(transaction)
                    .input("appointmentID", sql.Int, appointmentID)
                    .query(`
                        SELECT
                            AppointmentID,
                            AppointmentStatus
                        FROM Appointments WITH (UPDLOCK, HOLDLOCK)
                        WHERE AppointmentID = @appointmentID
                    `);

                if (result.recordset.length === 0) {
                    await transaction.rollback();

                    sendJSON(404, {
                        success: false,
                        message: "Appointment request not found."
                    });

                    return true;
                }

                if (result.recordset[0].AppointmentStatus !== "Pending") {
                    await transaction.rollback();

                    sendJSON(409, {
                        success: false,
                        message: "This appointment request has already been reviewed."
                    });

                    return true;
                }

                await new sql.Request(transaction)
                    .input("appointmentID", sql.Int, appointmentID)
                    .input("decision", sql.NVarChar(20), decision)
                    .input("decisionNote", sql.NVarChar(500), decisionNote || null)
                    .query(`
                        UPDATE Appointments
                        SET
                            AppointmentStatus = @decision,
                            DecisionNote = @decisionNote,
                            UpdatedAt = SYSDATETIME()
                        WHERE AppointmentID = @appointmentID
                    `);

                await transaction.commit();

                sendJSON(200, {
                    success: true,
                    message: decision === "Approved"
                        ? "Appointment request approved successfully."
                        : "Appointment request rejected successfully."
                });

                return true;

            } catch (error) {
                await transaction.rollback();
                throw error;
            }

        } catch (error) {
            console.error("Appointment decision error:", error);

            sendJSON(500, {
                success: false,
                message: "Unable to process the appointment decision."
            });

            return true;
        }
    }

    if (
        request.method === "POST" &&
        requestPath === "/api/health-worker/appointment-complete"
    ) {
        try {
            const healthWorker = await authenticateHealthWorker(request);

            if (!healthWorker) {
                sendJSON(401, {
                    success: false,
                    message: "Authentication required."
                });
                return true;
            }

            let body = "";

            for await (const chunk of request) {
                body += chunk;

                if (body.length > 10000) {
                    sendJSON(413, {
                        success: false,
                        message: "Request body is too large."
                    });
                    return true;
                }
            }

            let data;

            try {
                data = JSON.parse(body);
            } catch {
                sendJSON(400, {
                    success: false,
                    message: "Invalid request data."
                });
                return true;
            }

            const appointmentID = Number(data.appointmentID);

            if (
                !Number.isInteger(appointmentID) ||
                appointmentID <= 0
            ) {
                sendJSON(400, {
                    success: false,
                    message: "Invalid appointment ID."
                });
                return true;
            }

            const pool = await getPool();
            const transaction = new sql.Transaction(pool);

            await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);

            try {
                const result = await new sql.Request(transaction)
                    .input("appointmentID", sql.Int, appointmentID)
                    .query(`
                        SELECT
                            a.AppointmentID,
                            a.AppointmentStatus,
                            s.ScheduleDate
                        FROM Appointments a WITH (UPDLOCK, HOLDLOCK)
                        INNER JOIN Schedules s
                            ON a.ScheduleID = s.ScheduleID
                        WHERE a.AppointmentID = @appointmentID
                    `);

                if (result.recordset.length === 0) {
                    await transaction.rollback();

                    sendJSON(404, {
                        success: false,
                        message: "Appointment not found."
                    });
                    return true;
                }

                const appointment = result.recordset[0];

                if (appointment.AppointmentStatus !== "Approved") {
                    await transaction.rollback();

                    sendJSON(409, {
                        success: false,
                        message: "Only approved appointments can be marked as completed."
                    });
                    return true;
                }

                const completionResult = await new sql.Request(transaction)
                    .input("appointmentID", sql.Int, appointmentID)
                    .query(`
                        UPDATE Appointments
                        SET
                            AppointmentStatus = 'Completed',
                            CompletedAt = SYSDATETIME(),
                            UpdatedAt = SYSDATETIME()
                        WHERE AppointmentID = @appointmentID
                            AND AppointmentStatus = 'Approved'
                            AND EXISTS (
                                SELECT 1
                                FROM Schedules s
                                WHERE s.ScheduleID = Appointments.ScheduleID
                                    AND s.ScheduleDate <= CONVERT(date, SYSDATETIME())
                            )
                    `);

                if (completionResult.rowsAffected[0] === 0) {
                    await transaction.rollback();

                    sendJSON(409, {
                        success: false,
                        message: "The appointment cannot be completed before its scheduled date."
                    });
                    return true;
                }

                await transaction.commit();

                sendJSON(200, {
                    success: true,
                    message: "Appointment marked as completed successfully."
                });

                return true;

            } catch (error) {
                await transaction.rollback();
                throw error;
            }

        } catch (error) {
            console.error("Appointment completion error:", error);

            sendJSON(500, {
                success: false,
                message: "Unable to mark appointment as completed."
            });

            return true;
        }
    }

    return false;
}

module.exports = { handleHealthWorkerAppointmentRoutes };
