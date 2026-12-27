function frameRmseMm(f) {
  if (!f?.referencePositions || !f?.linkPositions) return 0;
  const hasWorld =
    f.linkPositions.length >= 6 &&
    Math.abs(f.linkPositions[0]) < 1e-6 &&
    Math.abs(f.linkPositions[1]) < 1e-6 &&
    Math.abs(f.linkPositions[2]) < 1e-6;
  const start = hasWorld ? 1 : 0;
  const n = f.linkPositions.length / 3;
  let sumSq = 0;
  for (let i = start; i < n; i++) {
    const dx = f.linkPositions[3 * i] - f.referencePositions[3 * i];
    const dy = f.linkPositions[3 * i + 1] - f.referencePositions[3 * i + 1];
    const dz = f.linkPositions[3 * i + 2] - f.referencePositions[3 * i + 2];
    sumSq += dx * dx + dy * dy + dz * dz;
  }
  return Math.sqrt(sumSq / Math.max(1, n - start)) * 1000;
}

function pelvisXY(f) {
  const hasWorld =
    f.linkPositions.length >= 6 &&
    Math.abs(f.linkPositions[0]) < 1e-6 &&
    Math.abs(f.linkPositions[1]) < 1e-6 &&
    Math.abs(f.linkPositions[2]) < 1e-6;
  const k = hasWorld ? 3 : 0;
  return [f.linkPositions[k], f.linkPositions[k + 1]];
}

function referenceXY(f) {
  if (!f.referencePositions) return pelvisXY(f);
  const hasWorld =
    f.referencePositions.length >= 6 &&
    Math.abs(f.referencePositions[0]) < 1e-6 &&
    Math.abs(f.referencePositions[1]) < 1e-6 &&
    Math.abs(f.referencePositions[2]) < 1e-6;
  const k = hasWorld ? 3 : 0;
  return [f.referencePositions[k], f.referencePositions[k + 1]];
}

export function mount(root) {
  const get = (selector) => root.querySelector(selector);
  const robots = root.querySelectorAll("input[name=robot]");
  const policyChoice = get("[data-course]");
  const catalog = JSON.parse(root.dataset.catalog);
  const ghost = get("[data-ghost]"),
    ghostToggle = get("[data-ghost-toggle]");
  const run = get("[data-run]");
  const play = get("[data-play]"),
    range = get("[data-timeline]");
  const status = get("[role=status]"),
    providerEl = get("[data-provider]"),
    bodyTitle = get("[data-body-title]");
  const errBg = get("[data-err-bg]"),
    errLine = get("[data-err-line]"),
    errDot = get("[data-err-dot]");
  const rmseOut = get("[data-rmse]"),
    speedOut = get("[data-speed]");
  const t = (en, zh) => (root.dataset.en === "true" ? en : zh);

  const library = get("[data-library-choice]");
  const source = get("[data-source]");
  const note = get("[data-reference-status]");
  let references = [];
  const local = new Map();
  const importer = get("[data-import]");
  importer.onchange = () => {
    const files = Array.from(importer.files);
    const clips = new Map();
    for (const file of files) {
      const [body, name] = file.webkitRelativePath.split("/").slice(-2);
      if (!["g1","h2","a3","sih2300"].includes(body) ||
          !/^LaFAN-[a-zA-Z0-9_-]+[.]f32$/.test(name)) continue;
      if (!clips.has(name)) clips.set(name, {dataset:"LaFAN", file:name, label:name.slice(6,-4), bodies:[]});
      clips.get(name).bodies.push(body);
      local.set(body + "/" + name, file);
    }
    importer.value = "";
    if (!clips.size) {
      note.textContent = t("Select a references folder containing LaFAN .f32 files.", "请选择包含 LaFAN .f32 文件的 references 目录。");
      return;
    }
    references = references.filter(row => row.dataset !== "LaFAN").concat([...clips.values()]);
    source.value = "LaFAN";
    chooseReference();
    changeSelection();
  };
  function chooseReference(reset = false) {
    const body = get("input[name=robot]:checked").value;
    const previous = library.value;
    const rows = references.filter(row => row.bodies?.includes(body));
    for (const option of source.options) {
      const count = rows.filter(row => row.dataset === option.value).length;
      option.disabled = !count;
      option.textContent = option.value + (count ? " · " + count : t(" · unavailable", " · 暂无"));
    }
    if (reset || !source.value || source.selectedOptions[0]?.disabled)
      source.value = Array.from(source.options).find(o => !o.disabled)?.value ?? "";
    source.disabled = !rows.length;
    const clips = rows.filter(row => row.dataset === source.value);
    library.replaceChildren(...clips.map(row => new Option(row.label, row.file)));
    if (clips.some(row => row.file === previous)) library.value = previous;
    library.disabled = library.hidden = !clips.length;
    note.textContent = clips.length ? "UMR · 50 Hz · " + body.toUpperCase()
      : t("No validated references for this body yet.", "该本体暂无已验证的参考动作。");
  }
  let canvas = get("canvas"),
    session,
    view,
    sim,
    frames = [],
    rmseSeries = [],
    speedSeries = [],
    measuredTrail = [],
    refTrail = [],
    index = 0,
    raf = 0;
  let split = true;
  let livePaused = false,
    drag = null,
    camAngle = "orbit";

  const loop = get("[data-loop]"), rate = get("[data-rate]");
  const policy = get("[data-policy]"),
    friction = get("[data-friction]"),
    pull = get("[data-pull]");
  const phase = (mode, text) => {
    root.dataset.mode = mode;
    get("[data-phase]").textContent = text;
  };
  const camButtons = root.querySelectorAll("[data-cam]");

  function updateTitle(id) {
    const names = {g1:"Unitree G1", h2:"Unitree H2", a3:"Agibot A3", sih2300:"SIH2300"};
    const entries = catalog.filter(item => item.robot === id);
    for (const option of policyChoice.options) {
      const item = entries.find(row => row.course[0] === option.value);
      option.textContent = option.value.toUpperCase() + " · " + option.dataset.label + " · " + item.iteration/1000 + "k";
    }
    const selected = entries.find(item => item.course[0] === policyChoice.value);
    bodyTitle.textContent = names[id] + " · " + policyChoice.value.toUpperCase() + " / " + selected.iteration/1000 + "k";
    return selected;
  }

  function appendSample(f) {
    const i = measuredTrail.length;
    rmseSeries.push(frameRmseMm(f));
    measuredTrail.push(pelvisXY(f));
    refTrail.push(referenceXY(f));
    const dt = i ? Math.max(0.02, f.time - frames[i - 1].time) : 1;
    speedSeries.push(i ? Math.hypot(
      measuredTrail[i][0] - measuredTrail[i - 1][0],
      measuredTrail[i][1] - measuredTrail[i - 1][1]
    ) / dt : 0);
  }

  function recomputeSeries() {
    rmseSeries = [];
    measuredTrail = [];
    refTrail = [];
    speedSeries = [];
    frames.forEach(appendSample);
  }

  function drawSparkline(curIdx) {
    if (!rmseSeries.length) return;
    const n = Math.max(2, rmseSeries.length);
    const maxErr = Math.max(60, ...rmseSeries) * 1.1;
    const pt = (i) => {
      const x = (i / (n - 1)) * 280;
      const y = 50 - (rmseSeries[Math.min(i, rmseSeries.length - 1)] / maxErr) * 44;
      return [x, y];
    };
    const pathTo = (last) => {
      const stride = Math.max(1, Math.ceil(last / 280));
      let path = "";
      for (let i = 0; ; i = Math.min(i + stride, last)) {
        const [x, y] = pt(i);
        path += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
        if (i === last) return path;
      }
    };
    const fullD = pathTo(rmseSeries.length - 1);
    const curD = curIdx === rmseSeries.length - 1 ? fullD : pathTo(curIdx);
    errBg.setAttribute("d", fullD);
    errLine.setAttribute("d", curD);
    const [cx, cy] = pt(curIdx);
    errDot.setAttribute("cx", cx.toFixed(1));
    errDot.setAttribute("cy", cy.toFixed(1));
    rmseOut.textContent = `${rmseSeries[curIdx].toFixed(1)} mm`;
    speedOut.textContent = `${(speedSeries[curIdx] || 0).toFixed(2)} m/s`;
  }

  function environment() {
    sim?.enablePolicy(policy.checked);
    sim?.setSurface(Number(friction.value));
    get("[data-mu]").textContent = Number(friction.value).toFixed(2) + "×";
  }
  policy.onchange = friction.oninput = () => {
    environment();
  };

  function syncGhostButtons(val) {
    ghost.checked = val;
    ghostToggle?.setAttribute("aria-pressed", String(val));
    if (view && frames.length) draw(index);
  }
  ghost.onchange = () => syncGhostButtons(ghost.checked);
  ghostToggle?.addEventListener("click", () => syncGhostButtons(!ghost.checked));

  camButtons.forEach((btn) => {
    btn.onclick = () => {
      camAngle = btn.dataset.cam;
      camButtons.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      view?.setPreset?.(camAngle);
      if (view && frames.length) draw(index);
    };
  });

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    play.textContent = t("Play", "播放");
  }

  function draw(i) {
    if (!frames.length || !view) return;
    index = Math.max(0, Math.min(frames.length - 1, i));
    range.value = index;
    view.setTrails?.(
      measuredTrail.slice(0, index + 2),
      ghost.checked ? refTrail : null
    );
    view.draw(frames[index], "chase", ghost.checked, split);
    const stamp = frames[index].time.toFixed(2) + " s";
    get("[data-clock]").textContent = get("[data-time]").textContent = stamp;
    drawSparkline(index);
  }

  const compare = get("[data-compare]");
  compare.onclick = () => {
    split = !split;
    compare.setAttribute("aria-pressed",String(split));
    syncGhostButtons(true);
    draw(index);
  };

  function toggle() {
    if (sim) {
      livePaused = !livePaused;
      play.textContent = livePaused ? t("Continue", "继续") : t("Pause", "暂停");
      return;
    }
    if (!frames.length) return;
    if (raf) {
      stop();
      return;
    }
    if (index >= frames.length - 1) index = 0;
    const start = performance.now() - index * 40;
    function animate(now) {
      draw(Math.max(0, Math.min(frames.length - 1, Math.floor((now - start) / 40))));
      if (index >= frames.length - 1) stop();
      else raf = requestAnimationFrame(animate);
    }
    play.textContent = t("Pause", "暂停");
    raf = requestAnimationFrame(animate);
  }

  function bindCanvas() {
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      drag = {
        x: e.clientX,
        y: e.clientY,
        link: sim ? view.pickLink(e.clientX, e.clientY) : null,
      };
    };
    canvas.onpointermove = (e) => {
      if (!drag) return;
      if (drag.link !== null) {
        const box = canvas.getBoundingClientRect(),
          dx = e.clientX - drag.x,
          dy = e.clientY - drag.y;
        pull.hidden = false;
        pull.style.left = drag.x - box.left + "px";
        pull.style.top = drag.y - box.top + "px";
        pull.style.width = Math.hypot(dx, dy) + "px";
        pull.style.transform = "rotate(" + Math.atan2(dy, dx) + "rad)";
        return;
      }
      view.orbit((drag.x - e.clientX) * 0.009, (e.clientY - drag.y) * 0.01);
      drag.x = e.clientX;
      drag.y = e.clientY;
      draw(index);
    };
    canvas.onpointerup = (e) => {
      if (drag?.link != null && sim) {
        const force = view.horizontalForce(e.clientX - drag.x, e.clientY - drag.y);
        sim.pushLink(drag.link, force);
        get("[data-force]").textContent = Math.round(Math.hypot(...force)) + " N";
      }
      drag = null;
      pull.hidden = true;
    };
    canvas.onpointercancel = () => {
      drag = null;
      pull.hidden = true;
    };
    canvas.onwheel = (e) => {
      e.preventDefault();
      view.zoomBy(Math.exp(Math.sign(e.deltaY) * 0.1));
      draw(index);
    };
  }

  async function open() {
    session?.abort();
    const controller = (session = new AbortController()),
      { signal } = controller;
    const id = get("input[name=robot]:checked").value;
    sim = null;
    drag = null;
    pull.hidden = true;
    phase("loading",t("Loading clip", "载入动作"));
    providerEl.textContent = "…";
    rate.textContent = "ONNX";
    const selected = updateTitle(id);
    root.dataset.robot = id;
    const clip = library.value;
    run.disabled = true;
    stop();
    frames = [];
    rmseOut.textContent = "— mm";
    speedOut.textContent = "— m/s";
    canvas.hidden = true;
    range.disabled = play.disabled = true;
    get("[data-time]").textContent = "0.00 s";
    if (!clip) {
      phase("idle", t("No reference", "暂无参考动作"));
      status.textContent = note.textContent;
      get("[data-clock]").textContent = "0.00 s";
      providerEl.textContent = "—";
      return;
    }
    status.textContent = t("Loading MuJoCo & 50 Hz policy…", "正在载入 MuJoCo 与 50 Hz 跟踪策略…");

    let course, trial;
    try {
      const { makeEye } = await import("../patrol/eye");
      const { loadCourse, startRun } = await import("../patrol/physics");
      const base = new URL(root.dataset.courses,location.href);
      const manifest = new URL(id + "/" + selected.course[0] + ".json",base);
      course = await loadCourse(manifest, signal, true);
      const cfg = course.cfg;
      if (cfg.body !== id || cfg.checkpoint !== selected.checkpoint_sha256 || cfg.iteration !== selected.iteration)
        throw Error("Checkpoint does not match selected robot and policy");
      signal.throwIfAborted();
      const key = id + "/" + clip;
      const response = local.get(key) ?? await fetch(new URL(key, new URL(root.dataset.library, location.href)), { signal, cache: "no-cache" });
      if (response instanceof Response && !response.ok) throw Error("Motion " + response.status);
      const data = new Float32Array(await response.arrayBuffer());
      signal.throwIfAborted();
      if (data.length % cfg.dim || data.length < cfg.dim * 12 || !data.every(Number.isFinite))
        throw Error("Invalid motion shape");
      const seconds = data.length / cfg.dim / 50;
      note.textContent = "UMR · 50 Hz · " + id.toUpperCase() + " · " +
        t("Reference ", "参考时长 ") + seconds.toFixed(2) + " s";
      // Fill the policy look-ahead without consuming the last 10 reference frames.
      const padded = new Float32Array(data.length + 10 * cfg.dim);
      padded.set(data);
      for (let offset = data.length; offset < padded.length; offset += cfg.dim)
        padded.set(data.subarray(-cfg.dim), offset);
      const duration = data.length / cfg.dim;
      const createTrial = () => startRun(course, [], null, true, padded);
      trial = createTrial();
      range.max = Math.ceil(duration / 2);
      view?.dispose();
      view = null;
      const fresh = canvas.cloneNode(false);
      canvas.replaceWith(fresh);
      canvas = fresh;
      const next = await makeEye(canvas, signal, cfg, true);
      if (signal.aborted) {
        next.dispose();
        return;
      }
      next.setPreset?.(camAngle);
      phase("live",t("Live · MuJoCo", "实时 · MuJoCo"));
      view = next;
      sim = trial;
      livePaused = false;
      bindCanvas();
      environment();
      canvas.hidden = false;
      play.disabled = false;
      providerEl.textContent = `MuJoCo · ${course.provider || "WebGPU"}`;
      run.hidden = true;
      get("[data-force]").textContent = "";
      frames = [sim.state()];
      recomputeSeries();
      range.disabled = true;

      draw(0);
      play.textContent = t("Pause", "暂停");
      status.textContent = t(
        "Live 200 Hz physics · Drag any link",
        "200 Hz 实时物理执行中 · 拖动机器人"
      );
      let sampled = performance.now(), samples = 0;
      let end = "time-limit",
        deadline = performance.now();
      for (let tick = 1; tick <= duration; ) {
        signal.throwIfAborted();
        if (livePaused || document.hidden) {
          await new Promise((resolve) => setTimeout(resolve, 30));
          sampled = deadline = performance.now();
          samples = 0;
          continue;
        }
        const state = await sim.step();
        signal.throwIfAborted();
        samples++;
        const now = performance.now();
        if (now - sampled >= 1000) {
          rate.textContent = (1000 * samples / (now - sampled)).toFixed(1) + " Hz";
          sampled = now;
          samples = 0;
        }
        if (tick % 2 === 0 || state.end) {
          frames.push(state);
          appendSample(state);

          draw(frames.length - 1);
        }
        if (state.end === "complete" && loop.checked) {
          // Reuse the loaded ONNX session, but reset the simulation and policy history.
          trial.setSurface(1);
          trial.dispose();
          trial = sim = null;
          trial = sim = createTrial();
          environment();
          get("[data-force]").textContent = "";
          frames = [sim.state()];
          recomputeSeries();
          tick = 1;
          deadline = performance.now();
          continue;
        }
        if (state.end) {
          end = state.end;
          break;
        }
        tick++;
        deadline = Math.max(performance.now() - 20, deadline + 20);
        await new Promise((resolve) =>
          setTimeout(resolve, Math.max(0, deadline - performance.now()))
        );
      }
      range.max = frames.length - 1;
      providerEl.textContent = t("Trial replay", "本次回放") + " · " + course.provider;
      phase("inspect", t("Live trial replay", "本次实时试跑回放"));
      sim = null;
      run.hidden = false;
      range.disabled = false;
      stop();
      status.textContent =
        t("On-device physics complete", "本机实时物理仿真完成") +
        " · " +
        id.toUpperCase() +
        " · " +
        (end === "complete"
          ? t("Completed", "平衡完成")
          : end === "fall"
            ? t("Lost balance", "失去平衡")
            : end);
    } catch (error) {
      if (!signal.aborted) {
        console.warn("Tracker 3D/live unavailable", error);
        sim = null;
        run.hidden = false;
        phase("error", t("Policy unavailable", "策略不可用"));
        providerEl.textContent = "—";
        status.textContent = t("Could not run policy · Retry", "策略运行失败 · 请重试") + " · " + error.message;
      }
    } finally {
      trial?.dispose();
      await course?.dispose();
      if (!signal.aborted) {
        run.disabled = false;
      }
    }
  }

  get("[data-reset]").onclick = () => open();

  get("[data-full]").onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await root.requestFullscreen?.();
  };

  function changeSelection() {
    environment();
    void open();
  }
  robots.forEach(input => input.onchange = () => {
    chooseReference();
    changeSelection();
  });
  source.onchange = () => { chooseReference(); changeSelection(); };
  policyChoice.onchange = library.onchange = changeSelection;
  run.onclick = () => open();
  range.oninput = () => {
    stop();
    draw(+range.value);
  };
  play.onclick = toggle;
  root.onkeydown = (e) => {
    if (e.code === "Space" && e.target === canvas) {
      e.preventDefault();
      toggle();
    }
  };
  window.addEventListener(
    "pagehide",
    () => {
      session?.abort();
      stop();
      view?.dispose();
    },
    { once: true }
  );

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) loop.checked = false;
  async function boot() {
    if (root.dataset.library) {
      try {
        const url = new URL(root.dataset.library, location.href);
        const response = await fetch(url);
        if (!response.ok) throw Error("Library " + response.status);
        references = (await response.json()).filter(row =>
          row.retargeter === "UMR" && Array.isArray(row.bodies) &&
          /^[a-zA-Z0-9_-]+[.]f32$/.test(row.file));
      } catch (error) {
        console.warn("Motion library unavailable", error);
      }
    }
    get("[data-import-label]").hidden = references.some(row => row.dataset === "LaFAN");
    chooseReference(true);
    changeSelection();
  }
  void boot();
}
