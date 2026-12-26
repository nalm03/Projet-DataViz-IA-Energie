const heatmapContainer = d3.select("#heatmap-chart");
const heatmapNumberFormat = new Intl.NumberFormat("fr-FR", {
    maximumSignificantDigits: 3
});
const themeColors = getComputedStyle(document.documentElement);
const heatmapPalette = [
    "#e3eddf",
    themeColors.getPropertyValue("--accent").trim(),
    themeColors.getPropertyValue("--primary").trim()
];
const heatmapGPUColors = {
    H100: themeColors.getPropertyValue("--gpu-h100").trim(),
    B200: themeColors.getPropertyValue("--gpu-b200").trim()
};
const surfaceColor = themeColors.getPropertyValue("--surface").trim();
const orangeLight = d3.interpolateRgb(surfaceColor, heatmapGPUColors.B200)(0.2);
const orangeMiddle = d3.interpolateRgb(surfaceColor, heatmapGPUColors.B200)(0.6);
const heatmapColorScales = {
    H100: d3.scaleLinear()
        .domain([0, 0.5, 1])
        .range(heatmapPalette)
        .clamp(true),
    B200: d3.scaleLinear()
        .domain([0, 0.5, 1])
        .range([orangeLight, orangeMiddle, heatmapGPUColors.B200])
        .clamp(true)
};
const heatmapColorStops = [0, 0.5, 1];

const heatmapMetrics = [
    { label: "Puissance", value: "avg_power_watts", normalized: "avg_power_watts_normalized" },
    { label: "Taille", value: "total_params_billions", normalized: "total_params_billions_normalized" },
    { label: "Débit", value: "rate", normalized: "rate_normalized" }
];

let heatmapRows = null;
let currentHeatmapGroup = null;
let currentEnergyMetric = "energy_wh";
let heatmapRequested = false;
let selectedModelId = "";
const gpuLegend = d3.select("#heatmap-gpu-legend");
const modelFilter = d3.select("#heatmap-model");
const heatmapTooltip = d3.select("body").append("div")
    .attr("id", "heatmap-tooltip")
    .attr("class", "tooltip heatmap-tooltip")
    .attr("role", "tooltip")
    .property("hidden", true);
const normalizedFormat = new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});

function showHeatmapMessage(message, title = "") {
    heatmapContainer
        .classed("heatmap-rendered", false)
        .classed("heatmap-placeholder", true)
        .attr("role", "status")
        .html("");

    const text = heatmapContainer.append("p");
    if (title) text.append("strong").text(title);
    text.append("span").text(message);
}

function updateGPUColorLegend(rows) {
    const gpuNames = [...new Set(rows.map(row => row.gpu_model))];
    gpuLegend.selectAll("span")
        .data(gpuNames)
        .join("span")
        .style("--gpu-color", gpu => heatmapGPUColors[gpu])
        .text(gpu => gpu);
}

function updateHeatmapModelFilter(group) {
    const previousModelId = modelFilter.property("value") || selectedModelId;
    const models = group
        ? [...new Map(group.rows.map(row => [
            row.model_id, { id: row.model_id, nickname: row.nickname }
        ])).values()].sort((a, b) => a.nickname.localeCompare(b.nickname))
        : [];

    modelFilter.selectAll("option").remove();
    if (!models.length) {
        modelFilter.append("option")
            .attr("value", "")
            .text("Aucun modèle disponible");
        modelFilter.property("disabled", true);
        selectedModelId = "";
        return;
    }

    modelFilter.append("option")
        .attr("value", "")
        .text("Tous les modèles");
    modelFilter.selectAll("option.model-option")
        .data(models)
        .join("option")
        .attr("class", "model-option")
        .attr("value", model => model.id)
        .text(model => model.nickname);

    selectedModelId = models.some(model => model.id === previousModelId)
        ? previousModelId
        : "";
    modelFilter
        .property("value", selectedModelId)
        .property("disabled", false);
}

function showHeatmapTooltip(event, row, metric) {
    const unit = metric.value === "energy_wh"
        ? (row.unit === "requête" ? "Wh/requête" : `Wh/${row.unit}`)
        : metric.value === "energy_per_token_joules"
            ? "J/token"
        : metric.value === "avg_power_watts"
            ? "W"
            : metric.value === "total_params_billions"
                ? "Md"
                : row.unit === "requête" ? "requêtes/s" : `${row.unit}s/s`;
    const value = Number.isFinite(row[metric.value])
        ? `${heatmapNumberFormat.format(row[metric.value])} ${unit}`
        : "Non renseignée";
    const normalized = Number.isFinite(row[metric.normalized])
        ? normalizedFormat.format(row[metric.normalized])
        : "Non disponible";

    heatmapTooltip.selectAll("*").remove();
    heatmapTooltip.append("h4").text(`${row.nickname} · ${row.gpu_model}`);
    [
        ["Indicateur", metric.label],
        ["Mesure", value],
        ["Valeur normalisée", normalized],
        ["Tâche", row.task],
        ["Configuration", row.config_id]
    ].forEach(([label, text]) => {
        const line = heatmapTooltip.append("div").attr("class", "tooltip-row");
        line.append("span").text(label);
        line.append("span").text(text);
    });

    heatmapTooltip.property("hidden", false).style("opacity", 1);
    moveHeatmapTooltip(event);
}

function moveHeatmapTooltip(event) {
    const node = heatmapTooltip.node();
    const bounds = event.type === "focus"
        ? event.currentTarget.getBoundingClientRect()
        : null;
    const x = bounds ? bounds.right : event.clientX;
    const y = bounds ? bounds.top : event.clientY;
    const left = Math.max(10, Math.min(x + 15, window.innerWidth - node.offsetWidth - 10));
    const top = Math.max(10, Math.min(y + 15, window.innerHeight - node.offsetHeight - 10));
    heatmapTooltip.style("left", `${left}px`).style("top", `${top}px`);
}

function drawHeatmap(group, energyMetric = "energy_wh") {
    currentHeatmapGroup = group;
    currentEnergyMetric = energyMetric;
    heatmapRequested = true;
    updateHeatmapModelFilter(group);
    heatmapTooltip.property("hidden", true).style("opacity", 0);
    renderHeatmap();
}

function renderHeatmap() {
    if (!heatmapRows) return;
    if (!heatmapRequested) return;
    if (!currentHeatmapGroup) {
        gpuLegend.selectAll("*").remove();
        showHeatmapMessage("Aucun groupe comparable n’est disponible pour cette sélection.");
        return;
    }

    const group = currentHeatmapGroup;
    const orderedKeys = new Map(group.rows.map((row, index) => [
        row.model_id + "/" + row.gpu_model, index
    ]));
    const included = new Set(orderedKeys.keys());
    const rows = heatmapRows.filter(row =>
        row.task === group.task &&
        String(row.config_id) === String(group.config) &&
        (!selectedModelId || row.model_id === selectedModelId) &&
        included.has(row.model_id + "/" + row.gpu_model)
    ).sort((a, b) =>
        orderedKeys.get(a.model_id + "/" + a.gpu_model) -
        orderedKeys.get(b.model_id + "/" + b.gpu_model)
    );

    if (!rows.length) {
        gpuLegend.selectAll("*").remove();
        showHeatmapMessage("Aucune donnée de heatmap ne correspond à cette configuration.");
        return;
    }

    const gpuNames = ["H100", "B200"].filter(gpu =>
        rows.some(row => row.gpu_model === gpu)
    );
    const metrics = [
        {
            label: "Énergie",
            value: currentEnergyMetric,
            normalized: `${currentEnergyMetric}_normalized`
        },
        ...heatmapMetrics
    ];
    updateGPUColorLegend(rows);
    const containerWidth = heatmapContainer.node().clientWidth;
    const minWidth = gpuNames.length === 2 ? 850 : 760;
    const rightMargin = gpuNames.length === 2 ? 144 : 80;
    const width = Math.max(containerWidth - 26, minWidth);
    const margin = { top: 42, right: rightMargin, bottom: 64, left: 230 };
    const rowHeight = 40;
    const matrixHeight = rows.length * rowHeight;
    const height = margin.top + matrixHeight + margin.bottom;
    const chartWidth = width - margin.left - margin.right;
    const cellWidth = chartWidth / metrics.length;
    const unit = rows[0].unit;
    const energyUnit = currentEnergyMetric === "energy_per_token_joules"
        ? "J/token"
        : unit === "requête" ? "Wh/requête" : `Wh/${unit}`;
    const rateUnit = unit === "requête" ? "requêtes/s" : `${unit}s/s`;

    heatmapContainer
        .classed("heatmap-placeholder", false)
        .classed("heatmap-rendered", true)
        .attr("role", "group")
        .attr("aria-label", `Heatmap de ${rows.length} mesures`);
    heatmapContainer.selectAll("p").remove();

    const svg = heatmapContainer.selectAll("svg").data([null]).join("svg")
        .attr("width", width)
        .attr("height", height)
        .attr("role", "img")
        .attr("aria-label", "Comparaison des modèles par énergie, puissance, paramètres et débit");
    svg.selectAll("*").remove();

    svg.append("text")
        .attr("class", "heatmap-title")
        .attr("x", margin.left + chartWidth / 2)
        .attr("y", 22)
        .attr("text-anchor", "middle")
        .text(`${group.task} — ${gpuNames.join(" + ")} — configuration ${group.config} (${selectedModelId ? "1 modèle sélectionné" : `${group.count} modèles comparables`})`);

    const headings = [
        { label: metrics[0].label, unit: `(${energyUnit})` },
        { label: metrics[1].label, unit: "(W)" },
        { label: metrics[2].label, unit: "(Md paramètres)" },
        { label: metrics[3].label, unit: `(${rateUnit})` }
    ];

    const header = svg.selectAll(".heatmap-column-heading")
        .data(headings)
        .join("g")
        .attr("class", "heatmap-column-heading")
        .attr("transform", (_, index) =>
            `translate(${margin.left + index * cellWidth + cellWidth / 2},${margin.top + matrixHeight + 18})`
        );
    header.append("text")
        .attr("class", "heatmap-heading")
        .attr("y", 0)
        .attr("text-anchor", "middle")
        .text(d => d.label);
    header.append("text")
        .attr("class", "heatmap-heading")
        .attr("y", 16)
        .attr("text-anchor", "middle")
        .text(d => d.unit);

    const definitions = svg.append("defs");
    const gridRight = margin.left + chartWidth;
    gpuNames.forEach((gpu, index) => {
        const gradientId = `heatmap-color-gradient-${gpu}`;
        const gradient = definitions.append("linearGradient")
            .attr("id", gradientId)
            .attr("x1", "0%")
            .attr("y1", "100%")
            .attr("x2", "0%")
            .attr("y2", "0%");
        heatmapColorStops.forEach(value => {
            gradient.append("stop")
                .attr("offset", `${value * 100}%`)
                .attr("stop-color", heatmapColorScales[gpu](value));
        });

        const colorbarX = gridRight + 12 + index * 60;
        const colorbar = svg.append("g").attr("class", "heatmap-colorbar-group");
        colorbar.append("text")
            .attr("class", "heatmap-colorbar-gpu")
            .attr("data-gpu", gpu)
            .attr("x", colorbarX + 7)
            .attr("y", margin.top - 8)
            .attr("text-anchor", "middle")
            .text(gpu);
        colorbar.append("rect")
            .attr("class", "heatmap-colorbar")
            .attr("x", colorbarX)
            .attr("y", margin.top)
            .attr("width", 14)
            .attr("height", matrixHeight)
            .attr("fill", `url(#${gradientId})`);
        d3.range(0, 1.01, 0.2).forEach(value => {
            const tickY = margin.top + matrixHeight * (1 - value);
            colorbar.append("line")
                .attr("x1", colorbarX + 14)
                .attr("x2", colorbarX + 18)
                .attr("y1", tickY)
                .attr("y2", tickY)
                .attr("stroke", "currentColor");
            colorbar.append("text")
                .attr("class", "heatmap-colorbar-tick")
                .attr("x", colorbarX + 21)
                .attr("y", tickY)
                .attr("dy", "0.35em")
                .text(value.toFixed(1));
        });
    });
    svg.append("text")
        .attr("class", "heatmap-colorbar-label")
        .attr("transform", `translate(${width - 12},${margin.top + matrixHeight / 2}) rotate(-90)`)
        .attr("text-anchor", "middle")
        .text("Valeur normalisée dans le groupe (min → max)");

    const row = svg.selectAll(".heatmap-row")
        .data(rows)
        .join("g")
        .attr("class", "heatmap-row")
        .attr("transform", (_, index) => `translate(0,${margin.top + index * rowHeight})`);

    row.append("text")
        .attr("class", "heatmap-model-label")
        .attr("x", margin.left - 12)
        .attr("y", rowHeight / 2)
        .attr("dy", "0.35em")
        .attr("text-anchor", "end")
        .text(d => d.nickname);

    metrics.forEach((metric, columnIndex) => {
        const x = margin.left + columnIndex * cellWidth;
        const cells = row.append("g")
            .attr("class", "heatmap-cell")
            .attr("transform", `translate(${x},0)`);
        cells.append("rect")
            .attr("x", 0)
            .attr("y", 0)
            .attr("width", cellWidth)
            .attr("height", rowHeight)
            .attr("fill", d => {
                const normalized = d[metric.normalized];
                return Number.isFinite(normalized)
                    ? heatmapColorScales[d.gpu_model](normalized)
                    : themeColors.getPropertyValue("--border").trim();
            })
            .attr("stroke", themeColors.getPropertyValue("--surface").trim())
            .attr("stroke-width", 0.5);
        cells.append("text")
            .attr("class", d => d.gpu_model === "H100" && d[metric.normalized] > 0.72
                ? "heatmap-value heatmap-value-dark"
                : "heatmap-value")
            .attr("x", cellWidth / 2)
            .attr("y", rowHeight / 2)
            .attr("dy", "0.35em")
            .attr("text-anchor", "middle")
            .text(d => Number.isFinite(d[metric.value])
                ? heatmapNumberFormat.format(d[metric.value])
                : "—");

        cells
            .attr("tabindex", 0)
            .attr("role", "group")
            .attr("aria-describedby", "heatmap-tooltip")
            .attr("aria-label", d => `${d.nickname}, ${d.gpu_model}, ${metric.label}: ${d[metric.value] ?? "non renseignée"}`)
            .on("mouseenter focus", (event, d) => showHeatmapTooltip(event, d, metric))
            .on("mousemove", moveHeatmapTooltip)
            .on("mouseleave blur", () => heatmapTooltip.property("hidden", true).style("opacity", 0));
    });

    svg.append("rect")
        .attr("x", margin.left)
        .attr("y", margin.top)
        .attr("width", chartWidth)
        .attr("height", matrixHeight)
        .attr("fill", "none")
        .attr("stroke", themeColors.getPropertyValue("--text").trim())
        .attr("stroke-width", 1);
}

modelFilter.on("change", () => {
    selectedModelId = modelFilter.property("value") || "";
    heatmapTooltip.property("hidden", true).style("opacity", 0);
    renderHeatmap();
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        heatmapTooltip.property("hidden", true).style("opacity", 0);
    }
});

window.drawHeatmap = drawHeatmap;

d3.csv("data/processed/heatmap.csv", d3.autoType)
    .then(rows => {
        heatmapRows = rows;
        renderHeatmap();
    })
    .catch(error => {
        console.error(error);
        showHeatmapMessage("Impossible de charger les données de la heatmap.");
    });
