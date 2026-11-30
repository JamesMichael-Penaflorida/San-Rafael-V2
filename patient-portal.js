
document.addEventListener("DOMContentLoaded", () => {

  // HTML ESCAPING
  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => {
      const entities = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      };

      return entities[character];
    });
  }

  // PATIENT INFORMATION
  async function loadPatientInformation() {
    const patientNames = document.querySelectorAll("[data-patient-name]");
    const welcomeMessages = document.querySelectorAll("[data-welcome-message]");
    const connectionStatuses = document.querySelectorAll("[data-connection-status]");

    try {
      const response = await fetch("/api/patient/session", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store"
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load patient information.");
      }

      const firstName = result.patient.FirstName;
      const lastName = result.patient.LastName;
      const fullName = `${firstName} ${lastName}`;

      patientNames.forEach((element) => {
        element.textContent = fullName;
      });

      welcomeMessages.forEach((element) => {
        element.textContent = `Welcome, ${firstName}!`;
      });

      connectionStatuses.forEach((element) => {
        element.textContent = "ACCOUNT CONNECTED";
      });
      document.dispatchEvent(new CustomEvent("patient-session-loaded", {
        detail: { success: true, patient: result.patient }
      }));

    } catch (error) {
      console.error("Patient information error:", error);

      patientNames.forEach((element) => {
        element.textContent = "Unable to load patient";
      });

      welcomeMessages.forEach((element) => {
        element.textContent = "Welcome to your health portal.";
      });

      connectionStatuses.forEach((element) => {
        element.textContent = "CONNECTION ERROR";
      });
      document.dispatchEvent(new CustomEvent("patient-session-loaded", {
        detail: { success: false, error: error.message }
      }));
    }
  }

  // PATIENT APPOINTMENT HISTORY
  let patientAppointments = [];
  let selectedAppointmentStatus = "all";

  async function loadPatientAppointments() {
    const tableBody = document.querySelector(".history-card tbody");
    const emptyMessage = document.querySelector(".table-empty");
    const tableWrap = document.querySelector(".table-wrap");
    const isDashboardPage = Boolean(
      document.querySelector("[data-dashboard-summary]")
    );

    if (!tableBody && !isDashboardPage) return;

    try {
      const response = await fetch("/api/patient/appointments", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store"
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load appointments.");
      }

      if (!Array.isArray(result.appointments)) {
        throw new Error("Appointment data is unavailable.");
      }

      patientAppointments = result.appointments;
      updateAppointmentSummary(patientAppointments);
      renderPatientAppointments();
      document.dispatchEvent(new CustomEvent("patient-appointments-loaded", {
        detail: { appointments: patientAppointments }
      }));

    } catch (error) {
      console.error("Patient appointment history error:", error);
      patientAppointments = [];
      if (tableBody) tableBody.innerHTML = "";

      if (tableWrap) tableWrap.hidden = true;
      if (emptyMessage) {
        emptyMessage.hidden = false;
        emptyMessage.querySelector("strong").textContent =
          "Unable to load appointment history.";
        emptyMessage.querySelector("p").textContent =
          error.message || "Please try again later.";
      }
      document.dispatchEvent(new CustomEvent("patient-appointments-loaded", {
        detail: { error: error.message || "Please try again later." }
      }));
    }
  }

  function getAppointmentStatusKey(status) {
    return String(status ?? "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function updateAppointmentSummary(appointments) {
    const counts = {
      total: appointments.length,
      pending: 0,
      approved: 0,
      completed: 0
    };

    appointments.forEach((appointment) => {
      const status = getAppointmentStatusKey(appointment.AppointmentStatus);
      if (Object.prototype.hasOwnProperty.call(counts, status)) {
        counts[status] += 1;
      }
    });

    Object.entries(counts).forEach(([key, count]) => {
      const value = document.querySelector(
        `[data-summary-value="${key}"]`
      );
      if (value) value.textContent = String(count);
    });
  }

  function renderPatientAppointments() {
    const tableBody = document.querySelector(".history-card tbody");
    const emptyMessage = document.querySelector(".table-empty");
    const tableWrap = document.querySelector(".table-wrap");

    if (!tableBody) return;

    const searchInput = document.querySelector(".appointment-search input");
    const searchTerm = String(searchInput?.value ?? "").trim().toLowerCase();
    const filteredAppointments = patientAppointments.filter((appointment) => {
      const status = getAppointmentStatusKey(appointment.AppointmentStatus);
      const matchesStatus =
        selectedAppointmentStatus === "all" ||
        status === selectedAppointmentStatus;
      const matchesSearch = !searchTerm ||
        String(appointment.AppointmentID ?? "").toLowerCase().includes(searchTerm) ||
        String(appointment.VisitPurpose ?? "").toLowerCase().includes(searchTerm);

      return matchesStatus && matchesSearch;
    });

    tableBody.innerHTML = "";

    filteredAppointments.forEach((appointment) => {
      const row = document.createElement("tr");

      const appointmentDate = String(appointment.ScheduleDate).slice(0, 10);
      const date = new Date(`${appointmentDate}T00:00:00`);

      const formattedDate = date.toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric"
      });

      const formatTime = (time) => {
        const match = String(time ?? "").match(/T?(\d{2}):(\d{2})/);
        if (!match) return "Time unavailable";

        const parsed = new Date();

        parsed.setHours(Number(match[1]), Number(match[2]), 0, 0);

        return parsed.toLocaleTimeString("en-PH", {
          hour: "numeric",
          minute: "2-digit"
        });
      };

      const status = String(appointment.AppointmentStatus);
      const canCancel = ["Pending", "Approved"].includes(status);
      const statusKey = getAppointmentStatusKey(status);

      row.innerHTML = `
          <td data-label="Appointment ID">${Number(appointment.AppointmentID)}</td>

          <td data-label="Purpose">${escapeHTML(appointment.VisitPurpose)}</td>

          <td data-label="Appointment date">${formattedDate}</td>

          <td data-label="Schedule time">${formatTime(appointment.StartTime)} - ${formatTime(appointment.EndTime)}</td>

          <td data-label="Status">
            <span class="appointment-status-badge" data-status="${escapeHTML(statusKey)}">${escapeHTML(status)}</span>
          </td>

          <td data-label="Action">
            ${
              canCancel
                ? `<button
                    type="button"
                    class="cancel-appointment-button"
                    data-cancel-appointment="${Number(appointment.AppointmentID)}">
                    Cancel
                  </button>`
                : "—"
            }
          </td>
        `;

      tableBody.appendChild(row);
    });

    const hasAppointments = filteredAppointments.length > 0;
    if (tableWrap) tableWrap.hidden = !hasAppointments;
    if (emptyMessage) {
      emptyMessage.hidden = hasAppointments;
      if (!hasAppointments) {
        const hasRecords = patientAppointments.length > 0;
        emptyMessage.querySelector("strong").textContent = hasRecords
          ? "No matching appointments."
          : "No appointment records to display.";
        emptyMessage.querySelector("p").textContent = hasRecords
          ? "Try a different status or search term."
          : "Your appointment history will appear here when you have appointments.";
      }
    }
  }

  document.querySelectorAll("[data-status-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedAppointmentStatus = button.dataset.statusFilter;
      document.querySelectorAll("[data-status-filter]").forEach((filter) => {
        const isSelected = filter === button;
        filter.classList.toggle("is-selected", isSelected);
        filter.setAttribute("aria-pressed", String(isSelected));
      });
      renderPatientAppointments();
    });
  });

  const appointmentSearch = document.querySelector(".appointment-search input");
  if (appointmentSearch) {
    appointmentSearch.addEventListener("input", renderPatientAppointments);
  }

  // CANCEL PATIENT APPOINTMENT
  const appointmentTable = document.querySelector(".history-card tbody");

  if (appointmentTable) {
    appointmentTable.addEventListener("click", async (event) => {
      const cancelButton = event.target.closest(
        "[data-cancel-appointment]"
      );

      if (!cancelButton) return;

      const appointmentID = Number(
        cancelButton.dataset.cancelAppointment
      );

      if (!Number.isInteger(appointmentID) || appointmentID <= 0) {
        return;
      }

      const appointment = patientAppointments.find(
        (item) => Number(item.AppointmentID) === appointmentID
      );
      const appointmentPurpose = appointment?.VisitPurpose
        ? ` for "${appointment.VisitPurpose}"`
        : "";
      const confirmed = confirm(
        `Are you sure you want to cancel appointment #${appointmentID}${appointmentPurpose}?`
      );

      if (!confirmed) return;

      cancelButton.disabled = true;

      try {
        const response = await fetch(
          `/api/patient/appointments/${appointmentID}/cancel`,
          {
            method: "POST",
            credentials: "same-origin"
          }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.message || "Unable to cancel appointment."
          );
        }

        alert(`Appointment #${appointmentID} cancelled successfully.`);

        await loadPatientAppointments();

      } catch (error) {
        console.error("Appointment cancellation error:", error);

        alert(error.message || "Unable to cancel appointment.");

        cancelButton.disabled = false;
      }
    });
  }

  // PATIENT LOGOUT
  const logoutLinks = document.querySelectorAll(
    'a.back-link[href="login.html"]'
  );

  logoutLinks.forEach((logoutLink) => {
    logoutLink.addEventListener("click", async (event) => {
      event.preventDefault();

      try {
        const response = await fetch("/api/patient/logout", {
          method: "POST",
          credentials: "same-origin"
        });

        if (!response.ok) {
          throw new Error("Logout failed.");
        }

        window.location.replace("/login.html");

      } catch (error) {
        console.error("Patient logout error:", error);
        alert("Unable to log out. Please try again.");
      }
    });
  });

  // INITIALIZE PATIENT PORTAL
  loadPatientInformation();
  loadPatientAppointments();

});