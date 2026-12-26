// Paramètres propres à chaque famille de tâches
const languageFields = [
    "num_gpus", "weight_precision", "max_num_seqs", "tensor_parallel",
    "expert_parallel", "data_parallel", "seed", "num_request_repeats"
];

const diffusionFields = [
    "num_gpus", "weight_precision", "batch_size", "inference_steps",
    "height", "width", "ulysses_degree", "ring_degree", "use_torch_compile"
];

const tasks = {
    "lm-arena-chat": { unit: "requête", fields: languageFields },
    "gpqa": { unit: "requête", fields: languageFields },
    "image-chat": { unit: "requête", fields: languageFields },
    "video-chat": { unit: "requête", fields: languageFields },
    "text-to-image": { unit: "image", fields: diffusionFields },
    "text-to-video": { unit: "vidéo", fields: [...diffusionFields, "num_frames", "fps"] }
};

const commonControls = [
    ["num_gpus", "Nombre de GPU"],
    ["weight_precision", "Précision numérique"]
];

const diffusionControls = [
    ["batch_size", "Taille du batch"], ["resolution", "Résolution"],
    ["inference_steps", "Étapes d'inférence"]
];

const gpuInputs = document.querySelectorAll(".gpu-buttons input");
const taskButtons = document.querySelectorAll(".task-tabs button");
const metricButtons = document.querySelector("#metric-buttons");
const advancedFilters = document.querySelector("#advanced-filters");
const configSelect = document.querySelector("#config-select");
const parallelFilter = document.querySelector("#parallel-filter");
const sortSelect = document.querySelector("#sort-select");
const sortReference = document.querySelector("#sort-reference");
const sortReferenceWrapper = document.querySelector("#sort-reference-wrapper");

let task = "lm-arena-chat";
let metric = "energy_wh";
let selectedGPUs = new Set(["H100"]);
let groupes = [];
let selectedGroup = null;
let ready = false;

// Même configuration technique, pour une tâche donnée
function sameSettings(a, b, type) {
    return tasks[type].fields.every(field => (a[field] ?? null) === (b[field] ?? null));
}

// Groupes de modèles mesurés dans les mêmes conditions
function buildGroups(rows) {
    const index = new Map();

    rows.filter(d => tasks[d.task]).forEach(d => {
        const key = JSON.stringify([d.task, d.gpu_model, d.config_id]);
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(d);
    });

    return [...index.values()].map(rows => ({
        task: rows[0].task,
        gpu: rows[0].gpu_model,
        config: rows[0].config_id,
        settings: rows[0],
        count: new Set(rows.map(d => d.model_id)).size,
        rows
    })).filter(g => {
        if (g.count < 2) return false;
        if (g.rows.length !== g.count || g.rows.some(r => !sameSettings(r, g.settings, g.task))) {
            throw new Error("Groupe à vérifier : " + g.task + " / " + g.gpu + " / " + g.config);
        }
        return true;
    });
}

// Modèles communs aux deux GPU, à configuration identique
function buildCommonGroups(groups) {
    const result = [];

    groups.filter(g => g.gpu === "H100").forEach(h100 => {
        const b200 = groups.find(g =>
            g.gpu === "B200" && g.task === h100.task && g.config === h100.config &&
            sameSettings(g.settings, h100.settings, g.task)
        );
        if (!b200) return;

        const index = new Map(b200.rows.map(r => [r.model_id, r]));
        const rows = h100.rows.flatMap(r =>
            index.has(r.model_id) ? [r, index.get(r.model_id)] : []
        );

        if (rows.length >= 4) {
            result.push({ ...h100, gpu: "both", rows, count: rows.length / 2 });
        }
    });
    return result;
}

function availableGroups() {
    const gpu = selectedGPUs.size === 2 ? "both" : [...selectedGPUs][0];
    return groupes.filter(g => g.task === task && g.gpu === gpu)
        .sort((a, b) => b.count - a.count || a.config - b.config);
}

// Filtres affichés dans le panneau avancé
function visibleFields() {
    if (tasks[task].unit === "requête") {
        return [...commonControls, ["max_num_seqs", "Séquences max."]];
    }

    return [...commonControls, ...diffusionControls,
        ...(task === "text-to-video" ? [["num_frames", "Nombre de frames"], ["fps", "FPS"]] : [])
    ];
}

function fieldValue(settings, field) {
    if (field === "resolution") return settings.width + " × " + settings.height;
    return String(settings[field] ?? "Non renseigné");
}

function optionsFor(groups, field) {
    return [...new Set(groups.map(g => fieldValue(g.settings, field)))]
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function createSelect(options, value, onChange) {
    const select = document.createElement("select");
    options.forEach(option => select.add(new Option(option, option)));
    select.value = value;
    select.addEventListener("change", () => onChange(select.value));
    return select;
}

// Les choix suivants dépendent des paramètres déjà sélectionnés
function renderFilters(preferences = {}, preferredConfig) {
    advancedFilters.replaceChildren();
    let available = availableGroups();
    const chosen = {};

    for (const [field, label] of visibleFields()) {
        const options = optionsFor(available, field);
        const value = options.includes(preferences[field])
            ? preferences[field]
            : (available.length ? fieldValue(available[0].settings, field) : "");

        chosen[field] = value;
        available = available.filter(g => fieldValue(g.settings, field) === value);

        const box = document.createElement("div");
        box.className = "filter";
        const title = document.createElement(field === "num_gpus" ? "span" : "label");
        title.className = "filter-label";
        title.textContent = label;
        box.append(title);

        const change = newValue => renderFilters({ ...chosen, [field]: newValue }, preferredConfig);
        if (field === "num_gpus") {
            const buttons = document.createElement("div");
            buttons.className = "segmented-control";
            buttons.setAttribute("role", "group");
            buttons.setAttribute("aria-label", label);
            options.forEach(option => {
                const b = document.createElement("button");
                b.textContent = option;
                b.classList.toggle("active", option === value);
                b.setAttribute("aria-pressed", String(option === value));
                b.addEventListener("click", () => change(option));
                buttons.append(b);
            });
            box.append(buttons);
        } else {
            const select = createSelect(options, value, change);
            select.id = field + "-select";
            title.htmlFor = select.id;
            box.append(select);
        }
        advancedFilters.append(box);
    }

    // Le choix supplémentaire n'apparaît que si les réglages visibles sont ambigus
    configSelect.replaceChildren();
    const hiddenFields = tasks[task].fields.filter(f =>
        !visibleFields().some(([v]) => v === f) && !["width", "height"].includes(f)
    );

    available.forEach(g => {
        const labels = {
            tensor_parallel: "TP", expert_parallel: "EP", data_parallel: "DP",
            seed: "Seed", num_request_repeats: "Répétitions",
            ulysses_degree: "Ulysses", ring_degree: "Ring", use_torch_compile: "Compilation"
        };
        const description = hiddenFields.filter(f => new Set(available.map(a => a.settings[f])).size > 1)
            .map(f => (labels[f] || f) + " " + g.settings[f]).join(" · ");
        configSelect.add(new Option((description ? description + " · " : "") + "Config " + g.config, g.config));
    });

    if (available.some(g => String(g.config) === String(preferredConfig))) {
        configSelect.value = String(preferredConfig);
    }
    parallelFilter.hidden = available.length <= 1;
    selectedGroup = available.find(g => String(g.config) === configSelect.value) || null;
    update();
}

function initializeConfiguration() {
    if (!ready) return;
    const available = availableGroups();
    const best = available.find(g => selectedGroup && g.config === selectedGroup.config) || available[0];
    const preferences = best
        ? Object.fromEntries(visibleFields().map(([f]) => [f, fieldValue(best.settings, f)]))
        : {};
    renderFilters(preferences, best?.config);
}

// Mesures : le token ne concerne que les tâches avec une réponse textuelle
function renderMetrics() {
    const unit = tasks[task].unit;
    metricButtons.replaceChildren();
    if (unit !== "requête") {
        metric = "energy_wh";
        metricButtons.className = "metric-unit";
        metricButtons.textContent = "Énergie par " + unit + " (Wh)";
        return;
    }
    metricButtons.className = "segmented-control";
    [["energy_wh", "Par requête"], ["energy_per_token_joules", "Par token"]].forEach(([value, name]) => {
        const b = document.createElement("button");
        b.textContent = name;
        b.classList.toggle("active", value === metric);
        b.setAttribute("aria-pressed", String(value === metric));
        b.addEventListener("click", () => {
            metric = value;
            renderMetrics();
            update();
        });
        metricButtons.append(b);
    });
}

// Tri et mise à jour du graphique
function update() {
    if (!ready) return;

    const comparison = selectedGPUs.size === 2;
    const direction = sortSelect.value === "asc" ? 1 : -1;
    let rows = selectedGroup ? selectedGroup.rows.filter(d => Number.isFinite(d[metric])) : [];
    sortReferenceWrapper.hidden = !comparison;

    if (comparison) {
        const referenceGPU = sortReference.value;
        const pairs = d3.groups(rows, d => d.model_id)
            .filter(([, r]) => r.some(d => d.gpu_model === "H100") && r.some(d => d.gpu_model === "B200"));
        pairs.sort((a, b) => direction * (
            a[1].find(d => d.gpu_model === referenceGPU)[metric] -
            b[1].find(d => d.gpu_model === referenceGPU)[metric]
        ));
        rows = pairs.length >= 2 ? pairs.flatMap(([, r]) => r) : [];
    } else {
        rows.sort((a, b) => direction * (a[metric] - b[metric]));
    }

    drawBarChart(rows, metric, comparison, tasks[task].unit);
    drawScatter(rows, metric);
    drawHeatmap(selectedGroup, metric);
}

// Interactions
gpuInputs.forEach(input => input.addEventListener("change", () => {
    const selection = [...gpuInputs].filter(d => d.checked).map(d => d.value);
    if (!selection.length) { input.checked = true; return; }
    selectedGPUs = new Set(selection);
    initializeConfiguration();
}));

taskButtons.forEach(button => button.addEventListener("click", () => {
    taskButtons.forEach(b => {
        b.classList.toggle("active", b === button);
        b.setAttribute("aria-pressed", String(b === button));
    });
    task = button.dataset.task;
    selectedGroup = null;
    renderMetrics();
    initializeConfiguration();
}));

configSelect.addEventListener("change", () => {
    selectedGroup = availableGroups().find(g => String(g.config) === configSelect.value) || null;
    update();
});
sortSelect.addEventListener("change", update);
sortReference.addEventListener("change", update);
window.addEventListener("resize", update);

// Chargement du JSON commun au projet
d3.json("data/processed/ml_energy.json").then(rows => {
    const singles = buildGroups(rows);
    groupes = [...singles, ...buildCommonGroups(singles)];
    ready = true;
    renderMetrics();
    initializeConfiguration();
}).catch(error => {
    console.error(error);
    d3.select("#bar-chart").text("Impossible de charger ou de vérifier les mesures.");
});
