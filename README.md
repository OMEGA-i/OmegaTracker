# SuperMimicKit

[Interactive demo](https://omega-i.github.io/SuperMimicKit/) · [Report 06](https://omega-i.github.io/en/reports/supermimickit/) · [中文报告](https://omega-i.github.io/zh/reports/supermimickit/) · [Releases](https://github.com/OMEGA-i/SuperMimicKit/releases)

Train a humanoid to track whole-body reference motion under gravity and contact. Compare a turn with its reference pose, then test how the policy handles a push or a slippery floor.

[![SuperMimicKit browser demo](pages/preview.png)](https://omega-i.github.io/SuperMimicKit/)

## Try it

Choose **Step & turn** or **Walk & stop**. Select **Run tracker** to start local physics and pull a body link to apply a disturbance. Recorded motion is available without WebGPU.

[Training and evaluation](GUIDE.md) · [中文指南](GUIDE.zh-CN.md) · [Course checkpoints](https://github.com/OMEGA-i/SuperMimicKit/releases/tag/courses-20261107)

## Build the browser demo

Use Node.js 24 in [pages](pages). Clone [OmegaPlayground](https://github.com/OMEGA-i/OmegaPlayground) beside this repository or set PLAYGROUND_PAGES to its pages directory. The build imports the shared renderer and physics runtime. CI pins the OmegaPlayground revision. Live models load from the OmegaPlayground Pages site.

```sh
cd pages
npm ci
npm run build
npm run preview
```
