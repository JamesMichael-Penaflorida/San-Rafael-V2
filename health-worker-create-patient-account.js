
const form = document.querySelector("#create-patient-form");
const message = document.querySelector("#create-form-message");
const password = document.querySelector("#temporary-password");
const confirmPassword = document.querySelector("#confirm-password");

function showMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle("is-error", isError);
}

function validatePasswords() {
    confirmPassword.setCustomValidity(
        confirmPassword.value &&
        confirmPassword.value !== password.value
            ? "Passwords do not match."
            : ""
    );
}

form.addEventListener("reset", () => {
    message.textContent = "";
    message.classList.remove("is-error");
    confirmPassword.setCustomValidity("");
});

password.addEventListener("input", validatePasswords);
confirmPassword.addEventListener("input", validatePasswords);

form.addEventListener("submit", async (event) => {
    event.preventDefault();

    validatePasswords();

    if (!form.reportValidity()) {
        showMessage(
            "Complete the required fields and make sure the passwords match.",
            true
        );
        return;
    }

    const submitButton = form.querySelector('[type="submit"]');

    if (submitButton) {
        submitButton.disabled = true;
    }

    showMessage("Creating patient account...");

    const formData = new FormData(form);

    const patientData = {
        firstName: formData.get("firstName").trim(),
        lastName: formData.get("lastName").trim(),
        dateOfBirth: formData.get("dateOfBirth"),
        mobileNumber: formData.get("mobileNumber").trim(),
        residentialAddress: formData.get("residentialAddress").trim(),
        username: formData.get("username").trim(),
        temporaryPassword: password.value
    };

    try {
        const response = await fetch("/api/health-worker/patients", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            credentials: "same-origin",
            body: JSON.stringify(patientData)
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Unable to create patient account.");
        }

        form.reset();
        showMessage(result.message);

    } catch (error) {
        showMessage(error.message || "An unexpected error occurred.", true);

    } finally {
        if (submitButton) {
            submitButton.disabled = false;
        }
    }
});
