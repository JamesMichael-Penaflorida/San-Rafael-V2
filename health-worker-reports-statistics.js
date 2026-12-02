
document.addEventListener("DOMContentLoaded", () => {
    const reportType = document.getElementById("reportType");
    const startDate = document.getElementById("startDate");
    const endDate = document.getElementById("endDate");
    const generateButton = document.getElementById("generateReportButton");
    const reportMessage = document.getElementById("reportMessage");

    const totalAppointments = document.getElementById("totalAppointments");
    const completedAppointments = document.getElementById("completedAppointments");
    const pendingAppointments = document.getElementById("pendingAppointments");
    const newPatients = document.getElementById("newPatients");

    const totalNote = document.getElementById("totalAppointmentsNote");
    const completedNote = document.getElementById("completedAppointmentsNote");
    const pendingNote = document.getElementById("pendingAppointmentsNote");
    const newPatientsNote = document.getElementById("newPatientsNote");

    const volumeChart = document.getElementById("appointmentVolumeChart");
    const statusChart = document.getElementById("appointmentStatusChart");
    const previewMessage = document.getElementById("reportPreviewMessage");
    const previewBody = document.getElementById("reportPreviewBody");

    const printButton = document.getElementById("printReportButton");
    const csvButton = document.getElementById("exportCSVButton");
    const pdfButton = document.getElementById("exportPDFButton");

    let currentReport = null;

    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);

    const formatDate = (date) => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
    };

    startDate.value = formatDate(firstDay);
    endDate.value = formatDate(today);

    const setMessage = (message, isError = false) => {
        if (!reportMessage) return;

        reportMessage.textContent = message;
        reportMessage.style.color = isError ? "#dc2626" : "#16a34a";
    };

    const setCount = (element, value) => {
        if (element) {
            element.textContent = Number(value || 0).toLocaleString();
        }
    };

    const renderVolumeChart = (items) => {
        if (!volumeChart) return;

        volumeChart.replaceChildren();

        if (!items.length) {
            volumeChart.textContent = "No appointment data for this period.";
            return;
        }

        const maximum = Math.max(
            ...items.map(item => Number(item.appointmentCount)),
            1
        );

        items.forEach(item => {
            const wrapper = document.createElement("div");
            wrapper.style.marginBottom = "12px";

            const label = document.createElement("div");
            label.textContent = `${item.appointmentDate}: ${item.appointmentCount} appointments`;

            const track = document.createElement("div");
            track.style.height = "12px";
            track.style.background = "#e5e7eb";
            track.style.borderRadius = "6px";
            track.style.overflow = "hidden";

            const bar = document.createElement("div");
            bar.style.height = "100%";
            bar.style.width = `${Number(item.appointmentCount) / maximum * 100}%`;
            bar.style.background = "#2563eb";
            bar.style.borderRadius = "6px";

            track.appendChild(bar);
            wrapper.append(label, track);
            volumeChart.appendChild(wrapper);
        });
    };

    const renderStatusChart = (items) => {
        if (!statusChart) return;

        statusChart.replaceChildren();

        items.forEach(item => {
            const row = document.createElement("p");
            row.textContent = `${item.status}: ${Number(item.count).toLocaleString()}`;
            statusChart.appendChild(row);
        });
    };

    const renderPreview = (items) => {
        if (!previewBody) return;

        previewBody.replaceChildren();

        items.forEach(item => {
            const row = document.createElement("tr");

            [item.summary, item.count, item.interpretation].forEach(value => {
                const cell = document.createElement("td");
                cell.textContent = value;
                row.appendChild(cell);
            });

            previewBody.appendChild(row);
        });
    };

    const generateReport = async () => {
        if (!startDate.value || !endDate.value) {
            setMessage("Please select both dates.", true);
            return;
        }

        if (startDate.value > endDate.value) {
            setMessage("Start date cannot be later than end date.", true);
            return;
        }

        generateButton.disabled = true;
        setMessage("Generating report...");

        try {
            const response = await fetch(
                `/api/health-worker/reports?startDate=${encodeURIComponent(startDate.value)}&endDate=${encodeURIComponent(endDate.value)}`,
                {
                    method: "GET",
                    credentials: "same-origin"
                }
            );

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.message || "Unable to generate report.");
            }

            currentReport = data;

            setCount(totalAppointments, data.summary.totalAppointments);
            setCount(completedAppointments, data.summary.completedAppointments);
            setCount(pendingAppointments, data.summary.pendingAppointments);
            setCount(newPatients, data.summary.newPatients);

            if (totalNote) totalNote.textContent = "For selected date range";
            if (completedNote) completedNote.textContent = "For selected date range";
            if (pendingNote) pendingNote.textContent = "For selected date range";
            if (newPatientsNote) newPatientsNote.textContent = "Registered during selected period";

            renderVolumeChart(data.appointmentVolume || []);
            renderStatusChart(data.appointmentStatuses || []);
            renderPreview(data.reportPreview || []);

            if (previewMessage) {
                previewMessage.textContent = "Report generated successfully.";
            }

            [printButton, csvButton, pdfButton].forEach(button => {
                if (button) button.disabled = false;
            });

            setMessage(data.message || "Report generated successfully.");

        } catch (error) {
            console.error("Report generation error:", error);
            setMessage(error.message || "Unable to generate report.", true);

            if (previewMessage) {
                previewMessage.textContent = "Unable to generate report.";
            }
        } finally {
            generateButton.disabled = false;
        }
    };

    generateButton?.addEventListener("click", generateReport);

    const exportCSV = () => {
        if (!currentReport) return;

        const rows = [
            ["Report", "Count", "Interpretation"],
            ...currentReport.reportPreview.map(item => [
                item.summary,
                item.count,
                item.interpretation
            ]),
            [],
            ["Appointment Date", "Appointment Count"],
            ...currentReport.appointmentVolume.map(item => [
                item.appointmentDate,
                item.appointmentCount
            ]),
            [],
            ["Appointment Status", "Count"],
            ...currentReport.appointmentStatuses.map(item => [
                item.status,
                item.count
            ])
        ];

        const csv = rows.map(row =>
            row.map(value =>
                `"${String(value ?? "").replace(/"/g, '""')}"`
            ).join(",")
        ).join("\r\n");

        const blob = new Blob([csv], {
            type: "text/csv;charset=utf-8;"
        });

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = "san-rafael-health-center-report.csv";
        link.click();

        URL.revokeObjectURL(url);
    };

    csvButton?.addEventListener("click", exportCSV);

    printButton?.addEventListener("click", () => {
        if (currentReport) window.print();
    });

    pdfButton?.addEventListener("click", () => {
        if (currentReport) {
            alert("In the print window, choose Save as PDF to export your report.");
            window.print();
        }
    });

    [printButton, csvButton, pdfButton].forEach(button => {
        if (button) button.disabled = true;
    });

    generateReport();
});
