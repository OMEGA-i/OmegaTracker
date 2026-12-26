# Ω-Tracker

[Interactive demo](https://omega-i.github.io/OmegaTracker/) · [Report 06](https://omega-i.github.io/en/reports/omega-tracker/) · [中文报告](https://omega-i.github.io/zh/reports/omega-tracker/) · [Releases](https://github.com/OMEGA-i/OmegaTracker/releases)

Ω-Tracker is an unofficial reproduction of SuperMimic. Train a humanoid to track whole-body reference motion under gravity and contact. Compare a turn with its reference pose, then test how the policy handles a push or a slippery floor.

[![Ω-Tracker browser demo](pages/preview.png)](https://omega-i.github.io/OmegaTracker/)

## OMEGA software stack

SeMoCo and [Ω-Steer](https://github.com/OMEGA-i/OmegaSteer) generate whole-body motion from different inputs. SeMoCo uses semantic descriptions, while Ω-Steer follows live velocity commands. [Ω-Tracker](https://github.com/OMEGA-i/OmegaTracker) tracks motion references under physical constraints. [Ω-Playground](https://github.com/OMEGA-i/OmegaPlayground) simulates the interaction and records the resulting observations.

## Try it

Choose **Step & turn** or **Walk & stop**. Select **Run tracker** to start local physics and pull a body link to apply a disturbance. Recorded motion is available without WebGPU.

[Training and evaluation](GUIDE.md) · [中文指南](GUIDE.zh-CN.md) · [Course checkpoints](https://github.com/OMEGA-i/OmegaTracker/releases/tag/courses-20261107)

## Build the browser demo

Use Node.js 24 in [pages](pages). Clone [Ω-Playground](https://github.com/OMEGA-i/OmegaPlayground) beside this repository or set PLAYGROUND_PAGES to its pages directory. The build imports the shared renderer and physics runtime. CI pins the Ω-Playground revision. Live models load from the Ω-Playground Pages site.

```sh
cd pages
npm ci
npm run build
npm run preview
```
