const gpuColors = {
    H100: "#345bc2",
    B200: "#0d9488"
};

const tooltip = d3.select("body")
    .append("div")
    .attr("class", "tooltip");


// Format des valeurs

function format(value) {

    return Number.isFinite(value)
        ? value.toLocaleString("fr-FR", {
            maximumSignificantDigits: 4
        })
        : "—";

}


// Diagramme en barres

function drawBarChart(rows, metric, comparaison = false) {

    const container = d3.select("#bar-chart");

    container.selectAll("*").remove();
    tooltip.style("opacity", 0);

    if (rows.length === 0) {
        container.append("p").text("Aucune comparaison disponible.");
        return;
    }

    const models = [...new Set(rows.map(d => d.model_id))];

    const width = Math.max(container.node().clientWidth, 650);

    const margin = {
        top: comparaison ? 28 : 8,
        right: 65,
        bottom: 40,
        left: 230
    };

    const height = models.length * (comparaison ? 42 : 30)
        + margin.top + margin.bottom;

    const chartWidth = width - margin.left - margin.right;
    const chartHeight = height - margin.top - margin.bottom;

    const svg = container.append("svg")
        .attr("width", width)
        .attr("height", height);

    const g = svg.append("g")
        .attr("transform", `translate(${margin.left},${margin.top})`);


    // Échelles

    const x = d3.scaleLinear()
        .domain([0, (d3.max(rows, d => d[metric]) || 1) * 1.1])
        .nice()
        .range([0, chartWidth]);

    const y = d3.scaleBand()
        .domain(models)
        .range([0, chartHeight])
        .padding(0.25);

    const yGPU = d3.scaleBand()
        .domain(["H100", "B200"])
        .range([0, y.bandwidth()])
        .padding(0.12);


    // Grille

    g.append("g")
        .attr("transform", `translate(0,${chartHeight})`)
        .call(
            d3.axisBottom(x)
                .ticks(6)
                .tickSize(-chartHeight)
                .tickFormat("")
        )
        .call(g => g.select(".domain").remove());


    // Axe X

    g.append("g")
        .attr("transform", `translate(0,${chartHeight})`)
        .call(d3.axisBottom(x).ticks(6).tickFormat(format))
        .attr("font-size", 11)
        .attr("color", "#627087");


    // Axe Y

    const names = new Map(
        rows.map(d => [d.model_id, d.nickname])
    );

    g.append("g")
        .call(
            d3.axisLeft(y)
                .tickSize(0)
                .tickPadding(8)
                .tickFormat(id => names.get(id))
        )
        .attr("font-size", 12)
        .attr("color", "#18243a")
        .call(g => g.select(".domain").remove());


    // Position des barres

    const barY = d =>
        y(d.model_id) +
        (comparaison ? yGPU(d.gpu_model) : 0);

    const barHeight = comparaison
        ? yGPU.bandwidth()
        : y.bandwidth();


    // Barres

    g.selectAll(".bar")
        .data(rows)
        .join("rect")
        .attr("class", "bar")
        .attr("x", 0)
        .attr("y", barY)
        .attr("width", d => x(d[metric]))
        .attr("height", barHeight)
        .attr("rx", 2)
        .style("fill", d => gpuColors[d.gpu_model])
        .on("mouseenter", function (event, d) {

            d3.select(this).attr("opacity", 0.8);
            showTooltip(event, d);

        })
        .on("mousemove", moveTooltip)
        .on("mouseleave", function () {

            d3.select(this).attr("opacity", 1);
            tooltip.style("opacity", 0);

        });


    // Valeurs

    g.selectAll(".value")
        .data(rows)
        .join("text")
        .attr("x", d => x(d[metric]) + 6)
        .attr("y", d => barY(d) + barHeight / 2)
        .attr("dy", "0.35em")
        .attr("font-size", 11)
        .attr("fill", "#18243a")
        .text(d => format(d[metric]));


    // Légende

    if (comparaison) {

        const legend = svg.append("g")
            .attr("transform", `translate(${margin.left}, 2)`);

        ["H100", "B200"].forEach((gpu, i) => {

            legend.append("rect")
                .attr("x", i * 85)
                .attr("width", 10)
                .attr("height", 10)
                .attr("rx", 2)
                .attr("fill", gpuColors[gpu]);

            legend.append("text")
                .attr("x", i * 85 + 16)
                .attr("y", 9)
                .attr("font-size", 11)
                .attr("fill", "#18243a")
                .text(gpu);

        });

    }


    // Titre de l'axe X

    g.append("text")
        .attr("x", chartWidth / 2)
        .attr("y", chartHeight + 34)
        .attr("text-anchor", "middle")
        .attr("font-size", 12)
        .attr("fill", "#627087")
        .text(
            metric === "energy_wh"
                ? "Énergie GPU (Wh/requête)"
                : "Énergie GPU (J/token)"
        );
}


// Tooltip

function showTooltip(event, d) {

    tooltip.selectAll("*").remove();
    tooltip.append("h4").text(d.nickname);

    const informations = [
        ["GPU", d.gpu_model],
        ["Énergie par requête", format(d.energy_wh) + " Wh"],
        ["Énergie par token", format(d.energy_per_token_joules) + " J"],
        ["Architecture", d.architecture || "—"],
        ["Paramètres totaux", format(d.total_params_billions) + " Md"],
        ["Paramètres actifs", format(d.activated_params_billions) + " Md"],
        ["Longueur moyenne", format(d.avg_output_len) + " tokens"],
        ["Débit", format(d.output_throughput_tokens_per_sec) + " tokens/s"]
    ];

    informations.forEach(([label, value]) => {

        const row = tooltip.append("div").attr("class", "tooltip-row");

        row.append("span").text(label);
        row.append("span").text(value);

    });

    tooltip.style("opacity", 1);
    moveTooltip(event);
}


// Position du tooltip

function moveTooltip(event) {

    const width = tooltip.node().offsetWidth;
    const height = tooltip.node().offsetHeight;

    const left = Math.max(10, Math.min(
        event.clientX + 15,
        window.innerWidth - width - 10
    ));

    const top = Math.max(10, Math.min(
        event.clientY + 15,
        window.innerHeight - height - 10
    ));

    tooltip
        .style("left", `${left}px`)
        .style("top", `${top}px`);
}