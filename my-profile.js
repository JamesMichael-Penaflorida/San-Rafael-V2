
document.addEventListener("DOMContentLoaded", async () => {
    const fields = {
        firstName: document.querySelector("#profile-first-name"),
        lastName: document.querySelector("#profile-last-name"),
        mobile: document.querySelector("#profile-mobile"),
        birthdate: document.querySelector("#profile-birthdate"),
        address: document.querySelector("#profile-address"),
        fullName: document.querySelector("#profile-full-name"),
        patientID: document.querySelector("#profile-patient-id")
    };

    const passwordForm = document.querySelector("#change-password-form");
    const passwordButton = document.querySelector("#update-password-btn");

    const currentPassword = document.querySelector("#current-password");
    const newPassword = document.querySelector("#new-password");
    const confirmPassword = document.querySelector("#confirm-password");

    const editButton = document.querySelector("#edit-profile-btn");
    const saveButton = document.querySelector("#save-profile-btn");
    const cancelButton = document.querySelector("#cancel-profile-btn");

    const profileInputs = [
        fields.firstName,
        fields.lastName,
        fields.mobile,
        fields.birthdate,
        fields.address
    ];

    let originalValues = {};

    function setEditing(isEditing) {
        profileInputs.forEach((input) => {
            input.readOnly = !isEditing;
        });

        editButton.hidden = isEditing;
        saveButton.hidden = !isEditing;
        cancelButton.hidden = !isEditing;
    }

    function saveOriginalValues() {
        originalValues = {};

        profileInputs.forEach((input) => {
            originalValues[input.id] = input.value;
        });
    }

    function restoreOriginalValues() {
        profileInputs.forEach((input) => {
            input.value = originalValues[input.id] || "";
        });
    }

    editButton.addEventListener("click", () => {
    console.log("EDIT BUTTON CLICKED");
    saveOriginalValues();
    setEditing(true);
    });

    cancelButton.addEventListener("click", () => {
        restoreOriginalValues();
        setEditing(false);
    });

    try {
        const response = await fetch("/api/patient/profile", {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store"
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "Unable to load patient profile."
            );
        }

        const patient = result.patient;

        fields.firstName.value = patient.FirstName || "";
        fields.lastName.value = patient.LastName || "";
        fields.mobile.value = patient.MobileNumber || "";
        fields.birthdate.value = patient.DateOfBirth
            ? String(patient.DateOfBirth).slice(0, 10)
            : "";
        fields.address.value = patient.ResidentialAddress || "";

        fields.fullName.textContent =
            `${patient.FirstName} ${patient.LastName}`;

        fields.patientID.textContent = patient.PatientID;

        saveOriginalValues();
        setEditing(false);

    } catch (error) {
        console.error("Patient profile error:", error);

        fields.fullName.textContent = "Unable to load patient";
        fields.patientID.textContent = "Unavailable";

        editButton.disabled = true;
    }

    saveButton.addEventListener("click", async () => {
        saveButton.disabled = true;
        saveButton.textContent = "Saving...";

        try {
            const response = await fetch("/api/patient/profile/update", {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    firstName: fields.firstName.value.trim(),
                    lastName: fields.lastName.value.trim(),
                    mobile: fields.mobile.value.trim(),
                    birthdate: fields.birthdate.value,
                    address: fields.address.value.trim()
                })
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || "Unable to save profile."
                );
            }

            fields.fullName.textContent =
                `${fields.firstName.value.trim()} ${fields.lastName.value.trim()}`;

            saveOriginalValues();
            setEditing(false);

            alert("Profile updated successfully.");

        } catch (error) {
            console.error("Profile update error:", error);
            alert(error.message || "Unable to save profile.");

        } finally {
            saveButton.disabled = false;
            saveButton.textContent = "Save Changes";
        }
    });

    passwordForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        passwordButton.disabled = true;
        passwordButton.textContent = "Updating...";

        try {
            const response = await fetch("/api/patient/change-password", {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    currentPassword: currentPassword.value,
                    newPassword: newPassword.value,
                    confirmPassword: confirmPassword.value
                })
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || "Unable to update password."
                );
            }

            passwordForm.reset();

            alert("Password updated successfully.");

        } catch (error) {
            console.error("Password update error:", error);
            alert(error.message || "Unable to update password.");

        } finally {
            passwordButton.disabled = false;
            passwordButton.textContent = "Update Password";
        }
    });
});