document.addEventListener("DOMContentLoaded", async () => {
    const accountName = document.querySelector(".account-label strong");
    const accountStatus = document.querySelector(".account-label span");

    if (!accountName || !accountStatus) return;

    try {
        const response = await fetch("/api/health-worker/session", {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store"
        });

        if (!response.ok) {
            accountName.textContent = "Staff account";
            accountStatus.textContent = "Session expired";
            return;
        }

        const data = await response.json();

        if (!data.success || !data.user) {
            throw new Error("Invalid session response.");
        }

        accountName.textContent = data.user.username;
        accountStatus.textContent = "Health Worker";

    } catch (error) {
        console.error("Health Worker header error:", error);
        accountName.textContent = "Staff account";
        accountStatus.textContent = "Not connected";
    }
});