
function formatAppointmentStatus(status) {
    return status === "NoShow" ? "No Show" : String(status || "Unknown");
}

function getAppointmentStatusKey(status) {
    const key = String(status || "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-");

    return key === "noshow" ? "no-show" : key;
}

document.addEventListener("DOMContentLoaded", () => {
    const requestList = document.getElementById("request-list");
    const requestFootnote = document.getElementById("request-list-footnote");
    const searchInput = document.getElementById("request-search");
    const statusTabs = document.querySelectorAll("[data-status]");
    const requestTitle = document.getElementById("pending-requests-title");

    let requests = [];
    let currentStatus = "Pending";
    let selectedAppointmentID = null;

    async function loadRequests() {
        selectedAppointmentID = null;
        resetReviewPanel();
        requestList.textContent = "Loading appointment requests...";

        try {
            const response = await fetch(
                `/api/health-worker/appointment-requests?status=${encodeURIComponent(currentStatus)}`,
                {
                    method: "GET",
                    credentials: "same-origin"
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Unable to load requests.");
            }

            requests = data.requests || [];

            displayRequests();

        } catch (error) {
            console.error("Appointment requests error:", error);

            requestList.textContent =
                "Unable to load appointment requests. Please refresh the page.";

            requestFootnote.textContent = "Requests could not be loaded.";
        }
    }

    function formatDate(dateValue) {
        if (!dateValue) return "Date unavailable";

        const datePart = String(dateValue).slice(0, 10);
        const parts = datePart.split("-").map(Number);

        if (parts.length !== 3 || parts.some(Number.isNaN)) {
            return "Date unavailable";
        }

        const date = new Date(parts[0], parts[1] - 1, parts[2]);

        return date.toLocaleDateString("en-PH", {
            year: "numeric",
            month: "short",
            day: "numeric"
        });
    }

    function formatTime(timeValue) {
        if (!timeValue) return "Time unavailable";

        const match = String(timeValue).match(/(\d{1,2}):(\d{2})/);

        if (!match) return "Time unavailable";

        const date = new Date();
        date.setHours(Number(match[1]), Number(match[2]), 0, 0);

        return date.toLocaleTimeString("en-PH", {
            hour: "numeric",
            minute: "2-digit"
        });
    }

    function displayRequests() {
        requestList.replaceChildren();

        const searchTerm = searchInput
            ? searchInput.value.trim().toLowerCase()
            : "";

        const filteredRequests = requests.filter(request => {
            const patientName =
                `${request.FirstName || ""} ${request.LastName || ""}`.toLowerCase();

            const appointmentID = String(request.AppointmentID);

            return patientName.includes(searchTerm) ||
                appointmentID.includes(searchTerm);
        });

        if (filteredRequests.length === 0) {
            const emptyMessage = document.createElement("p");
            emptyMessage.className = "request-list-empty";
            emptyMessage.textContent = searchTerm
                ? "No matching appointment requests found."
                : "No appointment requests to display.";

            requestList.appendChild(emptyMessage);
        }

        filteredRequests.forEach(request => {
            const button = document.createElement("button");

            button.type = "button";
            button.className = "appointment-request-item";
            button.setAttribute(
                "aria-pressed",
                String(request.AppointmentID === selectedAppointmentID)
            );

            if (request.AppointmentID === selectedAppointmentID) {
                button.classList.add("selected");
            }

            const patientName = document.createElement("strong");
            patientName.textContent =
                `${request.FirstName} ${request.LastName}`;

            const appointmentNumber = document.createElement("span");
            appointmentNumber.textContent =
                `Appointment #${request.AppointmentID}`;

            const schedule = document.createElement("span");
            schedule.textContent =
                `${formatDate(request.ScheduleDate)} • ${formatTime(request.StartTime)}`;

            const status = document.createElement("span");
            status.textContent = formatAppointmentStatus(request.AppointmentStatus);
            status.className = "request-status-badge";
            status.dataset.status = getAppointmentStatusKey(request.AppointmentStatus);

            button.append(
                patientName,
                appointmentNumber,
                schedule,
                status
            );

            button.addEventListener("click", () => {
                selectedAppointmentID = request.AppointmentID;
                displayRequests();

                document.dispatchEvent(
                    new CustomEvent("appointment-request-selected", {
                        detail: request
                    })
                );
            });

            requestList.appendChild(button);
        });

        requestFootnote.textContent =
            `${filteredRequests.length} of ${requests.length} appointment request(s) displayed.`;
    }

    statusTabs.forEach(tab => {
        tab.addEventListener("click", () => {
            currentStatus = tab.dataset.status;
            statusTabs.forEach(item => {
                const isSelected = item === tab;
                item.classList.toggle("active", isSelected);
                item.classList.toggle("is-selected", isSelected);
                item.setAttribute("aria-pressed", String(isSelected));
            });
            const statusLabel = currentStatus === "NoShow"
                ? "No Show"
                : currentStatus;

            requestTitle.textContent = currentStatus === "All"
                ? "All appointment requests"
                : `${statusLabel} requests`;

            loadRequests();
        });
    });

    if (searchInput) {
        searchInput.addEventListener("input", displayRequests);
    }

    async function submitDecision(decision) {
        if (!selectedAppointmentID) {
            alert("Please select an appointment first.");
            return;
        }

        const note = decisionNote.value.trim();

        if (decision === "Rejected" && !note) {
            alert("Please provide a decision note before rejecting.");
            decisionNote.focus();
            return;
        }

        const confirmed = confirm(
            `Are you sure you want to ${decision.toLowerCase()} this appointment?`
        );

        if (!confirmed) return;

        approveButton.disabled = true;
        rejectButton.disabled = true;

        try {
            const response = await fetch(
                "/api/health-worker/appointment-decision",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    credentials: "same-origin",
                    body: JSON.stringify({
                        appointmentID: selectedAppointmentID,
                        decision,
                        decisionNote: note
                    })
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Unable to process appointment.");
            }

            alert(data.message);

            selectedAppointmentID = null;
            decisionNote.value = "";

            reviewEmpty.hidden = false;
            requestDetails.hidden = true;
            selectedStatus.textContent = "No request selected";

            approveButton.disabled = true;
            rejectButton.disabled = true;
            decisionNote.disabled = true;

            await loadRequests();

        } catch (error) {
            console.error("Appointment decision error:", error);
            alert(error.message);

            approveButton.disabled = false;
            rejectButton.disabled = false;
        }
    }

    approveButton.addEventListener("click", () => {
        submitDecision("Approved");
    });

    rejectButton.addEventListener("click", () => {
        submitDecision("Rejected");
    });

    async function completeAppointment() {
        if (!selectedAppointmentID) {
            alert("Please select an appointment first.");
            return;
        }

        const confirmed = confirm(
            "Are you sure you want to mark this appointment as completed?"
        );

        if (!confirmed) return;

        markCompletedButton.disabled = true;

        try {
            const response = await fetch(
                "/api/health-worker/appointment-complete",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    credentials: "same-origin",
                    body: JSON.stringify({
                        appointmentID: selectedAppointmentID
                    })
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    data.message || "Unable to complete appointment."
                );
            }

            alert(data.message);

            selectedAppointmentID = null;

            await loadRequests();

        } catch (error) {
            console.error("Appointment completion error:", error);
            alert(error.message);

            markCompletedButton.disabled = false;
        }
    }

    markCompletedButton.addEventListener("click", completeAppointment);

    loadRequests();
});


    // Review panel elements
    const reviewEmpty = document.getElementById("review-empty");
    const requestDetails = document.getElementById("request-details");

    const selectedStatus = document.getElementById("selected-status");
    const selectedPatient = document.getElementById("selected-patient");
    const selectedPatientID = document.getElementById("selected-patient-id");
    const selectedPurpose = document.getElementById("selected-purpose");
    const selectedSchedule = document.getElementById("selected-schedule");
    const approveButton = document.getElementById("approve-request");
    const rejectButton = document.getElementById("reject-request");
    const decisionNote = document.getElementById("decision-note");
    const markCompletedButton = document.getElementById("mark-completed");

    function resetReviewPanel() {
        reviewEmpty.hidden = false;
        requestDetails.hidden = true;
        selectedStatus.textContent = "No request selected";
        selectedStatus.removeAttribute("data-status");
        approveButton.disabled = true;
        rejectButton.disabled = true;
        decisionNote.disabled = true;
        decisionNote.value = "";

        markCompletedButton.hidden = true;
        markCompletedButton.disabled = true;
    }

    // Display selected appointment details
    document.addEventListener("appointment-request-selected", event => {
        const request = event.detail;

        reviewEmpty.hidden = true;
        requestDetails.hidden = false;

        selectedPatient.textContent =
            `${request.FirstName || ""} ${request.LastName || ""}`.trim();

        selectedPatientID.textContent = request.PatientID;

        selectedPurpose.textContent =
            request.VisitPurpose || "Not specified";

        selectedSchedule.textContent =
            `${formatReviewDate(request.ScheduleDate)}, ${formatReviewTime(request.StartTime)} – ${formatReviewTime(request.EndTime)}`;

        selectedStatus.textContent =
            formatAppointmentStatus(request.AppointmentStatus);
        selectedStatus.dataset.status =
            getAppointmentStatusKey(request.AppointmentStatus);

        const isPending = request.AppointmentStatus === "Pending";
        const isApproved = request.AppointmentStatus === "Approved";

        approveButton.disabled = !isPending;
        rejectButton.disabled = !isPending;
        decisionNote.disabled = !isPending;
        markCompletedButton.hidden = !isApproved;
        markCompletedButton.disabled = !isApproved;
    });

    function formatReviewDate(value) {
    if (!value) return "Date unavailable";

    const parts = String(value).slice(0, 10).split("-").map(Number);

    if (parts.length !== 3 || parts.some(Number.isNaN)) {
        return "Date unavailable";
    }

    return new Date(parts[0], parts[1] - 1, parts[2])
        .toLocaleDateString("en-PH", {
            year: "numeric",
            month: "short",
            day: "numeric"
        });
}

function formatReviewTime(value) {
    if (!value) return "Time unavailable";

    const match = String(value).match(/(\d{1,2}):(\d{2})/);

    if (!match) return "Time unavailable";

    const date = new Date();
    date.setHours(Number(match[1]), Number(match[2]), 0, 0);

    return date.toLocaleTimeString("en-PH", {
        hour: "numeric",
        minute: "2-digit"
    });
}