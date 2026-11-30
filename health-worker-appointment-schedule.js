
document.addEventListener("DOMContentLoaded", () => {
    const dateLabel = document.querySelector(".schedule-date-label");
    const dateButtons = document.querySelectorAll(".schedule-arrow-group button");

    const viewButtons = [...document.querySelectorAll(".schedule-view-group button")];

    const todayButton = viewButtons.find(button =>
        button.textContent.trim() === "Today"
    );

    const dayButton = viewButtons.find(button =>
        button.textContent.trim() === "Day"
    );

    const weekButton = viewButtons.find(button =>
        button.textContent.trim() === "Week"
    );

    const dayStatus = document.querySelector(".schedule-day-status");
    const emptyState = document.querySelector(".daily-schedule-empty");
    const cardFootnote = document.querySelector(".schedule-card-footnote");
    const connectionNote = document.querySelector(".schedule-connection-note");
    const scheduleHeading = document.querySelector(".schedule-card-heading");
    
    const blockTimeButton = document.querySelector(".block-time-button");
    const blockTimeDialog = document.querySelector("#block-time-dialog");
    const blockTimeForm = document.querySelector("#block-time-form");
    const blockDateInput = document.querySelector("#block-date");
    const blockStartTimeInput = document.querySelector("#block-start-time");
    const blockEndTimeInput = document.querySelector("#block-end-time");
    const cancelBlockTimeButton = document.querySelector("#cancel-block-time");
    const blockTimeMessage = document.querySelector("#block-time-message");

    const createScheduleButton = document.querySelector("#create-schedule-button");
    const createScheduleDialog = document.querySelector("#create-schedule-dialog");
    const createScheduleForm = document.querySelector("#create-schedule-form");
    const createScheduleDate = document.querySelector("#create-schedule-date");
    const createScheduleStart = document.querySelector("#create-schedule-start");
    const createScheduleEnd = document.querySelector("#create-schedule-end");
    const createScheduleCapacity = document.querySelector("#create-schedule-capacity");
    const createScheduleMessage = document.querySelector("#create-schedule-message");
    const cancelCreateScheduleButton = document.querySelector("#cancel-create-schedule");

    let selectedDate = new Date();
    let viewMode = "day";

    function formatDate(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");

        return `${year}-${month}-${day}`;
    }

    function parseDate(value) {
        const [year, month, day] = String(value).slice(0, 10).split("-").map(Number);
        return new Date(year, month - 1, day);
    }

    function displayDate(date) {
        return date.toLocaleDateString("en-PH", {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric"
        });
    }

    function getWeekStart(date) {
        const start = new Date(date);
        const day = start.getDay();

        start.setDate(start.getDate() - (day === 0 ? 6 : day - 1));
        start.setHours(0, 0, 0, 0);

        return start;
    }

    function getWeekEnd(date) {
        const end = getWeekStart(date);
        end.setDate(end.getDate() + 6);
        return end;
    }

    function updateDateLabel() {
        if (viewMode === "week") {
            const start = getWeekStart(selectedDate);
            const end = getWeekEnd(selectedDate);

            dateLabel.textContent =
                `${start.toLocaleDateString("en-PH", {
                    month: "short",
                    day: "numeric"
                })} – ${end.toLocaleDateString("en-PH", {
                    month: "short",
                    day: "numeric",
                    year: "numeric"
                })}`;
        } else {
            dateLabel.textContent = displayDate(selectedDate);
        }
    }

    function updateViewButtons() {
        dayButton.classList.toggle("is-selected", viewMode === "day");
        weekButton.classList.toggle("is-selected", viewMode === "week");

        dayButton.setAttribute("aria-pressed", String(viewMode === "day"));
        weekButton.setAttribute("aria-pressed", String(viewMode === "week"));
    }

    function formatTime(value) {
        if (!value) return "Time unavailable";

        const match = String(value).match(/T(\d{2}):(\d{2})/);

        if (match) {
            const hours = Number(match[1]);
            const minutes = Number(match[2]);
            const time = new Date();

            time.setHours(hours, minutes, 0, 0);

            return time.toLocaleTimeString("en-PH", {
                hour: "numeric",
                minute: "2-digit",
                hour12: true
            });
        }

        return String(value).slice(0, 5);
    }

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[character]);
    }

    function getScheduleList(data) {
        if (Array.isArray(data.schedules)) return data.schedules;
        if (Array.isArray(data.data)) return data.data;
        return [];
    }

    function createScheduleEntry(schedule) {
        const booked = Number(schedule.BookedCount ?? 0);
        const capacity = Number(schedule.Capacity ?? 0);
        const available = Math.max(capacity - booked, 0);
        const originalStatus = schedule.ScheduleStatus || "Unavailable";

        const status = originalStatus === "Closed"
            ? "Closed"
            : originalStatus === "Available" && available === 0
                ? "Fully Booked"
                : originalStatus;

        return `
            <article class="schedule-entry">
                <div class="schedule-entry-time">
                    <strong>${escapeHTML(formatTime(schedule.StartTime))}</strong>
                    <span>${escapeHTML(formatTime(schedule.EndTime))}</span>
                </div>

                <div class="schedule-entry-information">
                    <strong>Schedule #${escapeHTML(schedule.ScheduleID)}</strong>
                    <span>${booked} booked · ${available} available · ${capacity} capacity</span>
                </div>

                <span class="schedule-entry-status ${
            status === "Closed"
                ? "is-closed"
                : status === "Fully Booked"
                    ? "is-full"
                    : "is-available"
                            }">
                    ${escapeHTML(status)}
                </span>
            </article>
        `;
    }

    function renderSchedules(schedules) {
        const existingList = document.querySelector(".daily-schedule-list");

        if (existingList) {
            existingList.remove();
        }

        updateDateLabel();

        const total = schedules.length;

        dayStatus.textContent =
            `${total} schedule${total === 1 ? "" : "s"}`;

        if (total === 0) {
            emptyState.hidden = false;
            emptyState.querySelector("strong").textContent = "No schedule to display";

            emptyState.querySelector("p").textContent =
                viewMode === "week"
                    ? "No schedules are available for this week."
                    : "There are no schedules for this date.";

            cardFootnote.textContent = "No schedules found.";
            return;
        }

        emptyState.hidden = true;

        const list = document.createElement("div");
        list.className = "daily-schedule-list";

        if (viewMode === "day") {
            list.innerHTML = schedules.map(createScheduleEntry).join("");
        } else {
            const start = getWeekStart(selectedDate);
            const groups = new Map();

            for (let i = 0; i < 7; i++) {
                const date = new Date(start);
                date.setDate(start.getDate() + i);
                groups.set(formatDate(date), []);
            }

            schedules.forEach(schedule => {
                const dateKey = String(schedule.ScheduleDate).slice(0, 10);

                if (groups.has(dateKey)) {
                    groups.get(dateKey).push(schedule);
                }
            });

            list.innerHTML = [...groups.entries()].map(([date, daySchedules]) => {
                const dateHeading = displayDate(parseDate(date));

                return `
                    <section class="schedule-week-day">
                        <h4 class="schedule-week-date">${escapeHTML(dateHeading)}</h4>
                        ${daySchedules.length
                            ? daySchedules.map(createScheduleEntry).join("")
                            : `<p class="schedule-week-empty">No schedules for this day.</p>`
                        }
                    </section>
                `;
            }).join("");
        }

        scheduleHeading.after(list);

        cardFootnote.textContent =
            `${total} schedule${total === 1 ? "" : "s"} displayed.`;
    }

    async function loadSchedules() {
        updateDateLabel();
        updateViewButtons();

        dayStatus.textContent = "Loading...";
        connectionNote.textContent = "Loading schedule data...";

        emptyState.hidden = false;
        emptyState.querySelector("strong").textContent = "Loading schedules";
        emptyState.querySelector("p").textContent =
            "Please wait while schedule data is retrieved.";

        const existingList = document.querySelector(".daily-schedule-list");

        if (existingList) {
            existingList.remove();
        }

        let url;

        if (viewMode === "week") {
            const start = getWeekStart(selectedDate);
            const end = getWeekEnd(selectedDate);

            url = `/api/health-worker/schedules?startDate=${formatDate(start)}&endDate=${formatDate(end)}`;
        } else {
            url = `/api/health-worker/schedules?date=${formatDate(selectedDate)}`;
        }

        try {
            const response = await fetch(url, {
                method: "GET",
                credentials: "same-origin",
                headers: {
                    "Accept": "application/json"
                }
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Unable to retrieve schedules.");
            }

            const schedules = getScheduleList(data);

            renderSchedules(schedules);

            connectionNote.textContent =
                "Schedule data connected successfully.";

        } catch (error) {
            dayStatus.textContent = "Unavailable";

            emptyState.hidden = false;
            emptyState.querySelector("strong").textContent =
                "Unable to load schedules";

            emptyState.querySelector("p").textContent = error.message;

            cardFootnote.textContent =
                "Schedule data could not be retrieved.";

            connectionNote.textContent =
                "Check your health worker session and server connection.";
        }
    }

    dateButtons[0].disabled = false;
    dateButtons[1].disabled = false;

    todayButton.disabled = false;
    dayButton.disabled = false;
    weekButton.disabled = false;
    blockTimeButton.disabled = false;
    createScheduleButton.disabled = false;

    blockTimeButton.addEventListener("click", () => {
    blockDateInput.value = formatDate(selectedDate);
    blockStartTimeInput.value = "";
    blockEndTimeInput.value = "";
    blockTimeMessage.textContent = "";

    blockTimeDialog.showModal();
    });

    createScheduleButton.addEventListener("click", () => {
        createScheduleDate.value = formatDate(selectedDate);
        createScheduleStart.value = "";
        createScheduleEnd.value = "";
        createScheduleCapacity.value = "10";
        createScheduleMessage.textContent = "";

        createScheduleDialog.showModal();
    });

    cancelCreateScheduleButton.addEventListener("click", () => {
        createScheduleDialog.close();
    });

    dateButtons[0].addEventListener("click", () => {
        selectedDate.setDate(
            selectedDate.getDate() - (viewMode === "week" ? 7 : 1)
        );

        loadSchedules();
    });

    dateButtons[1].addEventListener("click", () => {
        selectedDate.setDate(
            selectedDate.getDate() + (viewMode === "week" ? 7 : 1)
        );

        loadSchedules();
    });

    cancelBlockTimeButton.addEventListener("click", () => {
    blockTimeDialog.close();
    });

    todayButton.addEventListener("click", () => {
        selectedDate = new Date();
        viewMode = "day";
        loadSchedules();
    });

    dayButton.addEventListener("click", () => {
        viewMode = "day";
        loadSchedules();
    });

    weekButton.addEventListener("click", () => {
        viewMode = "week";
        loadSchedules();
    });

    loadSchedules();

    blockTimeForm.addEventListener("submit", async event => {
        event.preventDefault();

        const scheduleDate = blockDateInput.value;
        const startTime = blockStartTimeInput.value;
        const endTime = blockEndTimeInput.value;

        blockTimeMessage.textContent = "";

        if (!scheduleDate || !startTime || !endTime) {
            blockTimeMessage.textContent = "Please complete all fields.";
            return;
        }

        if (startTime >= endTime) {
            blockTimeMessage.textContent =
                "End time must be later than start time.";
            return;
        }

        try {
            const response = await fetch("/api/health-worker/schedules", {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify({
                    scheduleDate,
                    startTime,
                    endTime,
                    capacity: 1,
                    scheduleStatus: "Closed"
                })
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Unable to block this time.");
            }

            blockTimeDialog.close();
            blockTimeForm.reset();

            selectedDate = parseDate(scheduleDate);
            viewMode = "day";

            await loadSchedules();

        } catch (error) {
            blockTimeMessage.textContent = error.message;
        }
    });

    createScheduleForm.addEventListener("submit", async event => {
        event.preventDefault();

        const scheduleDate = createScheduleDate.value;
        const startTime = createScheduleStart.value;
        const endTime = createScheduleEnd.value;
        const capacity = Number(createScheduleCapacity.value);

        createScheduleMessage.textContent = "";

        if (!scheduleDate || !startTime || !endTime) {
            createScheduleMessage.textContent = "Please complete all fields.";
            return;
        }

        if (startTime >= endTime) {
            createScheduleMessage.textContent =
                "End time must be later than start time.";
            return;
        }

        if (!Number.isInteger(capacity) || capacity <= 0 || capacity > 100) {
            createScheduleMessage.textContent =
                "Capacity must be between 1 and 100.";
            return;
        }

        try {
            const response = await fetch("/api/health-worker/schedules", {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify({
                    scheduleDate,
                    startTime,
                    endTime,
                    capacity,
                    scheduleStatus: "Available"
                })
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Unable to create schedule.");
            }

            createScheduleDialog.close();
            createScheduleForm.reset();

            selectedDate = parseDate(scheduleDate);
            viewMode = "day";

            await loadSchedules();

        } catch (error) {
            createScheduleMessage.textContent = error.message;
        }
    });
});
