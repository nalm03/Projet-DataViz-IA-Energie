const gpuInputs = document.querySelectorAll(".gpu-buttons input");
const taskButtons = document.querySelectorAll(".task-tabs button");
const metricButtons = document.querySelectorAll(".metric-buttons button");

const precisionSelect = document.querySelector("#precision-select");
const seqSelect = document.querySelector("#seq-select");
const configSelect = document.querySelector("#config-select");
const sortSelect = document.querySelector("#sort-select");
const numGpusButtons = document.querySelector("#num-gpus-buttons");
const parallelFilter = document.querySelector("#parallel-filter");

const tasks = ["lm-arena-chat", "gpqa", "image-chat"];

const configFields = [
    "num_gpus",
    "weight_precision",
    "max_num_seqs",
    "tensor_parallel",
    "expert_parallel",
    "data_parallel",
    "seed",
    "num_request_repeats"
];

let task = "lm-arena-chat";
let metric = "energy_wh";
let selectedGPUs = new Set(["H100"]);
let selectedNumGpus = "";
let groupes = [];
let dataReady = false;


// Chargement des données

d3.json("data/processed/ml_energy.json").then(rows => {

    const data = rows.filter(d => tasks.includes(d.task));

    groupes = d3.flatGroup(
        data,
        d => d.task,
        d => d.gpu_model,
        d => d.config_id
    )
    .map(([task, gpu, config, rows]) => ({
        task,
        gpu,
        config,
        rows,
        settings: rows[0],
        count: new Set(rows.map(d => d.model_id)).size
    }))
    .filter(g => g.count >= 2);

    const incoherents = groupes.filter(g =>
        g.rows.some(r =>
            configFields.some(field => r[field] !== g.settings[field])
        )
    );

    if (incoherents.length > 0) {

        console.error("Configurations incohérentes :", incoherents);
        d3.select("#bar-chart").text("Des configurations doivent être vérifiées.");

        return;
    }

    groupes = groupes.concat(creerGroupesCommuns(groupes));

    dataReady = true;

    initialiserConfiguration();

}).catch(error => {

    console.error(error);
    d3.select("#bar-chart").text("Impossible de charger les données.");

});


// Configurations communes aux deux GPU

function creerGroupesCommuns(groupes) {

    const communs = [];

    groupes.filter(g => g.gpu === "H100").forEach(h100 => {

        const b200 = groupes.find(g =>
            g.gpu === "B200" &&
            g.task === h100.task &&
            g.config === h100.config &&
            configFields.every(field =>
                g.settings[field] === h100.settings[field]
            )
        );

        if (!b200) return;

        const rows = [];

        h100.rows.forEach(h => {

            const b = b200.rows.find(d =>
                d.model_id === h.model_id
            );

            if (b) rows.push(h, b);

        });

        const count = new Set(rows.map(d => d.model_id)).size;

        if (count >= 2) {
            communs.push({
                task: h100.task,
                gpu: "both",
                config: h100.config,
                settings: h100.settings,
                rows,
                count
            });
        }

    });

    return communs;
}


// Remplir un menu

function remplirSelect(select, values, preferred) {

    const options = [...new Set(values.map(String))]
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    select.innerHTML = "";

    options.forEach(value => {
        select.add(new Option(value, value));
    });

    if (options.includes(String(preferred))) {
        select.value = String(preferred);
    }
}


// Groupes disponibles

function groupesDisponibles() {

    const gpu = selectedGPUs.size === 2
        ? "both"
        : [...selectedGPUs][0];

    return groupes
        .filter(g => g.task === task && g.gpu === gpu)
        .sort((a, b) => b.count - a.count || a.config - b.config);
}


// Configuration par défaut

function initialiserConfiguration() {

    if (!dataReady) return;

    const disponibles = groupesDisponibles();

    const meilleur = disponibles.find(g =>
        String(g.config) === configSelect.value
    ) || disponibles[0];

    remplirParametres(meilleur?.settings || {}, meilleur?.config);
}


// Boutons du nombre de GPU

function remplirBoutonsGPU(disponibles, preferred) {

    const nombres = [...new Set(
        disponibles.map(g => g.settings.num_gpus)
    )].sort((a, b) => a - b);

    selectedNumGpus = nombres.includes(Number(preferred))
        ? String(preferred)
        : String(nombres[0] ?? "");

    numGpusButtons.innerHTML = "";

    nombres.forEach(nombre => {

        const button = document.createElement("button");
        button.textContent = nombre;

        const actif = String(nombre) === selectedNumGpus;

        button.classList.toggle("active", actif);
        button.setAttribute("aria-pressed", actif);

        button.addEventListener("click", () => {
            selectedNumGpus = String(nombre);
            modifierParametres();
        });

        numGpusButtons.appendChild(button);

    });
}


// Paramètres avancés

function remplirParametres(preferred, preferredConfig) {

    let disponibles = groupesDisponibles();

    remplirBoutonsGPU(disponibles, preferred.num_gpus);

    disponibles = disponibles.filter(g =>
        String(g.settings.num_gpus) === selectedNumGpus
    );

    remplirSelect(
        precisionSelect,
        disponibles.map(g => g.settings.weight_precision),
        preferred.weight_precision
    );

    disponibles = disponibles.filter(g =>
        String(g.settings.weight_precision) === precisionSelect.value
    );

    remplirSelect(
        seqSelect,
        disponibles.map(g => g.settings.max_num_seqs),
        preferred.max_num_seqs
    );

    remplirConfigurations(preferredConfig);
}


// Configurations disponibles

function remplirConfigurations(preferredConfig) {

    const disponibles = groupesDisponibles().filter(g =>
        String(g.settings.num_gpus) === selectedNumGpus &&
        String(g.settings.weight_precision) === precisionSelect.value &&
        String(g.settings.max_num_seqs) === seqSelect.value
    );

    configSelect.innerHTML = "";

    disponibles.forEach(g => {

        const r = g.settings;

        let label =
            `TP ${r.tensor_parallel} - ` +
            `EP ${r.expert_parallel} - ` +
            `DP ${r.data_parallel}`;

        if (new Set(disponibles.map(g => g.settings.seed)).size > 1) {
            label += ` - Seed ${r.seed}`;
        }

        if (new Set(disponibles.map(g =>
            g.settings.num_request_repeats
        )).size > 1) {
            label += ` - Répétitions ${r.num_request_repeats}`;
        }

        label += ` (Config ${g.config})`;

        configSelect.add(new Option(label, g.config));

    });

    if (disponibles.some(g =>
        String(g.config) === String(preferredConfig)
    )) {
        configSelect.value = String(preferredConfig);
    }

    parallelFilter.hidden = disponibles.length <= 1;

    update();
}


// Mise à jour du graphique

function update() {

    if (!dataReady) return;

    const groupe = groupesDisponibles().find(g =>
        String(g.config) === configSelect.value
    );

    let rows = groupe
        ? groupe.rows.filter(d => Number.isFinite(d[metric]))
        : [];

    const comparaison = selectedGPUs.size === 2;
    const direction = sortSelect.value === "asc" ? 1 : -1;

    if (comparaison) {

        const paires = d3.groups(rows, d => d.model_id)
            .filter(([id, r]) =>
                r.some(d => d.gpu_model === "H100") &&
                r.some(d => d.gpu_model === "B200")
            );

        paires.sort((a, b) => direction * (
            a[1].find(d => d.gpu_model === "H100")[metric] -
            b[1].find(d => d.gpu_model === "H100")[metric]
        ));

        rows = paires.length >= 2
            ? paires.flatMap(([id, r]) => r)
            : [];

    } else {

        rows.sort((a, b) => direction * (a[metric] - b[metric]));

    }

    sortSelect.options[0].textContent = comparaison
        ? "Croissant (H100)" : "Croissant";

    sortSelect.options[1].textContent = comparaison
        ? "Décroissant (H100)" : "Décroissant";

    document.querySelector("#config-summary").textContent = groupe
        ? `${groupe.settings.num_gpus} GPU · ` +
          `${groupe.settings.weight_precision} · ` +
          `${groupe.settings.max_num_seqs} séq.` +
          (!parallelFilter.hidden ? ` · Config ${groupe.config}` : "")
        : "";

    drawBarChart(rows, metric, comparaison);
}


// Sélection du matériel

gpuInputs.forEach(input => {

    input.addEventListener("change", () => {

        const selection = [...gpuInputs]
            .filter(d => d.checked)
            .map(d => d.value);

        if (selection.length === 0) {
            input.checked = true;
            return;
        }

        selectedGPUs = new Set(selection);

        initialiserConfiguration();

    });

});


// État des boutons

function activerBouton(buttons, selected) {

    buttons.forEach(b => {
        b.classList.toggle("active", b === selected);
        b.setAttribute("aria-pressed", b === selected);
    });

}


// Changement de tâche

taskButtons.forEach(button => {

    button.addEventListener("click", () => {

        activerBouton(taskButtons, button);
        task = button.dataset.task;
        initialiserConfiguration();

    });

});


// Changement de mesure

metricButtons.forEach(button => {

    button.addEventListener("click", () => {

        activerBouton(metricButtons, button);
        metric = button.dataset.metric;
        update();

    });

});


// Modification des paramètres avancés

function modifierParametres() {

    remplirParametres({
        num_gpus: selectedNumGpus,
        weight_precision: precisionSelect.value,
        max_num_seqs: seqSelect.value
    }, configSelect.value);
}


// Interactions

precisionSelect.addEventListener("change", modifierParametres);
seqSelect.addEventListener("change", () => remplirConfigurations());
configSelect.addEventListener("change", update);
sortSelect.addEventListener("change", update);

window.addEventListener("resize", update);