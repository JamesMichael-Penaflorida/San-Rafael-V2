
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
    }
  }

  // PATIENT APPOINTMENT HISTORY
  async function loadPatientAppointments() {
    const tableBody = document.querySelector(".history-card tbody");
    const emptyMessage = document.querySelector(".table-empty");
    const appointmentNote = document.querySelector(".appointments-note");

    if (!tableBody) return;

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

      tableBody.innerHTML = "";

      if (emptyMessage) {
        emptyMessage.style.display =
          result.appointments.length === 0 ? "block" : "none";
      }

      if (appointmentNote) {
        appointmentNote.style.display = "none";
      }

      result.appointments.forEach((appointment) => {
        const row = document.createElement("tr");

        const appointmentDate = String(appointment.ScheduleDate).slice(0, 10);
        const date = new Date(`${appointmentDate}T00:00:00`);

        const formattedDate = date.toLocaleDateString("en-PH", {
          year: "numeric",
          month: "short",
          day: "numeric"
        });

        const formatTime = (time) => {
          const [hours, minutes] = String(time).split(":");
          const parsed = new Date();

          parsed.setHours(Number(hours), Number(minutes), 0, 0);

          return parsed.toLocaleTimeString("en-PH", {
            hour: "numeric",
            minute: "2-digit"
          });
        };

        const status = String(appointment.AppointmentStatus);
        const canCancel = ["Pending", "Approved"].includes(status);

        row.innerHTML = `
          <td>${Number(appointment.AppointmentID)}</td>

          <td>${escapeHTML(appointment.VisitPurpose)}</td>

          <td>
            ${formattedDate}<br>
            ${formatTime(appointment.StartTime)} -
            ${formatTime(appointment.EndTime)}
          </td>

          <td>${escapeHTML(status)}</td>

          <td>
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

    } catch (error) {
      console.error("Patient appointment history error:", error);

      if (emptyMessage) {
        emptyMessage.style.display = "block";
        emptyMessage.querySelector("strong").textContent =
          "Unable to load appointment history.";
      }

      if (appointmentNote) {
        appointmentNote.style.display = "none";
      }
    }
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

      const confirmed = confirm(
        "Are you sure you want to cancel this appointment?"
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

        alert("Appointment cancelled successfully.");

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