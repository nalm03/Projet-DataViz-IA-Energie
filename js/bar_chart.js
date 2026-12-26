const gpuColors = {
    H100: getComputedStyle(document.documentElement).getPropertyValue("--gpu-h100").trim(),
    B200: getComputedStyle(document.documentElement).getPropertyValue("--gpu-b200").trim()
};
const tooltip = d3.select("body").append("div").attr("class", "tooltip");

function format(value) {
    return Number.isFinite(value)
        ? value.toLocaleString("fr-FR", { maximumSignificantDigits: 4 })
        : "—";
}

// Barres simples ou groupées, selon la sélection du matériel
function drawBarChart(rows, metric, comparison = false, unit = "requête") {
    const container = d3.select("#bar-chart");
    container.selectAll("*").remove();
    tooltip.style("opacity", 0);

    if (rows.length < 2) {
        container.append("p").text("Aucune comparaison disponible.");
        return;
    }

    const models = [...new Set(rows.map(d => d.model_id))];
    const width = Math.max(container.node().clientWidth, 650);
    const margin = { top: comparison ? 28 : 8, right: 68, bottom: 40, left: 230 };
    const height = models.length * (comparison ? 42 : 30) + margin.top + margin.bottom;
    const chartWidth = width - margin.left - margin.right;
    const chartHeight = height - margin.top - margin.bottom;

    const svg = container.append("svg").attr("width", width).attr("height", height);
    const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

    const x = d3.scaleLinear()
        .domain([0, (d3.max(rows, d => d[metric]) || 1) * 1.1])
        .nice().range([0, chartWidth]);

    const y = d3.scaleBand().domain(models).range([0, chartHeight]).padding(0.25);
    const yGPU = d3.scaleBand().domain(["H100", "B200"]).range([0, y.bandwidth()]).padding(0.12);

    // Grille et axes
    g.append("g").attr("transform", `translate(0,${chartHeight})`)
        .call(d3.axisBottom(x).ticks(6).tickSize(-chartHeight).tickFormat(""))
        .call(g => g.select(".domain").remove());
    g.append("g").attr("transform", `translate(0,${chartHeight})`)
        .call(d3.axisBottom(x).ticks(6).tickFormat(format))
        .attr("font-size", 11).attr("color", "#6e7972");

    const names = new Map(rows.map(d => [d.model_id, d.nickname]));
    g.append("g").call(d3.axisLeft(y).tickSize(0).tickPadding(8).tickFormat(id => names.get(id)))
        .attr("font-size", 12).attr("color", "#252e28")
        .call(g => g.select(".domain").remove());

    const barY = d => y(d.model_id) + (comparison ? yGPU(d.gpu_model) : 0);
    const barHeight = comparison ? yGPU.bandwidth() : y.bandwidth();

    g.selectAll(".bar").data(rows).join("rect")
        .attr("class", "bar").attr("x", 0).attr("y", barY)
        .attr("width", d => x(d[metric])).attr("height", barHeight)
        .attr("rx", 4).style("fill", d => gpuColors[d.gpu_model])
        .on("mouseenter", function(event, d) {
            d3.select(this).attr("opacity", 0.8);
            showTooltip(event, d);
        })
        .on("mousemove", moveTooltip)
        .on("mouseleave", function() {
            d3.select(this).attr("opacity", 1);
            tooltip.style("opacity", 0);
        });

    g.selectAll(".value").data(rows).join("text")
        .attr("class", "value").attr("x", d => x(d[metric]) + 6)
        .attr("y", d => barY(d) + barHeight / 2).attr("dy", "0.35em")
        .attr("font-size", 11).attr("fill", "#252e28").text(d => format(d[metric]));

    if (comparison) {
        const legend = svg.append("g").attr("transform", `translate(${margin.left},2)`);
        ["H100", "B200"].forEach((gpu, i) => {
            legend.append("rect").attr("x", i * 85).attr("width", 10).attr("height", 10)
                .attr("rx", 2).attr("fill", gpuColors[gpu]);
            legend.append("text").attr("x", i * 85 + 16).attr("y", 9)
                .attr("font-size", 11).attr("fill", "#252e28").text(gpu);
        });
    }

    g.append("text").attr("x", chartWidth / 2).attr("y", chartHeight + 34)
        .attr("text-anchor", "middle").attr("font-size", 12).attr("fill", "#6e7972")
        .text(metric === "energy_wh" ? `Énergie GPU (Wh/${unit})` : "Énergie GPU (J/token)");
}

// Informations utiles à la tâche sélectionnée
function showTooltip(event, d) {
    tooltip.selectAll("*").remove();
    tooltip.append("h4").text(d.nickname);
    const infos = [["GPU", d.gpu_model], ["Énergie par " + d.unit, format(d.energy_wh) + " Wh"]];

    const add = (label, value, unit = "") => {
        if (value !== null && value !== undefined) {
            infos.push([label, typeof value === "number" ? format(value) + unit : String(value)]);
        }
    };

    add("Énergie par token", d.energy_per_token_joules, " J");
    add("Architecture", d.architecture);
    add("Paramètres totaux", d.total_params_billions, " Md");
    add("Paramètres actifs", d.activated_params_billions, " Md");
    add("Longueur moyenne", d.avg_output_len, " tokens");
    add("Débit", d.output_throughput_tokens_per_sec, " tokens/s");

    if (d.unit !== "requête") {
        add("Taille du batch", d.batch_size);
        add("Étapes d'inférence", d.inference_steps);
        if (d.width != null && d.height != null) add("Résolution", d.width + " × " + d.height);
        add("Nombre de frames", d.num_frames);
        add("FPS", d.fps);
    }

    infos.forEach(([label, value]) => {
        const row = tooltip.append("div").attr("class", "tooltip-row");
        row.append("span").text(label);
        row.append("span").text(value);
    });
    tooltip.style("opacity", 1);
    moveTooltip(event);
}

function moveTooltip(event) {
    const left = Math.max(10, Math.min(event.clientX + 15, window.innerWidth - tooltip.node().offsetWidth - 10));
    const top = Math.max(10, Math.min(event.clientY + 15, window.innerHeight - tooltip.node().offsetHeight - 10));
    tooltip.style("left", left + "px").style("top", top + "px");
}
