
const logoutControls = document.querySelectorAll(
    "#logout-button, a.back-link[href='health-worker-login.html']"
);

logoutControls.forEach((control) => {
    control.addEventListener("click", async (event) => {
        event.preventDefault();

        if (control.dataset.loggingOut === "true") {
            return;
        }

        control.dataset.loggingOut = "true";
        control.setAttribute("aria-busy", "true");

        if (control instanceof HTMLButtonElement) {
            control.disabled = true;
        }

        try {
            const response = await fetch("/api/health-worker/logout", {
                method: "POST",
                credentials: "same-origin"
            });

            if (!response.ok) {
                throw new Error("Logout request failed.");
            }

            window.location.replace("/health-worker-login.html");

        } catch (error) {
            console.error("Logout error:", error);
            alert("Unable to log out. Please try again.");

            delete control.dataset.loggingOut;
            control.removeAttribute("aria-busy");

            if (control instanceof HTMLButtonElement) {
                control.disabled = false;
            }
        }
    });
});
