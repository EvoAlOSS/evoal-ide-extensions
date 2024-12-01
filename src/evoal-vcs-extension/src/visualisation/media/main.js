var collapse_button = document.getElementsByClassName("collapsible")[0];
var add_chart_button = document.getElementsByClassName("add-chart-button")[0];
var table_content = document.getElementsByClassName("content")[0];
const modal = document.getElementById("chartModal");
const chartForm = document.getElementById("chartForm");
const chartTypeSelect = document.getElementById("chartType");
const closeBtn = document.getElementsByClassName("close-btn")[0];
const vscode = acquireVsCodeApi();

// Load saved state from localStorage
const tableState = localStorage.getItem("tableState");

// Apply the saved state on page load
if (tableState === "hidden") {
    table_content.style.display = "none"; // Hide the table initially
    collapse_button.innerHTML = "Show Table"; // Change the button text to "Show Table"
} else {
    table_content.style.display = "block"; // Show the table initially
    collapse_button.innerHTML = "Hide Table"; // Change the button text to "Hide Table"
}

collapse_button.addEventListener("click", function() {
    if (table_content.style.display === "none") {
        table_content.style.display = "block";
        collapse_button.innerHTML = "Hide Table";
        localStorage.setItem("tableState", "visible"); // Save the state to localStorage
    } else {
        table_content.style.display = "none";
        collapse_button.innerHTML = "Show Table";
        localStorage.setItem("tableState", "hidden"); // Save the state to localStorage
    }
});

add_chart_button.addEventListener("click", function() {
    modal.style.display = "block";
});

closeBtn.addEventListener("click", () => {
    modal.style.display = "none";
});

chartTypeSelect.addEventListener("change", (event) => {
    if (event.target.value === "2D-SCATTER") {
        scatterOptions.style.display = "block";
    } else {
        scatterOptions.style.display = "none";
        document.getElementById("xAxis").value = "";
        document.getElementById("yAxis").value = "";
    }
});

chartForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const chartType = document.getElementById("chartType").value;
    const xAxis = document.getElementById("xAxis").value;
    const yAxis = document.getElementById("yAxis").value;
    modal.style.display = "none";
    vscode.postMessage({ type: 'add-chart', chartType: chartType, x: xAxis, y: yAxis });
});

document.addEventListener("click", function (event) {
    if (event.target.classList.contains("close-chart-btn")) {
        const chartContainer = event.target.closest(".single-chart-container");
        if (chartContainer) {
            const chartId = chartContainer.id;
            vscode.postMessage({ type: 'remove-chart', id: chartId });
            chartContainer.remove();
        }
    }
});
