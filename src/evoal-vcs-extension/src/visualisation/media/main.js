var collapse_button = document.getElementsByClassName("collapsible")[0];
var add_chart_button = document.getElementsByClassName("add-chart-button")[0];
var table_content = document.getElementsByClassName("content")[0];
const modal = document.getElementById("chartModal");
const chartForm = document.getElementById("chartForm");
const chartTypeSelect = document.getElementById("chartType");
const closeBtn = document.getElementsByClassName("close-btn")[0];
const vscode = acquireVsCodeApi();


window.addEventListener('DOMContentLoaded', () => {
    vscode.postMessage({ type: 'dom-ready' });
});

// TABLE VIEW
const tableState = localStorage.getItem("tableState");

if (tableState === "hidden") {
    table_content.style.display = "none"; 
    collapse_button.innerHTML = "Show Table"; 
} else {
    table_content.style.display = "block"; 
    collapse_button.innerHTML = "Hide Table"; 
}

collapse_button.addEventListener("click", function() {
    if (table_content.style.display === "none") {
        table_content.style.display = "block";
        collapse_button.innerHTML = "Hide Table";
        localStorage.setItem("tableState", "visible"); 
    } else {
        table_content.style.display = "none";
        collapse_button.innerHTML = "Show Table";
        localStorage.setItem("tableState", "hidden");
    }
});


// MESSAGES
window.addEventListener('message', event => {
    const message = event.data; 

    switch (message.type) {
      case 'add-chart':
        addChart(message.data); 
        break;
    }
});


// ADD CHART FORM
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

// REMOVE CHART
document.addEventListener("click", function (event) {
    if (event.target.classList.contains("close-chart-btn")) {
        const chartContainer = event.target.closest(".single-chart-container");
        if (chartContainer) {
            const id = chartContainer.id;
            chartContainer.remove();
            vscode.postMessage({ type: 'remove-chart', id: id});
        }
    }
});

// ADD CHART
function addChart(template) {
    const id = template.id;
    const title = template.title;
    const x_axis_label = template.x_axis_label;
    const y_axis_label = template.y_axis_label;
    const traces = template.traces;

    addChartContainer(id);
    generatePlotlyChart(id, title, x_axis_label, y_axis_label, traces);
    Plotly.addChart();
}

function addChartContainer(id) {
    const body = `<div class="single-chart-container" id=${id}>
                                <button class="close-chart-btn">&times;</button>
                                <div id="chart${id}"></div>
                            </div>`;

    const chartContainer = document.getElementById("chartContainer");
    if (chartContainer) {
        chartContainer.insertAdjacentHTML("beforeend", body);
    } else {
        console.error("chartContainer not found");
    }
}

function generatePlotlyChart(id, title, x_label, y_label, traces) {
    const data = traces;
    const layout = {
        title: title,
        xaxis: {
            title: x_label,
        },
        yaxis: {
            title: y_label
        },
    };
    Plotly.newPlot(`chart${id}`, data, layout);
}