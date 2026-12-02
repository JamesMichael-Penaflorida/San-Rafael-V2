
const { sql, getPool } = require("../db");
const { authenticateHealthWorker } = require("./health-worker-auth");

async function handleHealthWorkerReportsRoutes(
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
        requestPath === "/api/health-worker/reports"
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

            const startDate = url.searchParams.get("startDate");
            const endDate = url.searchParams.get("endDate");

            const isValidDate = (value) => {
                if (
                    typeof value !== "string" ||
                    !/^\d{4}-\d{2}-\d{2}$/.test(value)
                ) {
                    return false;
                }

                const date = new Date(`${value}T00:00:00.000Z`);

                return (
                    !Number.isNaN(date.getTime()) &&
                    date.toISOString().slice(0, 10) === value
                );
            };

            if (
                !isValidDate(startDate) ||
                !isValidDate(endDate)
            ) {
                sendJSON(400, {
                    success: false,
                    message: "Please provide valid start and end dates."
                });

                return true;
            }

            if (startDate > endDate) {
                sendJSON(400, {
                    success: false,
                    message: "Start date cannot be later than end date."
                });

                return true;
            }

            const pool = await getPool();

            // 1. APPOINTMENT SUMMARY

            const summaryResult = await pool.request()
                .input("startDate", sql.Date, startDate)
                .input("endDate", sql.Date, endDate)
                .query(`
                    SELECT
                        COUNT(*) AS totalAppointments,

                        COALESCE(
                            SUM(
                                CASE
                                    WHEN a.AppointmentStatus = 'Completed'
                                    THEN 1
                                    ELSE 0
                                END
                            ),
                            0
                        ) AS completedAppointments,

                        COALESCE(
                            SUM(
                                CASE
                                    WHEN a.AppointmentStatus = 'Pending'
                                    THEN 1
                                    ELSE 0
                                END
                            ),
                            0
                        ) AS pendingAppointments

                    FROM Appointments a

                    INNER JOIN Schedules s
                        ON a.ScheduleID = s.ScheduleID

                    WHERE s.ScheduleDate >= @startDate
                        AND s.ScheduleDate <= @endDate
                `);

            // 2. NEW PATIENT REGISTRATIONS

            const patientResult = await pool.request()
                .input("startDate", sql.Date, startDate)
                .input("endDate", sql.Date, endDate)
                .query(`
                    SELECT
                        COUNT(*) AS newPatients

                    FROM Patients

                    WHERE RegistrationDate >= @startDate
                        AND RegistrationDate < DATEADD(
                            DAY,
                            1,
                            @endDate
                        )
                `);

            // 3. DAILY APPOINTMENT VOLUME

            const volumeResult = await pool.request()
                .input("startDate", sql.Date, startDate)
                .input("endDate", sql.Date, endDate)
                .query(`
                    SELECT
                        CONVERT(
                            VARCHAR(10),
                            s.ScheduleDate,
                            23
                        ) AS appointmentDate,

                        COUNT(*) AS appointmentCount

                    FROM Appointments a

                    INNER JOIN Schedules s
                        ON a.ScheduleID = s.ScheduleID

                    WHERE s.ScheduleDate >= @startDate
                        AND s.ScheduleDate <= @endDate

                    GROUP BY s.ScheduleDate

                    ORDER BY s.ScheduleDate ASC
                `);

            // 4. APPOINTMENT STATUS DISTRIBUTION

            const statusResult = await pool.request()
                .input("startDate", sql.Date, startDate)
                .input("endDate", sql.Date, endDate)
                .query(`
                    SELECT
                        a.AppointmentStatus,
                        COUNT(*) AS appointmentCount

                    FROM Appointments a

                    INNER JOIN Schedules s
                        ON a.ScheduleID = s.ScheduleID

                    WHERE s.ScheduleDate >= @startDate
                        AND s.ScheduleDate <= @endDate

                    GROUP BY a.AppointmentStatus

                    ORDER BY a.AppointmentStatus ASC
                `);

            const summary = summaryResult.recordset[0];
            const newPatients = patientResult.recordset[0].newPatients;

            const appointmentStatuses = [
                "Pending",
                "Approved",
                "Completed",
                "Rejected",
                "Cancelled",
                "NoShow"
            ];

            const statusCounts = Object.fromEntries(
                appointmentStatuses.map(status => [status, 0])
            );

            for (const row of statusResult.recordset) {
                if (
                    Object.prototype.hasOwnProperty.call(
                        statusCounts,
                        row.AppointmentStatus
                    )
                ) {
                    statusCounts[row.AppointmentStatus] =
                        row.appointmentCount;
                }
            }

            // 5. REPORT PREVIEW

            const reportPreview = [
                {
                    summary: "Total appointments",
                    count: summary.totalAppointments,
                    interpretation:
                        "Total appointments scheduled during the selected period."
                },
                {
                    summary: "Completed appointments",
                    count: summary.completedAppointments,
                    interpretation:
                        "Appointments recorded as completed."
                },
                {
                    summary: "Pending appointments",
                    count: summary.pendingAppointments,
                    interpretation:
                        "Appointments awaiting health worker review."
                },
                {
                    summary: "New patients",
                    count: newPatients,
                    interpretation:
                        "Patients registered during the selected period."
                }
            ];

            sendJSON(200, {
                success: true,
                message: "Report generated successfully.",

                dateRange: {
                    startDate,
                    endDate
                },

                summary: {
                    totalAppointments: summary.totalAppointments,
                    completedAppointments: summary.completedAppointments,
                    pendingAppointments: summary.pendingAppointments,
                    newPatients
                },

                appointmentVolume: volumeResult.recordset,

                appointmentStatuses: appointmentStatuses.map(status => ({
                    status,
                    count: statusCounts[status]
                })),

                reportPreview
            });

            return true;

        } catch (error) {
            console.error("Health Worker reports error:", error);

            sendJSON(500, {
                success: false,
                message: "Unable to generate the report."
            });

            return true;
        }
    }

    return false;
}

module.exports = {
    handleHealthWorkerReportsRoutes
};
