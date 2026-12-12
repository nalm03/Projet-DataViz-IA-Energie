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
    el.onmouseleave = () => { if (!el.matches(":focus")) tip.hidden = true; };
    el.onblur = () => (tip.hidden = true);
    el.onclick = (event) => { event.stopPropagation(); if (tip.hidden) show(el, r); else show(el, r); };
    el.onkeydown = (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); show(el, r); } };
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
function renderScatter(sec, t, cfg, gpu) {
  const c = cfg.config;
  const rows = cfg.rows.filter(r => r.gpu_model === gpu && Number.isFinite(r.energy_wh) && Number.isFinite(r.rate) && r.rate >= 0);
  sec.querySelector(".tip").hidden = true;
  let chart = sec.querySelector(".chart");
  if (!rows.length) { chart.innerHTML = "<p>Aucune mesure disponible.</p>"; return; }
  const W=1060,H=495,L=92,R=1004,T=48,B=408;
  const maxRate=nice(Math.max(...rows.map(r=>r.rate))*1.12);
  const maxEnergy=nice(Math.max(...rows.map(r=>r.energy_wh))*1.12);
  const params=rows.map(r=>Number(r.total_params_billions)).filter(v=>Number.isFinite(v)&&v>0);
  const maxParam=Math.max(...params,1);
  let inner="";
  for(let i=0;i<=5;i++) {
    const yy=B-(B-T)*i/5,xx=L+(R-L)*i/5;
    inner+=ln(L,yy,R,yy)+tx(L-12,yy+4,f(maxEnergy*i/5),'text-anchor="end"');
    inner+=ln(xx,T,xx,B)+tx(xx,B+24,f(maxRate*i/5),'text-anchor="middle"');
  }
  inner+=tx(L,T-18,`Énergie GPU / ${unit(t)} (Wh)`);
  inner+=tx((L+R)/2,B+55,`Débit (${unit(t)}/s) — ce n’est PAS le score de performance`, 'text-anchor="middle" font-weight="600"');
  const palette=["#7650c4","#198cba","#e5782b","#279782","#ad4f95","#897fdb","#a96b38","#2869ad","#cc6262"];
  // Stable, readable bubbles; sqrt keeps *area* approximately proportional to parameter count.
  rows.forEach((r,i)=>{
    const x=L+(R-L)*r.rate/maxRate,y=B-(B-T)*r.energy_wh/maxEnergy;
    const p=Number(r.total_params_billions);
    const rad=(!Number.isFinite(p)||p<=0)?7:6+20*Math.sqrt(Math.min(1,p/maxParam));
    const color=palette[i%palette.length];
    inner+=`<g class="bubble" data-i="${i}" tabindex="0" role="button" aria-label="${esc(r.nickname)} : ${f(r.energy_wh)} Wh, ${f(r.rate)} résultat par seconde, ${f(p)} milliards de paramètres"><circle cx="${x}" cy="${y}" r="${rad}" fill="${color}" fill-opacity="0.57" stroke="${color}" stroke-width="2.5"/><title>${esc(r.nickname)} — ${f(r.energy_wh)} Wh — ${f(p)} Md paramètres</title></g>`;
    if(rows.length<=12){
      const dx=x>R-170 ? -12 : rad+7;
      const anchor=x>R-170 ? 'text-anchor="end"' : '';
      inner+=tx(x+dx,y-rad-3,r.nickname,`${anchor} font-size="11"`);
    }
  });
  chart.innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Nuage de points : énergie et débit, taille selon les paramètres">${inner}</svg>`;
  addTip(sec,rows,c,t);
}

function renderHeatmap(sec, t, cfg, gpu) {
  const c = cfg.config;
  const rows = cfg.rows.filter(r => r.gpu_model === gpu).slice().sort((a,b) => a.nickname.localeCompare(b.nickname, "fr"));
  const chart = sec.querySelector(".chart");
  sec.querySelector(".tip").hidden = true;
  if (!rows.length) { chart.innerHTML = "<p>Aucune mesure disponible.</p>"; return; }
  const measures = [
    {key:"energy_wh", title:"Énergie GPU / " + unit(t), suffix:" Wh", color:[80,168,122]},
    {key:"avg_power_watts", title:"Puissance GPU", suffix:" W", color:[149,91,196]},
    {key:"total_params_billions", title:"Taille du modèle", suffix:" Md", color:[70,130,200]},
    {key:"rate", title:"Débit", suffix:" " + unit(t) + "/s", color:[208,110,148]},
  ];
  const limits = Object.fromEntries(measures.map(m => {
    const valid = rows.map(r => Number(r[m.key])).filter(Number.isFinite);
    return [m.key, [Math.min(...valid),Math.max(...valid)]];
  }));
  const width=920, labelW=220, colW=170, top=64, rowH=40, height=top+rows.length*rowH+28;
  let body = `<rect x="1" y="1" width="${width-2}" height="${height-2}" rx="12" fill="#fff" stroke="#e7e1ed"/>`;
  body += tx(24,46,"Modèles",'font-size="16" font-weight="700"');
  measures.forEach((m,j)=>{
    const x=labelW+j*colW;
    body+=`<rect x="${x+4}" y="14" width="${colW-8}" height="46" rx="8" fill="#f5f0fa"/>`;
    body+=tx(x+colW/2,36,m.title,'font-size="13" font-weight="700" text-anchor="middle"');
    body+=tx(x+colW/2,54,m.suffix.trim(),'font-size="11" text-anchor="middle"');
  });
  rows.forEach((r,i)=>{
    const y=top+i*rowH;
    if (i%2===0) body+=`<rect x="10" y="${y-1}" width="${width-20}" height="${rowH}" fill="#faf8fc"/>`;
    body+=tx(24,y+24,r.nickname.length>34?r.nickname.slice(0,32)+"…":r.nickname, 'font-size="13" font-weight="600"');
    measures.forEach((m,j)=>{
      const val=Number(r[m.key]);
      const finite=Number.isFinite(val);
      const [min,max]=limits[m.key];
      const norm=finite?(max===min?0.46:(val-min)/(max-min)):0;
      const alpha=finite?(0.14+0.69*norm):0;
      const x=labelW+j*colW+5;
      const txt=finite?(f(val)+(m.key==="total_params_billions"?" Md":m.key==="energy_wh"?" Wh":m.key==="avg_power_watts"?" W":"/s")):"—";
      const fill=finite?`rgba(${m.color.join(",")},${alpha.toFixed(3)})`:"#f0eef2";
      body+=`<g class="heatcell" data-i="${i}" tabindex="0" role="button" aria-label="${esc(r.nickname+", "+m.title+" : "+txt)}"><rect x="${x}" y="${y+2}" width="${colW-10}" height="${rowH-5}" rx="7" fill="${fill}" stroke="#e9e3ed"/><text x="${x+(colW-10)/2}" y="${y+24}" font-size="13" font-weight="650" text-anchor="middle" fill="#282135">${esc(txt)}</text></g>`;
    });
  });
  chart.innerHTML=`<svg viewBox="0 0 ${width} ${height}" role="group" aria-label="Carte thermique : modèles comparés selon énergie, puissance, paramètres et débit">${body}</svg>`;
  addTip(sec,rows,c,t);
}

function init(mode) {
  let sec=document.getElementById(mode),ctrl=sec.querySelector(".controls");
  ctrl.innerHTML=label("Tâche","task",Object.keys(taskNames).map(t=>option(t,taskNames[t])).join(""))+
    label("GPU","gpu",option("H100","NVIDIA H100")+option("B200","NVIDIA B200"))+
    label("Configuration commune","config","");
  const task=ctrl.querySelector(".task"),gpu=ctrl.querySelector(".gpu"),cfg=ctrl.querySelector(".config");
  // Prefer a text task for which the source contains several comparable models.
  task.value="lm-arena-chat";
  let available=[];
  function rebuild(){
    const g=gpu.value;
    available=DATA[task.value].configs.filter(c=>c.counts[g]>0).sort((a,b)=>b.counts[g]-a.counts[g]||a.config.num_gpus-b.config.num_gpus);
    cfg.innerHTML=available.map((c,i)=>option(i,`${c.counts[g]} modèle(s) · ${confText(c.config)}`)).join("");
    update();
  }
  function update(){
    if(!available.length){sec.querySelector(".chart").textContent="Aucune configuration disponible.";return;}
    const conf=available[+cfg.value];
    if(mode==="scatter")renderScatter(sec,task.value,conf,gpu.value);
    else if(mode==="heatmap")renderHeatmap(sec,task.value,conf,gpu.value);
    else render(sec,"details",task.value,conf,gpu.value,false);
  }
  task.addEventListener("change",rebuild);
  gpu.addEventListener("change",rebuild);
  cfg.addEventListener("change",update);
  rebuild();
}
fetch("./data.json")
.then(r=>{if(!r.ok)throw new Error(`Erreur HTTP ${r.status}`);return r.json();})
.then(d=>{DATA=d;["details","scatter","heatmap"].forEach(init);})
.catch(e=>{console.error(e);document.querySelectorAll(".chart").forEach(c=>c.textContent="Impossible de charger data.json. Lancez un serveur local ou utilisez GitHub Pages.");});
