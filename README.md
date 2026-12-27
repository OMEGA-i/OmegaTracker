# Ω-Tracker

[Interactive demo](https://omega-i.github.io/OmegaTracker/) · [Report 06](https://omega-i.github.io/en/reports/omega-tracker/) · [中文报告](https://omega-i.github.io/zh/reports/omega-tracker/) · [Releases](https://github.com/OMEGA-i/OmegaTracker/releases)

Ω-Tracker is an unofficial reproduction of SuperMimic. Train a humanoid to track whole-body reference motion under gravity and contact. Compare a tracked motion with its reference pose, then test how the policy responds to dragging a link or changing surface friction.

[![Ω-Tracker browser demo](pages/preview.png)](https://omega-i.github.io/OmegaTracker/)

## OMEGA software stack

SeMoCo and [Ω-Steer](https://github.com/OMEGA-i/OmegaSteer) generate whole-body motion from different inputs. SeMoCo uses semantic descriptions, while Ω-Steer follows live velocity commands. [Ω-Tracker](https://github.com/OMEGA-i/OmegaTracker) tracks motion references under physical constraints. [Ω-Playground](https://github.com/OMEGA-i/OmegaPlayground) simulates the interaction and records the resulting observations.

## Try it

Choose G1, H2, A3 or SIH2300. Each has four validation-selected checkpoints. A trains on LaFAN, B on BONES-SEED, C transfers from LaFAN to BONES-SEED and D reverses the order. The selector shows the actual saved iteration. Switching policies restarts the same reference.

Under **Motion reference**, select a BONES-SEED robot sequence. For LaFAN, use **Open local LaFAN folder** and select your exported `references` directory. The browser reads those files locally. Only references retargeted for the selected body are available. A 50 Hz ONNX policy tracks the sequence in MuJoCo with WebGPU or CPU/WASM. Compare poses side by side or overlay the reference, then drag a link to apply a disturbance. Turn off **Loop sequence** to scrub the completed trial.

[Training and evaluation](GUIDE.md) · [中文指南](GUIDE.zh-CN.md) · [Course checkpoints](https://github.com/OMEGA-i/OmegaTracker/releases/tag/courses-20261107)

## Build the browser demo

Use Node.js 24 in [pages](pages). Clone [Ω-Playground](https://github.com/OMEGA-i/OmegaPlayground) beside this repository or set PLAYGROUND_PAGES to its pages directory. The build imports the shared renderer and physics runtime. The Pages workflow exports the 16 matching ONNX actors from the checksummed course archives. It downloads the selected policy on demand in the browser. No local GPU is needed for export.

From the repository root with Git LFS and Python 3.13 available in an isolated environment, set `CACHE` to an external download directory and run

```sh
git lfs pull
python -m pip install torch==2.9.1 --index-url https://download.pytorch.org/whl/cpu
python -m pip install numpy scipy mujoco==3.6.0 onnx onnxscript trimesh
npm --prefix pages ci
npm --prefix pages run build
bash pages/tools/tracker/stage_courses.sh "$CACHE"
npm --prefix pages run preview -- --host 127.0.0.1
```

Training data includes [Motion Data by Bones Studio](https://bones.studio/). Use of the underlying dataset is subject to the [BONES Motion Capture Dataset License Agreement](https://huggingface.co/datasets/bones-studio/seed/blob/main/LICENSE.md).

### Local motion tests

After staging the courses, export authorized 50 Hz UMR results from `$INPUT/{umr,lafan_umr}/<body>/<clip>/motion/`. Use `umr` for BONES-SEED and `lafan_umr` for LaFAN. Each directory must contain `motion.npz` and `metadata.json` from the Tracker converter.

```sh
python pages/tools/tracker/export_references.py "$INPUT" pages/dist/courses pages/dist/references
```

The demo needs a reference library. Without one, tracking stays idle. Keep the original datasets and [LaFAN](https://github.com/ubisoft/ubisoft-laforge-animation-dataset) derivatives local. The player uses the full exported sequence and pads the policy look-ahead with its last pose. A fall can end the trial early.
