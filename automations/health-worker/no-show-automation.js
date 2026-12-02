
const { getPool } = require("../../db");

let intervalID = null;
let isRunning = false;

async function markMissedAppointments() {
    if (isRunning) return;

    isRunning = true;

    try {
        const pool = await getPool();
        const request = pool.request();

        request.timeout = 30000;

        const result = await request.query(`
            UPDATE a
            SET
                a.AppointmentStatus = 'NoShow',
                a.UpdatedAt = SYSDATETIME()

            OUTPUT INSERTED.AppointmentID

            FROM dbo.Appointments a

            INNER JOIN dbo.Schedules s
                ON a.ScheduleID = s.ScheduleID

            WHERE
                a.AppointmentStatus = 'Approved'

                AND DATEADD(
                    SECOND,
                    DATEDIFF(
                        SECOND,
                        CAST('00:00:00' AS TIME),
                        s.EndTime
                    ),
                    CAST(s.ScheduleDate AS DATETIME2)
                ) <= SYSDATETIME();
        `);

        const updatedCount = result.recordset.length;

        if (updatedCount > 0) {
            console.log(
                `Automatic No Show: ${updatedCount} appointment(s) updated.`,
                result.recordset
            );
        }

    } catch (error) {
        console.error("Automatic No Show error:", error);

    } finally {
        isRunning = false;
    }
}

function startNoShowAutomation() {
    if (intervalID) return;

    console.log("Automatic No Show process started.");

    markMissedAppointments();

    intervalID = setInterval(
        markMissedAppointments,
        60 * 1000
    );
}

module.exports = {
    startNoShowAutomation
};