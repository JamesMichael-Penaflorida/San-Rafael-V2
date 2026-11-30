
const calendarMonthLabel = document.querySelector("#calendar-month");
const calendarDays = document.querySelector("#calendar-days");
const availabilityNotice = document.querySelector("#availability-notice");
const calendarArrows = document.querySelectorAll(".calendar-arrow");
const visitPurpose = document.querySelector("#visit-purpose");
const visitDetails = document.querySelector("#visit-details");
const submitButton = document.querySelector("#submit-appointment");
const timeSection = document.querySelector(".available-times");
const scheduleSummary = document.querySelector(".schedule-summary");
const accountReference = document.querySelector(".account-reference");
const bookingNotice = document.querySelector(".booking-notice");

let schedules = [];
let selectedDate = null;
let selectedSchedule = null;
let currentMonth = new Date();
let submitting = false;

const today = new Date();
today.setHours(0, 0, 0, 0);

const timeSlotList = document.createElement("div");
timeSlotList.className = "time-slot-list";

const timeMessage = document.createElement("p");
timeMessage.className = "booking-message";
timeMessage.textContent = "Select a highlighted date to view available schedules.";

timeSection.querySelector("p")?.remove();
timeSection.append(timeMessage, timeSlotList);

function getDateKey(value) {
    return String(value).slice(0, 10);
}

function getTimeValue(value) {
    const match = String(value).match(/T?(\d{2}):(\d{2})/);

    if (!match) return "";

    return `${match[1]}:${match[2]}`;
}

function formatTime(value) {
    const time = getTimeValue(value);

    if (!time) return "Time unavailable";

    const [hours, minutes] = time.split(":").map(Number);
    const period = hours >= 12 ? "PM" : "AM";
    const displayHour = hours % 12 || 12;

    return `${displayHour}:${String(minutes).padStart(2, "0")} ${period}`;
}

function formatDate(dateKey) {
    const [year, month, day] = dateKey.split("-").map(Number);

    return new Intl.DateTimeFormat(undefined, {
        dateStyle: "long"
    }).format(new Date(year, month - 1, day));
}

function getSchedulesForDate(dateKey) {
    return schedules.filter(schedule =>
        getDateKey(schedule.ScheduleDate || schedule.scheduleDate) === dateKey
    );
}

function updateSubmitButton() {
    submitButton.disabled = !(
        selectedSchedule &&
        visitPurpose.value &&
        !submitting
    );
}

function showMessage(message, isError = false) {
    const heading = bookingNotice.querySelector("strong");
    const messageElement = bookingNotice.querySelector("p");

    if (heading) {
        heading.textContent = isError
            ? "Unable to submit appointment request"
            : "Request submitted";
    }

    if (messageElement) {
        messageElement.textContent = message;
        messageElement.style.color = isError ? "var(--theme-error)" : "";
    }
}

function renderCalendar() {
    calendarDays.replaceChildren();

    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();

    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const mondayFirstOffset = (firstDay.getDay() + 6) % 7;

    calendarMonthLabel.textContent = new Intl.DateTimeFormat(undefined, {
        month: "long",
        year: "numeric"
    }).format(firstDay);

    calendarArrows[0].disabled =
        year === today.getFullYear() &&
        month === today.getMonth();

    calendarArrows[1].disabled = false;

    for (let blank = 0; blank < mondayFirstOffset; blank++) {
        const emptyCell = document.createElement("span");
        emptyCell.className = "calendar-blank";
        emptyCell.setAttribute("aria-hidden", "true");
        calendarDays.append(emptyCell);
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const dateButton = document.createElement("button");
        const date = new Date(year, month, day);
        const dateKey = [
            year,
            String(month + 1).padStart(2, "0"),
            String(day).padStart(2, "0")
        ].join("-");

        const hasSchedules = getSchedulesForDate(dateKey).length > 0;

        dateButton.type = "button";
        dateButton.className = "calendar-day";
        dateButton.textContent = String(day);

        dateButton.setAttribute(
            "aria-label",
            `${formatDate(dateKey)}${hasSchedules && date >= today ? ", available" : ""}`
        );
        dateButton.setAttribute(
            "aria-pressed",
            String(selectedDate === dateKey)
        );

        if (hasSchedules && date >= today) {
            dateButton.classList.add("is-available");
            dateButton.disabled = false;

            if (selectedDate === dateKey) {
                dateButton.classList.add("is-selected");
            }

            dateButton.addEventListener("click", () => {
                selectedDate = dateKey;
                selectedSchedule = null;

                renderCalendar();
                renderTimeSlots();
                updateScheduleSummary();
                updateSubmitButton();
            });
        } else {
            dateButton.disabled = true;
        }

        calendarDays.append(dateButton);
    }
}

function renderTimeSlots() {
    timeSlotList.replaceChildren();

    if (!selectedDate) {
        timeMessage.textContent =
            "Select a highlighted date to view available schedules.";
        return;
    }

    const dateSchedules = getSchedulesForDate(selectedDate);

    if (dateSchedules.length === 0) {
        timeMessage.textContent = "No schedules are available on this date.";
        return;
    }

    timeMessage.textContent = `Available schedules for ${formatDate(selectedDate)}:`;

    dateSchedules.forEach(schedule => {
        const scheduleID = Number(
            schedule.ScheduleID || schedule.scheduleID
        );

        const startTime = schedule.StartTime || schedule.startTime;
        const endTime = schedule.EndTime || schedule.endTime;

        const button = document.createElement("button");
        button.type = "button";
        button.className = "time-slot-button";

        button.textContent =
            `${formatTime(startTime)} – ${formatTime(endTime)}`;

        if (
            selectedSchedule &&
            Number(selectedSchedule.ScheduleID || selectedSchedule.scheduleID) === scheduleID
        ) {
            button.classList.add("is-selected");
        }
        button.setAttribute(
            "aria-pressed",
            String(Boolean(button.classList.contains("is-selected")))
        );

        button.addEventListener("click", () => {
            selectedSchedule = schedule;

            renderTimeSlots();
            updateScheduleSummary();
            updateSubmitButton();
        });

        timeSlotList.append(button);
    });
}

function updateScheduleSummary() {
    const summaryTitle = scheduleSummary.querySelector("strong");
    const summaryText = scheduleSummary.querySelector("p");

    if (!selectedSchedule) {
        summaryTitle.textContent = "No date or time selected";
        summaryText.textContent = "Choose an available date and schedule.";
        return;
    }

    const startTime = selectedSchedule.StartTime || selectedSchedule.startTime;
    const endTime = selectedSchedule.EndTime || selectedSchedule.endTime;

    summaryTitle.textContent = formatDate(selectedDate);
    summaryText.textContent =
        `${formatTime(startTime)} – ${formatTime(endTime)}`;
}

async function loadSchedules() {
    try {
        availabilityNotice.textContent = "Loading available schedules...";

        const response = await fetch("/api/patient/available-schedules", {
            method: "GET",
            credentials: "same-origin"
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || "Unable to load schedules.");
        }

        schedules = data.schedules || [];

        availabilityNotice.textContent = schedules.length
            ? "Select a highlighted date to view available schedules."
            : "There are currently no available schedules.";

        renderCalendar();
        renderTimeSlots();
        updateScheduleSummary();

    } catch (error) {
        console.error("Schedule loading error:", error);

        availabilityNotice.textContent =
            "Unable to load schedules. Please refresh the page or log in again.";
    }
}

calendarArrows[0].addEventListener("click", () => {
    currentMonth.setMonth(currentMonth.getMonth() - 1);
    renderCalendar();
});

calendarArrows[1].addEventListener("click", () => {
    currentMonth.setMonth(currentMonth.getMonth() + 1);
    renderCalendar();
});

visitPurpose.addEventListener("change", updateSubmitButton);

visitDetails.addEventListener("input", updateSubmitButton);

submitButton.addEventListener("click", async () => {
    if (!selectedSchedule || !visitPurpose.value || submitting) {
        return;
    }

    submitting = true;
    updateSubmitButton();

    submitButton.textContent = "Submitting...";

    try {
        const response = await fetch("/api/patient/book-appointment", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            credentials: "same-origin",
            body: JSON.stringify({
                scheduleID: Number(
                    selectedSchedule.ScheduleID || selectedSchedule.scheduleID
                ),
                visitPurpose: visitPurpose.value,
                additionalDetails: visitDetails.value.trim()
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || "Booking request failed.");
        }

        showMessage(
            "Your appointment request was submitted successfully. Status: Pending."
        );

        selectedSchedule = null;
        selectedDate = null;
        visitPurpose.value = "";
        visitDetails.value = "";

        await loadSchedules();

    } catch (error) {
        console.error("Appointment booking error:", error);
        showMessage(error.message, true);

    } finally {
        submitting = false;
        submitButton.textContent = "Submit appointment request";
        updateSubmitButton();
    }
});

if (accountReference) {
    document.addEventListener("patient-session-loaded", event => {
        const detail = event.detail || {};
        const patientName = detail.patient
            ? `${detail.patient.FirstName} ${detail.patient.LastName}`
            : "";

        accountReference.textContent = detail.success
            ? `Booking as ${patientName}`
            : "Unable to confirm your patient account.";
    });
}

renderCalendar();
loadSchedules();
updateSubmitButton();
