
const passwordInput = document.querySelector("#password");
const visibilityButton = document.querySelector(".show-password");
const signInForm = document.querySelector("#sign-in-form");
const formMessage = document.querySelector("#form-message");
let healthWorkerLoginInProgress = false;

// Show or hide password
if (passwordInput && visibilityButton) {
  visibilityButton.addEventListener("click", () => {
    const isPasswordVisible = passwordInput.type === "text";

    passwordInput.type = isPasswordVisible ? "password" : "text";
    visibilityButton.textContent = isPasswordVisible ? "Show" : "Hide";
    visibilityButton.setAttribute("aria-pressed", String(!isPasswordVisible));
    if (
      signInForm &&
      signInForm.dataset.authRole === "health-worker"
    ) {
      visibilityButton.setAttribute(
        "aria-label",
        isPasswordVisible ? "Show password" : "Hide password"
      );
    }
  });
}

// Patient and Health Worker sign-in
if (signInForm) {
  signInForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const isHealthWorker =
      signInForm.dataset.authRole === "health-worker";

    if (isHealthWorker && healthWorkerLoginInProgress) {
      return;
    }

    const username = signInForm.querySelector("#username").value.trim();
    const password = signInForm.querySelector("#password").value;
    const submitButton = signInForm.querySelector('[type="submit"]');

    const originalButtonText = submitButton.textContent;

    if (!username || !password) {
      formMessage.textContent = "Please enter your username and password.";
      if (isHealthWorker) {
        formMessage.dataset.state = "error";
      }
      return;
    }

    const loginEndpoint = isHealthWorker
      ? "/api/health-worker/login"
      : "/api/patient/login";

    const dashboardPath = isHealthWorker
      ? "/health-worker-dashboard.html"
      : "/dashboard.html";

    if (isHealthWorker) {
      healthWorkerLoginInProgress = true;
      signInForm.setAttribute("aria-busy", "true");
    }

    submitButton.disabled = true;
    submitButton.textContent = "Signing in...";
    formMessage.textContent = "";
    delete formMessage.dataset.state;

    try {
      const response = await fetch(loginEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        credentials: "same-origin",
        body: JSON.stringify({ username, password })
      });

      const result = await response.json();

      if (!response.ok || (isHealthWorker && !result.success)) {
        formMessage.textContent = isHealthWorker
          ? response.status === 401
            ? "Invalid username or password."
            : response.status === 400
              ? "Please enter your username and password."
              : "Unable to sign in. Please try again."
          : result.message || "Unable to sign in. Please try again.";
        if (isHealthWorker) {
          formMessage.dataset.state = "error";
        }
        return;
      }

      formMessage.textContent = "Login successful. Opening dashboard...";
      if (isHealthWorker) {
        formMessage.dataset.state = "success";
      }

      window.location.href = dashboardPath;

    } catch (error) {
      console.error("Login request failed:", error);

      formMessage.textContent =
        "Unable to connect to the server. Please try again.";
      if (isHealthWorker) {
        formMessage.dataset.state = "error";
      }

    } finally {
      if (isHealthWorker) {
        healthWorkerLoginInProgress = false;
        signInForm.removeAttribute("aria-busy");
      }
      submitButton.disabled = false;
      submitButton.textContent = originalButtonText;
    }
  });
}
