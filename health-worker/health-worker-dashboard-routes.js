const { sql, getPool } = require("../db");
const { authenticateHealthWorker } = require("./health-worker-auth");

async function handleHealthWorkerDashboardRoutes(
    request,
    response,
    requestPath
) {
    if (requestPath !== "/api/health-worker/dashboard-summary") {
        return false;
    }

    const sendJSON = (statusCode, data) => {
        response.writeHead(statusCode, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store"
        });
        response.end(JSON.stringify(data));
    };

    if (request.method !== "GET") {
        response.writeHead(405, {
            "Allow": "GET",
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store"
        });
        response.end(JSON.stringify({
            success: false,
            message: "Method not allowed."
        }));
        return true;
    }

    try {
        const healthWorker = await authenticateHealthWorker(request);

        if (!healthWorker) {
            sendJSON(401, {
                success: false,
                message: "Authentication required."
            });
            return true;
        }

        const pool = await getPool();
        const result = await pool.request()
            .input("pendingLimit", sql.Int, 6)
            .input("activityLimit", sql.Int, 6)
            .query(`
                DECLARE @today DATE = CONVERT(DATE, GETDATE());
                DECLARE @currentTime TIME = CONVERT(TIME, GETDATE());

                SELECT
                    @today AS TodayDate,
                    (SELECT COUNT(*) FROM Patients) AS TotalPatients,
                    COUNT(*) AS TotalAppointments,
                    COUNT(CASE WHEN AppointmentStatus = 'Pending' THEN 1 END) AS PendingAppointments,
                    COUNT(CASE WHEN AppointmentStatus = 'Approved' THEN 1 END) AS ApprovedAppointments
                FROM Appointments;

                SELECT
                    COUNT(*) AS TotalAppointments,
                    COUNT(CASE WHEN a.AppointmentStatus = 'Pending' THEN 1 END) AS PendingAppointments,
                    COUNT(CASE WHEN a.AppointmentStatus = 'Approved' THEN 1 END) AS ApprovedAppointments,
                    COUNT(CASE WHEN a.AppointmentStatus = 'Rejected' THEN 1 END) AS RejectedAppointments,
                    COUNT(CASE WHEN a.AppointmentStatus = 'Cancelled' THEN 1 END) AS CancelledAppointments
                FROM Appointments AS a
                INNER JOIN Schedules AS s
                    ON s.ScheduleID = a.ScheduleID
                WHERE s.ScheduleDate = @today;

                SELECT TOP (@pendingLimit)
                    a.AppointmentID,
                    p.FirstName,
                    p.LastName,
                    a.AppointmentStatus,
                    s.ScheduleDate,
                    s.StartTime,
                    s.EndTime
                FROM Appointments AS a
                INNER JOIN Patients AS p
                    ON p.PatientID = a.PatientID
                INNER JOIN Schedules AS s
                    ON s.ScheduleID = a.ScheduleID
                WHERE a.AppointmentStatus = 'Pending'
                ORDER BY
                    CASE
                        WHEN s.ScheduleDate > @today
                          OR (s.ScheduleDate = @today AND s.StartTime > @currentTime)
                        THEN 0
                        ELSE 1
                    END,
                    CASE
                        WHEN s.ScheduleDate > @today
                          OR (s.ScheduleDate = @today AND s.StartTime > @currentTime)
                        THEN s.ScheduleDate
                    END ASC,
                    CASE
                        WHEN s.ScheduleDate > @today
                          OR (s.ScheduleDate = @today AND s.StartTime > @currentTime)
                        THEN s.StartTime
                    END ASC,
                    CASE
                        WHEN s.ScheduleDate < @today
                          OR (s.ScheduleDate = @today AND s.StartTime <= @currentTime)
                        THEN s.ScheduleDate
                    END DESC,
                    a.RequestDate DESC;

                SELECT TOP (@activityLimit)
                    a.AppointmentID,
                    p.FirstName,
                    p.LastName,
                    a.AppointmentStatus,
                    a.RequestDate,
                    s.ScheduleDate,
                    s.StartTime
                FROM Appointments AS a
                INNER JOIN Patients AS p
                    ON p.PatientID = a.PatientID
                INNER JOIN Schedules AS s
                    ON s.ScheduleID = a.ScheduleID
                ORDER BY a.RequestDate DESC, a.AppointmentID DESC;

                SELECT
                    s.ScheduleID,
                    s.ScheduleDate,
                    s.StartTime,
                    s.EndTime,
                    s.Capacity,
                    COUNT(a.AppointmentID) AS BookedCount,
                    CASE
                        WHEN s.Capacity - COUNT(a.AppointmentID) > 0
                        THEN s.Capacity - COUNT(a.AppointmentID)
                        ELSE 0
                    END AS RemainingCapacity
                FROM Schedules AS s
                LEFT JOIN Appointments AS a
                    ON a.ScheduleID = s.ScheduleID
                    AND a.AppointmentStatus IN ('Pending', 'Approved')
                WHERE s.ScheduleDate = @today
                    AND s.ScheduleStatus = 'Available'
                    AND s.StartTime > @currentTime
                    AND NOT EXISTS (
                        SELECT 1
                        FROM Schedules AS blocked
                        WHERE blocked.StaffID = s.StaffID
                            AND blocked.ScheduleDate = s.ScheduleDate
                            AND blocked.ScheduleStatus = 'Closed'
                            AND blocked.ScheduleID <> s.ScheduleID
                            AND blocked.StartTime < s.EndTime
                            AND blocked.EndTime > s.StartTime
                    )
                GROUP BY
                    s.ScheduleID,
                    s.ScheduleDate,
                    s.StartTime,
                    s.EndTime,
                    s.Capacity
                HAVING s.Capacity - COUNT(a.AppointmentID) > 0
                ORDER BY s.StartTime ASC;
            `);

        const [totalsRows, todayRows, pendingRequests, recentRequests, remainingSchedules] =
            result.recordsets;
        const totals = totalsRows[0];
        const today = todayRows[0];
        const remainingCapacity = remainingSchedules.reduce(
            (totalCapacity, schedule) =>
                totalCapacity + Number(schedule.RemainingCapacity),
            0
        );

        sendJSON(200, {
            success: true,
            totals,
            today,
            todayDate: totals.TodayDate,
            pendingRequests,
            recentRequests,
            remainingCapacity,
            remainingSchedules,
            activityNote: "Recent activity is based on appointment request dates. Status-change history is not stored."
        });
        return true;
    } catch (error) {
        console.error("Health Worker dashboard summary error:", error);
        sendJSON(500, {
            success: false,
            message: "Unable to retrieve dashboard information."
        });
        return true;
    }
}

module.exports = { handleHealthWorkerDashboardRoutes };
