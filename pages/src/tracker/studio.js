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
  const video = get("video"),
    body = get("omega-model-switch");
  const ghost = get("[data-ghost]"),
    ghostToggle = get("[data-ghost-toggle]");
  const run = get("[data-run]"),
    inspect = get("[data-inspect]");
  const push = get("[data-push]"),
    play = get("[data-play]"),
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
  let livePaused = false,
    drag = null,
    motion = "turn",
    camAngle = "orbit";

  const policy = get("[data-policy]"),
    friction = get("[data-friction]"),
    pull = get("[data-pull]");
  const phase = (mode, text) => {
    root.dataset.mode = mode;
    get("[data-phase]").textContent = text;
  };
  const scenarios = root.querySelectorAll("[data-experiment]");
  const camButtons = root.querySelectorAll("[data-cam]");
  let experiment = null;

  function updateTitle(id) {
    bodyTitle.textContent =
      id === "a3" ? "Agibot A3 · LAFAN a15k" : "Unitree G1 · LAFAN a45k";
  }

  function recomputeSeries() {
    rmseSeries = frames.map(frameRmseMm);
    measuredTrail = frames.map(pelvisXY);
    refTrail = frames.map(referenceXY);
    speedSeries = frames.map((f, i) => {
      if (i === 0) return 0;
      const dt = Math.max(0.02, f.time - frames[i - 1].time);
      return (
        Math.hypot(
          measuredTrail[i][0] - measuredTrail[i - 1][0],
          measuredTrail[i][1] - measuredTrail[i - 1][1]
        ) / dt
      );
    });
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
    const fullD = rmseSeries
      .map((_, i) => {
        const [x, y] = pt(i);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");
    const curD = rmseSeries
      .slice(0, curIdx + 1)
      .map((_, i) => {
        const [x, y] = pt(i);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");
    errBg.setAttribute("d", fullD);
    errLine.setAttribute("d", curD);
    const [cx, cy] = pt(curIdx);
    errDot.setAttribute("cx", cx.toFixed(1));
    errDot.setAttribute("cy", cy.toFixed(1));
    rmseOut.textContent = `${rmseSeries[curIdx].toFixed(1)} mm`;
    speedOut.textContent = `${(speedSeries[curIdx] || 0).toFixed(2)} m/s`;
  }

  function environment() {
    scenarios.forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.experiment === experiment))
    );
    sim?.enablePolicy(policy.checked);
    sim?.setSurface(Number(friction.value));
    get("[data-mu]").textContent = Number(friction.value).toFixed(2) + "×";
  }
  policy.onchange = friction.oninput = () => {
    experiment = null;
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
    view.draw(frames[index], "chase", ghost.checked);
    const stamp = frames[index].time.toFixed(2) + " s";
    get("[data-clock]").textContent = get("[data-time]").textContent = stamp;
    drawSparkline(index);
  }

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

  function fallbackToVideo() {
    const id = body.value;
    updateTitle(id);
    canvas.hidden = true;
    video.hidden = false;
    video.src =
      "/OmegaTracker/tracking/" +
      id +
      "-" +
      motion +
      (matchMedia("(max-width:720px)").matches ? "-720" : "") +
      ".mp4";
    providerEl.textContent = t("Recorded Video", "视频回放");
    phase("recorded", t("Recorded 50 Hz trial", "预录 50 Hz 物理轨迹"));
    status.textContent =
      t("Recorded physics playback", "预录物理回放") +
      " · " +
      id.toUpperCase();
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

  async function open(live) {
    session?.abort();
    const controller = (session = new AbortController()),
      { signal } = controller;
    const id = body.value,
      name = motion;
    updateTitle(id);
    run.disabled = true;
    if (inspect) inspect.disabled = true;
    stop();
    video.pause();
    status.textContent = live
      ? t("Loading MuJoCo & 50 Hz RL policy…", "正在载入 MuJoCo 与 50 Hz 跟踪策略…")
      : t("Loading 3D motion trajectory…", "正在载入三维跟踪轨迹…");

    let course, trial;
    try {
      const { makeEye } = await import("../patrol/eye");
      let cfg, result;
      if (live) {
        const [{ loadCourse, startRun }, { routes }] = await Promise.all([
          import("../patrol/physics"),
          import("./trial"),
        ]);
        course = await loadCourse(root.dataset[id], signal);
        cfg = course.cfg;
        trial = startRun(course, routes[name], null, true);
      } else {
        [cfg, result] = await Promise.all(
          [id, id + "-" + name].map(async (file) => {
            const response = await fetch("/OmegaTracker/tracking/" + file + ".json", {
              signal,
            });
            if (!response.ok) throw Error(String(response.status));
            return response.json();
          })
        );
      }
      signal.throwIfAborted();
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
      phase(
        live ? "live" : "inspect",
        live
          ? t("Live 200 Hz MuJoCo", "实时 200 Hz 物理仿真")
          : t("Recorded 50 Hz trial", "预录 50 Hz 物理轨迹")
      );
      view = next;
      sim = trial;
      livePaused = false;
      bindCanvas();
      environment();
      canvas.hidden = false;
      video.hidden = true;

      if (!live) {
        providerEl.textContent = "MuJoCo · 3D Replay";
        push.hidden = true;
        if (inspect) inspect.hidden = true;
        run.hidden = false;
        get("[data-force]").textContent = "";
        frames = result.frames;
        recomputeSeries();
        range.disabled = false;
        range.max = frames.length - 1;
        draw(0);
        status.textContent =
          t("3D physics replay · Drag to orbit", "三维物理轨迹回放 · 可拖动旋转视角") +
          " · " +
          id.toUpperCase();
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) toggle();
        return;
      }

      providerEl.textContent = `MuJoCo · ${course.provider || "WebGPU"}`;
      run.hidden = true;
      if (inspect) inspect.hidden = false;
      push.hidden = false;
      get("[data-force]").textContent = "";
      frames = [sim.state()];
      recomputeSeries();
      range.disabled = true;
      range.max = 0;
      draw(0);
      play.textContent = t("Pause", "暂停");
      status.textContent = t(
        "Live 200 Hz physics · Drag any link or press 80 N push",
        "200 Hz 实时物理执行中 · 拖动机器人或点击施加 80 N 推力"
      );
      push.onclick = () => {
        const link = cfg.bodyNames.indexOf(id === "g1" ? "pelvis" : "pelvis_link");
        sim.pushLink(Math.max(1, link), [0, 80, 0]);
        get("[data-force]").textContent = "80 N";
      };

      let end = "time-limit",
        deadline = performance.now();
      for (let tick = 1; tick <= 400; ) {
        signal.throwIfAborted();
        if (livePaused) {
          await new Promise((resolve) => setTimeout(resolve, 30));
          deadline = performance.now();
          continue;
        }
        if (tick === 50 && experiment === "balance") push.onclick();
        const state = await sim.step();
        signal.throwIfAborted();
        if (tick % 2 === 0 || state.end) {
          frames.push(state);
          recomputeSeries();
          range.max = frames.length - 1;
          draw(frames.length - 1);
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
      phase("inspect", t("Live trial replay", "本次实时试跑回放"));
      sim = null;
      push.hidden = true;
      run.hidden = false;
      range.disabled = false;
      stop();
      status.textContent =
        t("On-device physics complete", "本机实时物理仿真完成") +
        " · " +
        id.toUpperCase() +
        " · " +
        (end === "returned"
          ? t("Completed", "平衡完成")
          : end === "fall"
            ? t("Lost balance", "失去平衡")
            : end);
    } catch (error) {
      if (!signal.aborted) {
        console.warn("Tracker 3D/live unavailable", error);
        fallbackToVideo();
      }
    } finally {
      trial?.dispose();
      await course?.dispose();
      if (!signal.aborted) {
        run.disabled = !root.dataset[id];
        if (inspect) inspect.disabled = false;
        scenarios.forEach((b) => (b.disabled = run.disabled));
      }
    }
  }

  get("[data-reset]").onclick = () => {
    const live = Boolean(sim) || Boolean(experiment);
    if (!live && frames.length && view) {
      stop();
      camAngle = "orbit";
      camButtons.forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.cam === "orbit"))
      );
      view.setPreset?.("orbit");
      draw(0);
    } else {
      void open(live);
    }
  };

  scenarios.forEach((button) => {
    button.onclick = () => {
      experiment = button.dataset.experiment;
      policy.checked = experiment !== "passive";
      friction.value = experiment === "ice" ? ".15" : "1";
      environment();
      void open(true);
    };
  });

  get("[data-full]").onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await root.requestFullscreen?.();
  };

  function changeSelection() {
    const live = Boolean(sim);
    experiment = null;
    environment();
    void open(live);
  }
  body.onchange = changeSelection;
  root.querySelectorAll("[data-motion]").forEach((button) => {
    button.onclick = () => {
      if (motion === button.dataset.motion) return;
      motion = button.dataset.motion;
      root
        .querySelectorAll("[data-motion]")
        .forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
      changeSelection();
    };
  });

  run.onclick = () => open(true);
  if (inspect) inspect.onclick = () => {
    experiment = null;
    environment();
    void open(false);
  };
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

  // Boot directly into interactive 3D Dark Motion Studio!
  void open(false);
}
