
document.addEventListener("patient-appointments-loaded", (event) => {
  const detail = event.detail || {};
  const emptyState = document.querySelector(".dashboard-next-empty");
  const appointmentContent = document.querySelector(".dashboard-next-content");
  const recentEmptyState = document.querySelector(".dashboard-recent-empty");
  const recentList = document.querySelector("[data-recent-appointments]");

  if (!emptyState || !appointmentContent || !recentEmptyState || !recentList) {
    return;
  }

  if (detail.error) {
    emptyState.querySelector("strong").textContent =
      "Unable to load appointment information.";
    emptyState.querySelector("p").textContent = detail.error;
    recentEmptyState.querySelector("p").textContent =
      "Recent appointments could not be loaded.";
    recentList.hidden = true;
    return;
  }

  const appointments = Array.isArray(detail.appointments)
    ? detail.appointments
    : [];
  const statusKey = (status) => String(status ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const getDateTime = (appointment) => {
    const date = String(appointment.ScheduleDate ?? "").slice(0, 10);
    const timeMatch = String(appointment.StartTime ?? "")
      .match(/T?(\d{2}):(\d{2})/);
    if (!timeMatch) return Number.NaN;
    return new Date(`${date}T${timeMatch[1]}:${timeMatch[2]}:00`).getTime();
  };
  const formatDate = (value) => {
    const date = new Date(`${String(value ?? "").slice(0, 10)}T00:00:00`);
    return Number.isNaN(date.getTime())
      ? "Date unavailable"
      : date.toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric"
      });
  };
  const formatTime = (value) => {
    const match = String(value ?? "").match(/T?(\d{2}):(\d{2})/);
    if (!match) return "Time unavailable";

    const date = new Date();
    date.setHours(Number(match[1]), Number(match[2]), 0, 0);
    return Number.isNaN(date.getTime())
      ? "Time unavailable"
      : date.toLocaleTimeString("en-PH", {
        hour: "numeric",
        minute: "2-digit"
      });
  };

  const upcoming = appointments
    .filter((appointment) =>
      ["approved", "pending"].includes(statusKey(appointment.AppointmentStatus)) &&
      getDateTime(appointment) >= Date.now()
    )
    .sort((first, second) => getDateTime(first) - getDateTime(second));
  const nextAppointment = upcoming[0];

  if (!nextAppointment) {
    emptyState.hidden = false;
    appointmentContent.hidden = true;
    emptyState.querySelector("strong").textContent =
      "No upcoming appointments.";
    emptyState.querySelector("p").textContent =
      "Approved visits and pending requests will appear here when scheduled.";
  } else {
    emptyState.hidden = true;
    appointmentContent.hidden = false;
    appointmentContent.querySelector("[data-next-id]").textContent =
      `#${Number(nextAppointment.AppointmentID)}`;
    appointmentContent.querySelector("[data-next-date]").textContent =
      formatDate(nextAppointment.ScheduleDate);
    appointmentContent.querySelector("[data-next-time]").textContent =
      `${formatTime(nextAppointment.StartTime)} - ${formatTime(nextAppointment.EndTime)}`;
    appointmentContent.querySelector("[data-next-purpose]").textContent =
      nextAppointment.VisitPurpose || "Purpose not provided";

    const status = appointmentContent.querySelector("[data-next-status]");
    status.textContent = String(nextAppointment.AppointmentStatus || "Unknown");
    status.dataset.status = statusKey(nextAppointment.AppointmentStatus);
  }

  const recentAppointments = [...appointments]
    .sort((first, second) => getDateTime(second) - getDateTime(first))
    .slice(0, 3);

  recentList.replaceChildren();

  if (recentAppointments.length === 0) {
    recentList.hidden = true;
    recentEmptyState.hidden = false;
    recentEmptyState.querySelector("p").textContent =
      "No appointment records are linked to your account yet.";
    return;
  }

  recentAppointments.forEach((appointment) => {
    const item = document.createElement("article");
    item.className = "recent-appointment-item";

    const title = document.createElement("strong");
    title.textContent = `Appointment #${Number(appointment.AppointmentID)}`;

    const date = document.createElement("span");
    date.textContent =
      `${formatDate(appointment.ScheduleDate)} · ${formatTime(appointment.StartTime)}`;

    const purpose = document.createElement("p");
    purpose.textContent = appointment.VisitPurpose || "Purpose not provided";

    const badge = document.createElement("span");
    badge.className = "appointment-status-badge";
    badge.dataset.status = statusKey(appointment.AppointmentStatus);
    badge.textContent = String(appointment.AppointmentStatus || "Unknown");

    item.append(title, date, purpose, badge);
    recentList.append(item);
  });

  recentEmptyState.hidden = true;
  recentList.hidden = false;
});