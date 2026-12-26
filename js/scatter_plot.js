// Les filtres du tableau de bord fournissent les mesures à comparer.
function drawScatter(group, metric) {
  const valid = value => Number.isFinite(value) && value > 0;
  const tokens = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
  const f = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 4 }).format;
  const sec = document.getElementById("scatter");
  const tip = d3.select(sec).select(".tooltip").property("hidden", true);
  const selected = sec.querySelector(".is-selected")?.dataset.model;
  const unit = group[0]?.unit;
  const text = unit === "requête";
  const comparison = new Set(group.map(d => d.gpu_model)).size > 1;
  const debit = text ? "output_throughput_tokens_per_sec" : "rate";
  const rateUnit = text ? "tokens/s" : unit + "s/s";
  const energyUnit = metric === "energy_wh" ? "Wh/" + unit : "J/token";
  const sizeSelect = sec.querySelector("#bubble-size");
  sec.querySelector(".size-switch").hidden = !text;
  sizeSelect.onchange = () => drawScatter(group, metric);
  const key = text ? sizeSelect.value : "total_params_billions";
  const byLength = key === "avg_output_len";
  const sizeTitle = byLength ? "Longueur moyenne"
    : key === "activated_params_billions" ? "Paramètres actifs" : "Paramètres totaux";
  const sizeUnit = byLength ? "tokens" : "milliards";
  const points = group.filter(d => valid(d[debit]) && valid(d[metric]));
  const rows = points.filter(d => valid(d[key]));
  const note = sec.querySelector(".note");
  const tools = sec.querySelector(".scatter-tools");
  const legend = sec.querySelector(".size-key");
  const chart = d3.select(sec).select(".chart");
  const width = chart.node().clientWidth;
  sec.querySelector(".architectures").replaceChildren();
  legend.replaceChildren();
  note.textContent = "";
  tools.hidden = !points.length;
  if (!rows.length) {
    const message = !points.length
      ? "Aucune mesure de débit et d’énergie disponible pour cette configuration."
      : `Aucune donnée pour « ${sizeTitle} » dans cette configuration.`;
    chart.html("").append("p").attr("class", "empty").text(message);
    return;
  }
  const [minimum, maximum] = d3.extent(rows, d => d[key]);
  const sizeValue = n => byLength ? tokens.format(n) : f(n);
  const equal = minimum === maximum;
  if (equal) {
    note.textContent = byLength
      ? "Toutes les réponses ont la même longueur moyenne dans ce groupe."
      : "Tous les modèles de ce groupe ont le même nombre de paramètres.";
  } else if (byLength) {
    note.textContent = `Écart de ${sizeValue(maximum - minimum)} tokens entre les moyennes.`;
  }
  const missing = group.filter(d => !rows.includes(d));
  if (missing.length) note.textContent += " Mesures insuffisantes pour " + missing.map(r => r.nickname).join(", ") + ".";
  if (comparison) note.textContent += " Deux GPU par modèle.";
  const left = 76;
  const right = width - 40;
  // Garder le SVG en place pour préserver la hauteur de page pendant le rendu.
  chart.select(".empty").remove();
  const svg = chart.selectAll("svg").data([null]).join("svg")
    .attr("viewBox", `0 0 ${width} 495`)
    .attr("role", "group").attr("aria-label", `Débit (${rateUnit}), énergie (${energyUnit}) et ${sizeTitle.toLowerCase()} (${sizeUnit})`);
  svg.selectAll("*").remove();
  const x = d3.scaleLinear([0, d3.max(points, d => d[debit]) * 1.06], [left, right]);
  const y = d3.scaleLinear([0, d3.max(points, d => d[metric]) * 1.12], [420, 42]);
  // Les paramètres actifs et totaux partagent la même échelle de surface.
  const paramMax = d3.max(points, d => Math.max(d.total_params_billions || 0, d.activated_params_billions || 0));
  const lengthMax = d3.max(points, d => d.avg_output_len) || 1;
  const radius = d3.scaleSqrt([0, byLength ? lengthMax : paramMax], [0, 22]);
  const sizes = equal ? [maximum] : [minimum, maximum];
  const title = document.createElement("strong");
  title.textContent = sizeTitle + " (" + sizeUnit + ")";
  legend.append(title);
  const keySvg = d3.select(legend).append("svg")
    .attr("width", 280).attr("height", 50).attr("viewBox", "0 0 280 50")
    .attr("aria-label", title.textContent);
  const markers = keySvg.selectAll("g").data(sizes).join("g")
    .attr("transform", (_, i) => `translate(${24 + 140 * i},25)`);
  markers.append("circle").attr("r", radius);
  markers.append("text").attr("x", 28).attr("y", 4)
    .text((n, i) => (equal ? "" : i ? "Max. " : "Min. ") + sizeValue(n));
  const colors = {
    H100: getComputedStyle(document.documentElement).getPropertyValue("--gpu-h100").trim(),
    B200: getComputedStyle(document.documentElement).getPropertyValue("--gpu-b200").trim(),
    Diffusion: "#426c52",
    "Dense Transformer": "#6040a1",
    "MoE": "#c45513",
    "Mamba-Transformer Hybrid": "#00796b",
  };
  const category = d => comparison ? d.gpu_model : text ? d.architecture : "Diffusion";
  const color = name => colors[name] || "#64748b";
  d3.select(sec).select(".architectures")
    .attr("aria-label", comparison ? "Couleur par GPU" : "Couleur par architecture")
    .selectAll("span")
    .data([...new Set(rows.map(category))]).join("span")
    .style("--color", name => color(name)).text(name => name);

  svg.append("g").attr("class", "axis").attr("transform", "translate(0,420)")
    .call(d3.axisBottom(x).ticks(width < 500 ? 3 : 7).tickSize(-378).tickPadding(12).tickFormat(f));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${left},0)`)
    .call(d3.axisLeft(y).ticks(6).tickSize(left - right).tickPadding(12).tickFormat(f));
  svg.append("text").attr("x", left).attr("y", 20).text(`Énergie GPU (${energyUnit})`);
  svg.append("text").attr("x", (left + right) / 2).attr("y", 478).attr("text-anchor", "middle")
    .text(`Débit de sortie (${rateUnit})`);

  const bubbles = svg.selectAll(".bubble").data(rows, d => d.model_id + "/" + d.gpu_model)
    .join("g").attr("class", "bubble").attr("tabindex", 0).attr("role", "button")
    .attr("data-model", d => d.model_id)
    .attr("transform", d => `translate(${x(d[debit])},${y(d[metric])})`);
  bubbles.append("circle").attr("r", d => radius(d[key]))
    .attr("fill", d => color(category(d))).attr("fill-opacity", 0.68)
    .attr("stroke", d => color(category(d)));

  // Réserver la place de la plus grande bulle pour stabiliser les étiquettes.
  const paramRadius = radius.copy().domain([0, paramMax || 1]);
  const lengthRadius = radius.copy().domain([0, lengthMax]);
  const labelRadius = d => Math.max(
    paramRadius(d.total_params_billions) || 0,
    paramRadius(d.activated_params_billions) || 0,
    lengthRadius(d.avg_output_len) || 0
  );
  const occupied = rows.map(d => {
    const cx = x(d[debit]), cy = y(d[metric]);
    const r = labelRadius(d);
    return { left: cx - r, right: cx + r, top: cy - r, bottom: cy + r };
  });
  bubbles.append("text").text(d => d.nickname).each(function(d) {
    const cx = x(d[debit]), cy = y(d[metric]);
    const textWidth = this.getComputedTextLength(), gap = labelRadius(d) + 7;
    for (const dy of [0, -18, 18, -36, 36]) {
      for (const dx of [gap, -gap - textWidth]) {
        const x1 = cx + dx, x2 = x1 + textWidth, top = cy + dy - 9, bottom = top + 18;
        if (x1 < left || x2 > width - 10 || top < 32 || bottom > 420) continue;
        if (occupied.some(b => x1 < b.right && x2 > b.left && top < b.bottom && bottom > b.top)) continue;
        occupied.push({ left: x1, right: x2, top, bottom });
        d3.select(this).attr("x", dx).attr("y", dy + 4);
        if (dy !== 0) {
          const endX = Math.sign(dx) * (gap - 2);
          const start = radius(d[key]) / Math.hypot(endX, dy);
          d3.select(this.parentNode).insert("line", ":first-child")
            .attr("x1", endX * start).attr("y1", dy * start)
            .attr("x2", endX).attr("y2", dy)
            .attr("stroke", color(category(d))).attr("pointer-events", "none");
        }
        return;
      }
    }
    this.remove(); // Le nom reste disponible dans l'infobulle.
  });

  bubbles.attr("aria-label", d =>
    `${d.nickname}, ${d.gpu_model}, ${f(d[metric])} ${energyUnit}, ${f(d[debit])} ${rateUnit}, ${sizeTitle.toLowerCase()} de ${f(d[key])} ${sizeUnit}`
  );
  function selectModel(id) {
    bubbles.classed("is-selected", d => d.model_id === id)
      .classed("is-muted", d => Boolean(id) && d.model_id !== id)
      .attr("aria-pressed", d => d.model_id === id);
  }

  let tipScrollY;
  function showDetails(event, d) {
    tipScrollY = window.scrollY;
    tip.html("").property("hidden", false);
    tip.append("h4").text(d.nickname + " · " + d.gpu_model);
    const fields = [
      ["Énergie par " + unit, d.energy_wh, "Wh"],
      ["Débit", d[debit], rateUnit],
      ["Longueur moyenne", d.avg_output_len, "tokens"],
      ["Énergie par token", d.energy_per_token_joules, "J"],
      ["Paramètres totaux", d.total_params_billions, "Md"],
      ["Paramètres actifs", d.activated_params_billions, "Md"],
      ["Puissance moyenne", d.avg_power_watts, "W"]
    ];
    for (const [label, value, suffix] of fields) {
      if (!Number.isFinite(value)) continue;
      const line = tip.append("div").attr("class", "tooltip-row");
      line.append("span").text(label);
      line.append("span").text(f(value) + " " + suffix);
    }
    const box = event.currentTarget.querySelector("circle").getBoundingClientRect();
    const node = tip.node();
    const left = Math.min(box.right + 10, innerWidth - node.offsetWidth - 10);
    const top = box.top > node.offsetHeight + 10 ? box.top - node.offsetHeight - 10 : box.bottom + 10;
    tip.style("left", Math.max(10, left) + "px")
      .style("top", Math.max(10, Math.min(top, innerHeight - node.offsetHeight - 10)) + "px");
  }

  const hideDetails = () => tip.property("hidden", true);
  selectModel(rows.some(d => d.model_id === selected) ? selected : null);
  bubbles.on("mouseenter focus", showDetails)
    .on("mouseleave blur", hideDetails)
    .on("click", function(event, d) {
      selectModel(this.classList.contains("is-selected") ? null : d.model_id);
      showDetails(event, d);
    })
    .on("keydown", function(event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        d3.select(this).dispatch("click");
      }
    });
  d3.select(window).on("scroll.scatter", () => {
    if (window.scrollY !== tipScrollY) hideDetails();
  }).on("keydown.scatter", event => {
    if (event.key === "Escape") {
      hideDetails();
      selectModel(null);
    }
  });
}
