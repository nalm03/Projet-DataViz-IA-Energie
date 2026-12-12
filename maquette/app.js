let DATA;

const taskNames = {
  "lm-arena-chat": "Conversation textuelle",
  gpqa: "Raisonnement scientifique",
  "sourcegraph-fim": "Complétion de code",
  "image-chat": "Analyse d’image",
  "video-chat": "Analyse de vidéo",
  "text-to-image": "Génération d’image",
  "text-to-video": "Génération de vidéo",
};
const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 4 });
const f = (x) => (x == null ? "Non disponible" : nf.format(x));
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const unit = (t) =>
  t === "text-to-image"
    ? "image"
    : t === "text-to-video"
      ? "vidéo"
      : "requête";
function confText(c) {
  let a = [`${c.num_gpus} GPU`, c.weight_precision];
  if (c.max_num_seqs != null) {
    a.push(
      `max. ${c.max_num_seqs} séq.`,
      `TP ${c.tensor_parallel} / EP ${c.expert_parallel} / DP ${c.data_parallel}`,
      `seed ${c.seed}`,
      `${c.num_request_repeats} rép.`,
    );
  } else {
    a.push(
      `lot ${c.batch_size}`,
      `${c.width} × ${c.height}`,
      `${c.inference_steps} étapes`,
    );
    if (c.num_frames != null)
      a.push(`${c.num_frames} images`, `${c.fps} i/s`);
    a.push(
      `U/R ${c.ulysses_degree}/${c.ring_degree}`,
      `compile ${c.use_torch_compile ? "oui" : "non"}`,
    );
  }
  return a.join(" · ");
}
function option(v, t) {
  return `<option value="${esc(v)}">${esc(t)}</option>`;
}
function label(name, cls, opts) {
  return `<label>${name}<select class="${cls}">${opts}</select></label>`;
}
function nice(v) {
  if (v <= 0) return 1;
  let p = 10 ** Math.floor(Math.log10(v));
  return (
    [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= v) || 10 * p
  );
}
const tx = (x, y, s, more = "") =>
  `<text x="${x}" y="${y}" font-size="12" fill="#5b526d" ${more}>${esc(s)}</text>`;
const ln = (x, y, x2, y2, c = "#e6e0ed", more = "") =>
  `<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="${c}" ${more}/>`;
const rect = (x, y, w, h, fill, more = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${fill}" ${more}/>`;
function wrapLabel(s, x, y, max = 17) {
  let parts = s.split(" "),
    lines = [""];
  for (let p of parts) {
    if (lines.at(-1) && lines.at(-1).length + p.length + 1 > max)
      lines.push(p);
    else lines[lines.length - 1] += (lines.at(-1) ? " " : "") + p;
  }
  return lines
    .map((p, i) =>
      tx(x, y + i * 14, p, 'text-anchor="middle" font-size="11"'),
    )
    .join("");
}
function addTip(sec, rows, c, t) {
  const tip = sec.querySelector(".tip"),
    wrap = sec.querySelector(".wrap");
  function show(el, r) {
    const fields = [
      ["Énergie GPU / " + unit(t), f(r.energy_wh) + " Wh"],
      [
        "Énergie (source)",
        f(r.energy_per_request_joules ?? r.energy_per_generation_joules) +
          " J",
      ],
      ["Débit", f(r.rate) + " " + unit(t) + "/s"],
      ["Matériel", `${c.num_gpus} × ${r.gpu_model}`],
      ["Précision", c.weight_precision],
      ["Paramètres totaux", f(r.total_params_billions) + " Md"],
      ["Paramètres actifs", f(r.activated_params_billions) + " Md"],
      ["Puissance moyenne GPU", f(r.avg_power_watts) + " W"],
    ];
    if (r.architecture)
      fields.push(
        ["Architecture", r.architecture],
        ["Latence médiane inter-token", f(r.median_itl_ms) + " ms"],
        ["Longueur sortie moyenne", f(r.avg_output_len) + " tokens"],
        ["Séquences max.", c.max_num_seqs],
      );
    else
      fields.push(
        ["Résolution", `${c.width} × ${c.height}`],
        ["Étapes", c.inference_steps],
        ["Latence du lot", f(r.batch_latency_s) + " s"],
        ["Taille du lot", c.batch_size],
      );
    if (c.num_frames != null)
      fields.push(["Images par vidéo", c.num_frames], ["FPS", c.fps]);
    tip.innerHTML = `<strong>${esc(r.nickname)}</strong><dl>${fields.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
    tip.hidden = false;
    let a = el.getBoundingClientRect(),
      b = wrap.getBoundingClientRect();
    let left = a.right - b.left + 12;
    if (left + tip.offsetWidth > b.width)
      left = Math.max(0, a.left - b.left - tip.offsetWidth - 12);
    tip.style.left = left + "px";
    tip.style.top =
      Math.max(
        0,
        Math.min(a.top - b.top, wrap.offsetHeight - tip.offsetHeight),
      ) + "px";
  }
  sec.querySelectorAll("[data-i]").forEach((el) => {
    let r = rows[+el.dataset.i];
    el.onmouseenter = el.onfocus = () => show(el, r);
    el.onmouseleave = el.onblur = () => (tip.hidden = true);
  });
}
function render(sec, mode, t, cfg, gpu, accessible) {
  let c = cfg.config,
    rs = cfg.rows.filter((r) => r.gpu_model === gpu),
    pairs = new Map();
  if (mode === "gpu") {
    for (let r of cfg.rows) {
      if (!pairs.has(r.model_id)) pairs.set(r.model_id, []);
      pairs.get(r.model_id).push(r);
    }
    rs = [...pairs.values()]
      .filter((a) => a.length === 2)
      .flatMap((a) =>
        a.sort((x, y) => (x.gpu_model === "H100" ? -1 : 1)),
      );
  }
  let names = [...new Set(rs.map((r) => r.nickname))];
  let u = unit(t);
  sec.querySelector(".meta").textContent =
    confText(c) +
    (mode === "gpu" ? " · H100 et B200" : ` · ${gpu}`) +
    ` · ${names.length} modèle${names.length > 1 ? "s" : ""} disponible${names.length > 1 ? "s" : ""}`;
  sec.querySelector(".note").textContent =
    names.length < 2
      ? mode === "gpu"
        ? "Un seul modèle apparié pour cette configuration. La comparaison H100/B200 reste possible."
        : "Un seul modèle dans cette configuration : aucune comparaison entre modèles. Choisissez une autre configuration ou tâche."
      : mode === "gpu"
        ? "Configurations appariées par identifiant de modèle et paramètres documentés ; aucune valeur manquante remplacée."
        : "Seuls les modèles réellement testés avec cette configuration sont affichés.";
  let chart = sec.querySelector(".chart");
  sec.querySelector(".tip").hidden = true;
  if (!rs.length) {
    chart.innerHTML = "<p>Aucun résultat comparable.</p>";
    return;
  }
  let purple = accessible ? "#0072B2" : "#7650c4",
    orange = accessible ? "#E69F00" : "#e5782b";
  let E = nice(Math.max(...rs.map((r) => r.energy_wh)) * 1.07);
  let inner = "",
    w = 1060,
    h = 360;
  let legend = sec.querySelector(".legend");
  if (legend)
    legend.innerHTML =
      mode === "gpu"
        ? `<span><i class="key" style="background:${purple}"></i>H100</span><span><i class="key" style="background:${accessible ? "repeating-linear-gradient(45deg,#E69F00 0 4px,#fff 4px 6px)" : orange}"></i>B200</span>`
        : `<span><i class="key" style="background:${purple}"></i>Énergie GPU / ${u} (Wh)</span><span style="color:${orange};font-weight:bold">●</span> Débit (${u}/s)`;
  if (mode === "details") {
    let L = 290,
      R = 1018,
      T = 24,
      step = 47,
      B = T + rs.length * step;
    h = B + 56;
    for (let i = 0; i <= 5; i++) {
      let x = L + ((R - L) * i) / 5;
      inner +=
        ln(x, T, x, B) +
        tx(x, B + 19, f((E * i) / 5), 'text-anchor="middle"');
    }
    rs.forEach((r, i) => {
      let y = T + i * step + 8,
        bw = ((R - L) * r.energy_wh) / E;
      inner +=
        tx(L - 12, y + 18, r.nickname, 'text-anchor="end"') +
        `<g class="bar" data-i="${i}" tabindex="0" aria-label="${esc(r.nickname)}">${rect(L, y, bw, 27, purple)}</g>` +
        tx(
          Math.min(R - 2, L + bw + 7),
          y + 18,
          f(r.energy_wh),
          'font-weight="600"',
        );
    });
    inner += tx(
      (L + R) / 2,
      B + 42,
      `Énergie GPU par ${u} (Wh)`,
      'text-anchor="middle"',
    );
  } else {
    let L = 75,
      R = mode === "performance" ? 950 : 1028,
      T = 35,
      B = 250;
    let rateMax = nice(Math.max(...rs.map((r) => r.rate)) * 1.15);
    let slot = (R - L) / names.length;
    let bw = Math.min(60, slot * (mode === "gpu" ? 0.29 : 0.48));
    inner += `<defs><pattern id="pat-${mode}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="${orange}"/><line x1="0" y1="0" x2="0" y2="7" stroke="white" stroke-width="2"/></pattern></defs>`;
    for (let i = 0; i <= 5; i++) {
      let y = B - ((B - T) * i) / 5;
      inner +=
        ln(L, y, R, y) +
        tx(L - 9, y + 4, f((E * i) / 5), 'text-anchor="end"');
      if (mode === "performance")
        inner += tx(R + 10, y + 4, f((rateMax * i) / 5));
    }
    inner += tx(L, T - 15, `Énergie (Wh/${u})`);
    if (mode === "performance")
      inner += tx(R, T - 15, `Débit (${u}/s)`, 'text-anchor="end"');
    names.forEach((name, j) => {
      let x = L + slot * (j + 0.5);
      inner += wrapLabel(
        name,
        x,
        B + 20,
        Math.max(10, Math.floor(slot / 7)),
      );
      rs.forEach((r, i) => {
        if (r.nickname !== name) return;
        let y = B - ((B - T) * r.energy_wh) / E,
          xx =
            mode === "gpu"
              ? x + (r.gpu_model === "H100" ? -bw - 3 : 3)
              : x - bw / 2;
        let color =
          mode === "gpu" && r.gpu_model === "B200"
            ? accessible
              ? "url(#pat-gpu)"
              : orange
            : purple;
        inner +=
          `<g class="bar" data-i="${i}" tabindex="0" aria-label="${esc(r.nickname)}">${rect(xx, y, bw, B - y, color)}</g>` +
          tx(
            xx + bw / 2,
            y - 5,
            f(r.energy_wh),
            'text-anchor="middle" font-size="10"',
          );
        if (mode === "performance") {
          let yy = B - ((B - T) * r.rate) / rateMax;
          inner +=
            `<circle cx="${x}" cy="${yy}" r="6" fill="${orange}" stroke="white" stroke-width="2"/>` +
            tx(
              x + 10,
              yy - 7,
              f(r.rate),
              `fill="${orange}" font-weight="600" font-size="10"`,
            );
        }
      });
    });
    h = 365;
  }
  chart.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Graphique ${esc(mode)}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
  addTip(sec, rs, c, t);
}
function init(mode) {
  let sec = document.getElementById(mode),
    ctrl = sec.querySelector(".controls");
  ctrl.innerHTML =
    label(
      "Tâche",
      "task",
      Object.keys(taskNames)
        .map((t) => option(t, taskNames[t]))
        .join(""),
    ) +
    (mode !== "gpu"
      ? label(
          "GPU",
          "gpu",
          option("H100", "NVIDIA H100") + option("B200", "NVIDIA B200"),
        )
      : "") +
    label("Configuration commune", "config", "") +
    (mode !== "details"
      ? label(
          "Affichage",
          "vision",
          option("normal", "Couleurs") +
            option("accessible", "Daltonisme / motifs"),
        )
      : "");
  let task = ctrl.querySelector(".task"),
    gpu = ctrl.querySelector(".gpu"),
    cfg = ctrl.querySelector(".config"),
    vis = ctrl.querySelector(".vision");
  let available = [];
  function rebuild() {
    let g = gpu?.value || "H100";
    available = DATA[task.value].configs
      .filter((c) => (mode === "gpu" ? c.pairs > 0 : c.counts[g] > 0))
      .sort(
        (a, b) =>
          (mode === "gpu"
            ? b.pairs - a.pairs
            : b.counts[g] - a.counts[g]) ||
          a.config.num_gpus - b.config.num_gpus ||
          (a.config.max_num_seqs ?? a.config.batch_size) -
            (b.config.max_num_seqs ?? b.config.batch_size),
      );
    cfg.innerHTML = available
      .map((c, i) =>
        option(
          i,
          `${mode === "gpu" ? c.pairs : c.counts[g]} modèle(s) · ${confText(c.config)}`,
        ),
      )
      .join("");
    update();
  }
  function update() {
    if (!available.length) return;
    render(
      sec,
      mode,
      task.value,
      available[+cfg.value],
      gpu?.value || "H100",
      vis?.value === "accessible",
    );
  }
  task.onchange = rebuild;
  if (gpu) gpu.onchange = rebuild;
  cfg.onchange = update;
  if (vis) vis.onchange = update;
  rebuild();
}
fetch("./data.json")
  .then((response) => {
    if (!response.ok)
      throw new Error(
        `Chargement du JSON impossible (HTTP ${response.status})`,
      );
    return response.json();
  })
  .then((data) => {
    DATA = data;
    ["performance", "gpu", "details"].forEach(init);
  })
  .catch((error) => {
    console.error("Impossible de charger les données de visualisation.", error);
    document.querySelectorAll(".chart").forEach((chart) => {
      chart.textContent = "Erreur lors du chargement des données.";
    });
  });
