# Visualisation de la consommation énergétique des modèles d'IA

Projet réalisé dans le cadre de l'UE Visualisation de données (DataViz) du Master 2 Informatique – Data Science à l'Université Claude Bernard Lyon 1.

## Présentation du projet

Le développement rapide de l'intelligence artificielle soulève des questions concernant son impact énergétique. La consommation des modèles d'IA varie notamment selon leur architecture, leur taille, la tâche réalisée et le matériel utilisé.

Notre projet vise à développer une application web interactive permettant d'explorer et de comparer la consommation énergétique des modèles d'intelligence artificielle lors de leur utilisation.

## Problématique

**Comment pourrait-on permettre aux utilisateurs de comprendre pourquoi certains modèles d’IA consomment davantage d’énergie que d’autres pour effectuer une même tâche ?**

## Objectifs

- Comparer la consommation énergétique de différents modèles d'IA pour une même tâche.
- Explorer l'influence des caractéristiques techniques des modèles sur leur consommation.
- Étudier l'impact du matériel et des configurations d'exécution.
- Proposer des visualisations interactives facilitant l'exploration et la compréhension des données.

## Données à utiliser pour D3.js

Les trois visualisations utilisent le même fichier [**data/processed/ml_energy.json**](data/processed/ml_energy.json). Il contient 1 858 mesures nettoyées, prêtes à charger sans installer Python ni exécuter le notebook.

Dans un script de type `module` chargé depuis la page à la racine du projet, utiliser D3.js pour lire le fichier.

```js
const mesures = await d3.json("./data/processed/ml_energy.json")
```

Chaque ligne décrit un modèle testé pour une tâche, un type de GPU et une configuration.

- Pour comparer les modèles, fixer `task`, `config_id` et `gpu_model`.
- Pour comparer les GPU, fixer `task`, `config_id` et `model_id`.
- `energy_wh` donne l'énergie GPU en Wh par requête, image ou vidéo selon `unit`. Le débit `rate` utilise cette même unité par seconde.

## Documentation

Le document de cadrage, les recherches préliminaires, les esquisses et les choix de conception sont disponibles dans le Wiki de ce dépôt.

## Membres du projet

- Siyaman MOHAMED
- Doaa SAMADI
- Nina ALLAM

## État du projet

La [maquette](maquette/index.html) propose trois visualisations en JavaScript et SVG avec des filtres par tâche, GPU et configuration. La page à la racine reste provisoire. L'intégration des graphiques avec D3.js reste à faire.

## Exploration et nettoyage de ML.ENERGY

Le [notebook](notebooks/01_ml_energy.ipynb) explore séparément les deux tables du [ML.ENERGY Benchmark v3](https://huggingface.co/datasets/ml-energy/benchmark-v3/tree/main/runs), puis harmonise les mesures et vérifie leur cohérence. `llm.parquet` couvre les modèles de langage et `diffusion.parquet` la génération d'images et de vidéos.

Les résultats enregistrés dans le notebook proviennent des deux fichiers Parquet locaux.

| Source | Mesures initiales | Écartées | Retenues |
|---|---:|---:|---:|
| `llm.parquet` | 1 138 | 300 | 838 |
| `diffusion.parquet` | 1 020 | 0 | 1 020 |
| **Total** | **2 158** | **300** | **1 858** |

Les 300 mesures écartées sont marquées instables par le benchmark (`is_stable = False`). La table de diffusion ne fournit pas cet indicateur. Les 1 858 mesures retenues couvrent 46 modèles, 7 tâches et deux types de GPU (H100 et B200).

Pour comparer des modèles, on fixe la tâche, les réglages et le type de GPU. **475 groupes sur 1 156** contiennent au moins deux modèles. Pour comparer le matériel, on dispose de **608 paires H100/B200** à modèle, tâche et réglages identiques. La longueur des réponses peut encore varier.

<details>
<summary>Régénérer les données après une modification du notebook ou des sources</summary>

Placer `llm.parquet` et `diffusion.parquet` dans `data/`. Depuis la racine du dépôt, avec Python 3.12, exécuter les commandes suivantes.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
jupyter nbconvert --to notebook --execute --inplace notebooks/01_ml_energy.ipynb
```

Le notebook régénère le JSON partagé et une copie CSV locale. Seul `data/processed/ml_energy.json` est versionné parmi les données de cette analyse. Les identifiants de configuration peuvent changer entre deux exports.

</details>

---

Université Claude Bernard Lyon 1 — Master 2 Data Science - 2026/2027.
