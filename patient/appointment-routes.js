const { sql, getPool } = require("../db");
const { authenticatePatient } = require("./patient-auth");

async function handleAppointmentRoutes(req, res, pathname) {

    if (
        req.method === "GET" &&
        pathname === "/api/patient/available-schedules"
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
                .query(`
                SELECT
                    available.ScheduleID,
                    available.ScheduleDate,
                    available.StartTime,
                    available.EndTime,
                    available.Capacity
                FROM Schedules AS available
                WHERE available.ScheduleStatus = 'Available'
                AND available.ScheduleDate >= CAST(GETDATE() AS DATE)
                AND available.Capacity > 0
                AND NOT EXISTS (
                    SELECT 1
                    FROM Schedules AS blocked
                    WHERE blocked.StaffID = available.StaffID
                        AND blocked.ScheduleDate = available.ScheduleDate
                        AND blocked.ScheduleStatus = 'Closed'
                        AND blocked.ScheduleID <> available.ScheduleID
                        AND blocked.StartTime < available.EndTime
                        AND blocked.EndTime > available.StartTime
                )
                ORDER BY available.ScheduleDate ASC, available.StartTime ASC
     `);

            res.writeHead(200, {
                "Content-Type": "application/json",
                "Cache-Control": "no-store"
            });

            res.end(JSON.stringify({
                success: true,
                schedules: result.recordset
            }));

            return true;

        } catch (error) {
            console.error("Available schedules error:", error);

            res.writeHead(500, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                success: false,
                message: "Unable to retrieve available schedules."
            }));

            return true;
        }
    }

        if (
        req.method === "POST" &&
        pathname === "/api/patient/book-appointment"
    ) {
        let transaction;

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

                if (body.length > 10000) {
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

            const scheduleID = Number(data.scheduleID);
            const visitPurpose = String(data.visitPurpose || "").trim();
            const additionalDetails = String(data.additionalDetails || "").trim();

            if (
                !Number.isInteger(scheduleID) ||
                scheduleID <= 0 ||
                !visitPurpose ||
                visitPurpose.length > 255 ||
                additionalDetails.length > 4000
            ) {
                res.writeHead(400, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "Please provide valid appointment details."
                }));

                return true;
            }

            const pool = await getPool();

            transaction = new sql.Transaction(pool);

            await transaction.begin(
                sql.ISOLATION_LEVEL.SERIALIZABLE
            );

            const patientResult = await new sql.Request(transaction)
                .input("userID", sql.Int, patient.UserID)
                .query(`
                    SELECT PatientID
                    FROM Patients
                    WHERE UserID = @userID
                `);

            if (patientResult.recordset.length === 0) {
                throw new Error("Patient record not found.");
            }

            const patientID = patientResult.recordset[0].PatientID;

            const scheduleResult = await new sql.Request(transaction)
                .input("scheduleID", sql.Int, scheduleID)
                .query(`
                       SELECT
                        ScheduleID,
                        StaffID,
                        ScheduleDate,
                        StartTime,
                        EndTime,
                        Capacity,
                        ScheduleStatus,
                        CASE
                            WHEN ScheduleDate > CAST(GETDATE() AS DATE)
                              OR (
                                  ScheduleDate = CAST(GETDATE() AS DATE)
                                  AND StartTime > CAST(GETDATE() AS TIME)
                              )
                            THEN 1
                            ELSE 0
                        END AS IsFuture
                    FROM Schedules WITH (UPDLOCK, HOLDLOCK)
                    WHERE ScheduleID = @scheduleID
                `);

            if (scheduleResult.recordset.length === 0) {
                await transaction.rollback();
                transaction = null;

                res.writeHead(404, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "Schedule not found."
                }));

                return true;
            }

            const schedule = scheduleResult.recordset[0];

            if (
                schedule.ScheduleStatus !== "Available" ||
                schedule.IsFuture !== 1
            ) {
                await transaction.rollback();
                transaction = null;

                res.writeHead(400, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "This schedule is no longer available."
                }));

                return true;
            }

            const blockedScheduleResult = await new sql.Request(transaction)
                .input("scheduleID", sql.Int, scheduleID)
                .query(`
                    SELECT TOP 1 blocked.ScheduleID
                    FROM Schedules AS selected
                    INNER JOIN Schedules AS blocked WITH (UPDLOCK, HOLDLOCK)
                        ON blocked.StaffID = selected.StaffID
                    AND blocked.ScheduleDate = selected.ScheduleDate
                    AND blocked.ScheduleStatus = 'Closed'
                    AND blocked.ScheduleID <> selected.ScheduleID
                    AND blocked.StartTime < selected.EndTime
                    AND blocked.EndTime > selected.StartTime
                    WHERE selected.ScheduleID = @scheduleID
                `);

            if (blockedScheduleResult.recordset.length > 0) {
                await transaction.rollback();
                transaction = null;

                res.writeHead(409, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "This schedule overlaps with a blocked time."
                }));

                return true;
            }

            const existingBooking = await new sql.Request(transaction)
                .input("patientID", sql.Int, patientID)
                .input("scheduleID", sql.Int, scheduleID)
                .query(`
                  SELECT AppointmentID
                    FROM Appointments
                    WHERE PatientID = @patientID
                    AND ScheduleID = @scheduleID
                    AND AppointmentStatus IN ('Pending', 'Approved')
                `);

            if (existingBooking.recordset.length > 0) {
                await transaction.rollback();
                transaction = null;

                res.writeHead(409, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "You have already booked this schedule."
                }));

                return true;
            }

            const capacityResult = await new sql.Request(transaction)
                .input("scheduleID", sql.Int, scheduleID)
                .query(`
                    SELECT COUNT(*) AS OccupiedSlots
                    FROM Appointments
                    WHERE ScheduleID = @scheduleID
                      AND AppointmentStatus IN ('Pending', 'Approved')
                `);

            if (
                capacityResult.recordset[0].OccupiedSlots >=
                schedule.Capacity
            ) {
                await transaction.rollback();
                transaction = null;

                res.writeHead(409, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "This schedule is already full."
                }));

                return true;
            }

            const insertResult = await new sql.Request(transaction)
                .input("patientID", sql.Int, patientID)
                .input("scheduleID", sql.Int, scheduleID)
                .input("visitPurpose", sql.NVarChar(255), visitPurpose)
                .input("additionalDetails", sql.NVarChar(sql.MAX), additionalDetails || null)
                .query(`
                    INSERT INTO Appointments (
                        PatientID,
                        ScheduleID,
                        VisitPurpose,
                        AdditionalDetails
                    )
                    OUTPUT INSERTED.AppointmentID
                    VALUES (
                        @patientID,
                        @scheduleID,
                        @visitPurpose,
                        @additionalDetails
                    )
                `);

            await transaction.commit();
            transaction = null;

            res.writeHead(201, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                success: true,
                message: "Appointment request submitted successfully.",
                appointmentID: insertResult.recordset[0].AppointmentID
            }));

            return true;

        } catch (error) {
            if (transaction) {
                try {
                    await transaction.rollback();
                } catch (rollbackError) {
                    console.error("Appointment rollback error:", rollbackError);
                }
            }

            console.error("Appointment booking error:", error);

            res.writeHead(500, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                success: false,
                message: "Unable to submit your appointment request."
            }));

            return true;
        }
    }

    if (
        req.method === "POST" &&
        /^\/api\/patient\/appointments\/\d+\/cancel$/.test(pathname)
    ) {
        let transaction;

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

            const appointmentID = Number(
                pathname.split("/")[4]
            );

            const pool = await getPool();

            transaction = new sql.Transaction(pool);
            await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);

            const patientResult = await new sql.Request(transaction)
                .input("userID", sql.Int, patient.UserID)
                .query(`
                SELECT PatientID
                FROM Patients
                WHERE UserID = @userID
            `);

            if (patientResult.recordset.length === 0) {
                throw new Error("Patient record not found.");
            }

            const patientID = patientResult.recordset[0].PatientID;

            const result = await new sql.Request(transaction)
                .input("appointmentID", sql.Int, appointmentID)
                .input("patientID", sql.Int, patientID)
                .query(`
                UPDATE Appointments
                SET AppointmentStatus = 'Cancelled'
                OUTPUT INSERTED.AppointmentID
                WHERE AppointmentID = @appointmentID
                  AND PatientID = @patientID
                  AND AppointmentStatus IN ('Pending', 'Approved')
            `);

            if (result.recordset.length === 0) {
                await transaction.rollback();
                transaction = null;

                res.writeHead(400, {
                    "Content-Type": "application/json"
                });

                res.end(JSON.stringify({
                    success: false,
                    message: "Appointment cannot be cancelled or was not found."
                }));

                return true;
            }

            await transaction.commit();
            transaction = null;

            res.writeHead(200, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                success: true,
                message: "Appointment cancelled successfully."
            }));

            return true;

        } catch (error) {
            if (transaction) {
                try {
                    await transaction.rollback();
                } catch (rollbackError) {
                    console.error("Cancellation rollback error:", rollbackError);
                }
            }

            console.error("Appointment cancellation error:", error);

            res.writeHead(500, {
                "Content-Type": "application/json"
            });

            res.end(JSON.stringify({
                success: false,
                message: "Unable to cancel your appointment."
            }));

            return true;
        }
    }

    return false;
}

module.exports = { handleAppointmentRoutes };