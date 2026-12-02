document.addEventListener("DOMContentLoaded", () => {
    const root = document.querySelector(".health-worker-dashboard");
    const message = document.querySelector("#dashboard-message");
    const messageText = document.querySelector("#dashboard-message-text");
    const retryButton = document.querySelector("#dashboard-retry");
    const pendingList = document.querySelector("#pending-request-list");
    const recentList = document.querySelector("#recent-activity-list");
    const capacityList = document.querySelector("#remaining-capacity-list");
    const pendingEmpty = document.querySelector("#pending-request-empty");
    const recentEmpty = document.querySelector("#recent-activity-empty");
    const capacityEmpty = document.querySelector("#remaining-capacity-empty");
    let isLoading = false;

    function formatNumber(value) {
        return Number(value || 0).toLocaleString();
    }

    function formatDate(value, options = {
        year: "numeric",
        month: "short",
        day: "numeric"
    }) {
        const datePart = String(value || "").slice(0, 10);
        const match = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);

        if (!match) return "Date unavailable";

        return new Date(
            Number(match[1]),
            Number(match[2]) - 1,
            Number(match[3])
        ).toLocaleDateString("en-PH", options);
    }

    function formatTime(value) {
        const match = String(value || "").match(/(?:T|^)(\d{1,2}):(\d{2})/);

        if (!match) return "Time unavailable";

        const date = new Date();
        date.setHours(Number(match[1]), Number(match[2]), 0, 0);

        return date.toLocaleTimeString("en-PH", {
            hour: "numeric",
            minute: "2-digit"
        });
    }

    function formatDateTime(value) {
        const date = new Date(value);

        if (Number.isNaN(date.getTime())) return "Time unavailable";

        return date.toLocaleString("en-PH", {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit"
        });
    }

    function statusKey(status) {
        const key = String(status || "unknown")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");

        return key === "noshow" ? "no-show" : key;
    }

    function createStatusBadge(status) {
        const badge = document.createElement("span");
        badge.className = "request-status-badge";
        badge.dataset.status = statusKey(status);
        badge.textContent = status === "NoShow" ? "No Show" : status || "Unknown";
        return badge;
    }

    function setLoadingList(list, text) {
        const loading = document.createElement("p");
        loading.className = "dashboard-loading";
        loading.textContent = text;
        list.replaceChildren(loading);
    }

    function renderPendingRequests(requests) {
        pendingList.replaceChildren();
        pendingEmpty.hidden = requests.length > 0;

        requests.forEach(request => {
            const item = document.createElement("article");
            item.className = "dashboard-list-item";

            const details = document.createElement("div");
            details.className = "dashboard-list-item-details";

            const name = document.createElement("strong");
            name.textContent = `${request.FirstName} ${request.LastName}`;

            const description = document.createElement("span");
            description.textContent =
                `Appointment #${request.AppointmentID} · ${formatDate(request.ScheduleDate)} · ${formatTime(request.StartTime)}`;

            const actions = document.createElement("div");
            actions.className = "dashboard-list-item-actions";
            actions.append(createStatusBadge(request.AppointmentStatus));

            const reviewLink = document.createElement("a");
            reviewLink.href = "health-worker-appointment-requests.html";
            reviewLink.textContent = "Review";
            reviewLink.setAttribute("aria-label", `Review appointment ${request.AppointmentID}`);
            actions.append(reviewLink);

            details.append(name, description);
            item.append(details, actions);
            pendingList.append(item);
        });
    }

    function renderRecentRequests(requests) {
        recentList.replaceChildren();
        recentEmpty.hidden = requests.length > 0;

        requests.forEach(request => {
            const item = document.createElement("article");
            item.className = "dashboard-list-item";

            const details = document.createElement("div");
            details.className = "dashboard-list-item-details";

            const name = document.createElement("strong");
            name.textContent = `${request.FirstName} ${request.LastName}`;

            const description = document.createElement("span");
            description.textContent =
                `Appointment #${request.AppointmentID} · Visit ${formatDate(request.ScheduleDate)} at ${formatTime(request.StartTime)}`;

            const activityTime = document.createElement("time");
            activityTime.className = "dashboard-activity-time";
            activityTime.dateTime = request.RequestDate || "";
            activityTime.textContent = `Requested ${formatDateTime(request.RequestDate)}`;

            details.append(name, description, activityTime);
            item.append(details, createStatusBadge(request.AppointmentStatus));
            recentList.append(item);
        });
    }

    function renderRemainingSchedules(schedules) {
        capacityList.replaceChildren();
        capacityEmpty.hidden = schedules.length > 0;

        schedules.forEach(schedule => {
            const item = document.createElement("article");
            item.className = "dashboard-list-item dashboard-capacity-item";

            const details = document.createElement("div");
            details.className = "dashboard-list-item-details";

            const title = document.createElement("strong");
            title.textContent =
                `${formatTime(schedule.StartTime)}–${formatTime(schedule.EndTime)}`;

            const description = document.createElement("span");
            description.textContent =
                `Schedule #${schedule.ScheduleID} · ${formatNumber(schedule.BookedCount)} booked of ${formatNumber(schedule.Capacity)}`;

            const remaining = document.createElement("span");
            remaining.className = "dashboard-slots-remaining";
            remaining.textContent =
                `${formatNumber(schedule.RemainingCapacity)} available`;

            details.append(title, description);
            item.append(details, remaining);
            capacityList.append(item);
        });
    }

    function setDashboardValues(data) {
        const totals = data.totals || {};
        const today = data.today || {};

        document.querySelector('[data-dashboard-total="patients"]').textContent =
            formatNumber(totals.TotalPatients);
        document.querySelector('[data-dashboard-total="appointments"]').textContent =
            formatNumber(totals.TotalAppointments);
        document.querySelector('[data-dashboard-total="pending"]').textContent =
            formatNumber(totals.PendingAppointments);
        document.querySelector('[data-dashboard-total="approved"]').textContent =
            formatNumber(totals.ApprovedAppointments);

        document.querySelector('[data-today-total="total"]').textContent =
            formatNumber(today.TotalAppointments);
        document.querySelector('[data-today-total="pending"]').textContent =
            formatNumber(today.PendingAppointments);
        document.querySelector('[data-today-total="approved"]').textContent =
            formatNumber(today.ApprovedAppointments);
        document.querySelector('[data-today-total="rejected"]').textContent =
            formatNumber(today.RejectedAppointments);
        document.querySelector('[data-today-total="cancelled"]').textContent =
            formatNumber(today.CancelledAppointments);

        const dashboardDate = data.todayDate || totals.TodayDate || new Date();
        document.querySelector("#dashboard-current-date").textContent =
            formatDate(dashboardDate, {
                weekday: "long",
                year: "numeric",
                month: "long",
                day: "numeric"
            });
        document.querySelector("#dashboard-today-date").textContent =
            formatDate(dashboardDate, {
                weekday: "long",
                year: "numeric",
                month: "long",
                day: "numeric"
            });

        document.querySelector("#remaining-capacity-total").textContent =
            `${formatNumber(data.remainingCapacity)} available`;
        document.querySelector("#dashboard-activity-note").textContent =
            data.activityNote || "";

        renderPendingRequests(data.pendingRequests || []);
        renderRecentRequests(data.recentRequests || []);
        renderRemainingSchedules(data.remainingSchedules || []);
    }

    async function loadDashboard() {
        if (isLoading) return;

        isLoading = true;
        root.setAttribute("aria-busy", "true");
        message.hidden = true;
        pendingEmpty.hidden = true;
        recentEmpty.hidden = true;
        capacityEmpty.hidden = true;
        setLoadingList(pendingList, "Loading pending requests…");
        setLoadingList(recentList, "Loading recent requests…");
        setLoadingList(capacityList, "Loading schedule capacity…");

        try {
            const response = await fetch("/api/health-worker/dashboard-summary", {
                method: "GET",
                credentials: "same-origin",
                cache: "no-store",
                headers: {
                    "Accept": "application/json"
                }
            });

            const contentType = response.headers.get("content-type") || "";
            if (!contentType.includes("application/json")) {
                throw new Error(
                    "The dashboard service returned an unexpected response. Check your connection or sign in again."
                );
            }

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    response.status === 401
                        ? "Your staff session may have expired. Sign in again and reload the dashboard."
                        : data.message || "Unable to load dashboard information."
                );
            }

            setDashboardValues(data);
        } catch (error) {
            console.error("Health Worker dashboard error:", error);
            messageText.textContent = error.message ||
                "Unable to load dashboard information. Please try again.";
            message.hidden = false;
            setLoadingList(pendingList, "Dashboard information is unavailable.");
            setLoadingList(recentList, "Dashboard information is unavailable.");
            setLoadingList(capacityList, "Dashboard information is unavailable.");
        } finally {
            isLoading = false;
            root.removeAttribute("aria-busy");
        }
    }

    retryButton.addEventListener("click", loadDashboard);

    window.addEventListener("pageshow", event => {
        if (event.persisted) loadDashboard();
    });

    loadDashboard();
});