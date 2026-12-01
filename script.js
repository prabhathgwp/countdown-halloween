(() => {
  "use strict";

  /* Fixed-date holiday: October 31 */
  const HOLIDAY_MONTH = 9;
  const HOLIDAY_DAY = 31;

  const FUN_FACTS = [
    "Halloween traces its roots to Samhain, an ancient Celtic harvest festival marking the end of summer.",
    "Before pumpkins became iconic in North America, lanterns were originally carved from turnips and beets.",
    "A single colony of bats can fly out into the October dusk at speeds up to 60 miles per hour.",
    "The world's heaviest pumpkin ever weighed tipped the scales at over 2,700 pounds.",
    "Black and orange became Halloween's signature colors for autumn harvest and the lengthening winter night.",
    "The word 'Halloween' is a contraction of All Hallows' Eve — the night before All Saints' Day.",
    "Tap anywhere in the haunted mist to summon a flurry of bats and glowing pumpkin embers."
  ];

  const canvas = document.getElementById("bg-canvas");
  const ctx = canvas.getContext("2d");
  const targetDateLabel = document.getElementById("target-date-label");
  const milestoneBadge = document.getElementById("milestone-badge");
  const finalPulseEl = document.getElementById("final-pulse");
  const progressFill = document.getElementById("progress-fill");
  const progressPercent = document.getElementById("progress-percent");
  const progressLabel = document.getElementById("progress-label");
  const factEl = document.getElementById("fact-text");
  const celebrationEl = document.getElementById("celebration");
  const stageEl = document.getElementById("stage");
  const soundBtn = document.getElementById("sound-btn");
  const shareBtn = document.getElementById("share-btn");
  const fullscreenBtn = document.getElementById("fullscreen-btn");
  const toastEl = document.getElementById("toast");

  const digitContainers = {
    days: document.getElementById("days-digits"),
    hours: document.getElementById("hours-digits"),
    minutes: document.getElementById("minutes-digits"),
    seconds: document.getElementById("seconds-digits")
  };

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const params = new URLSearchParams(window.location.search);
  const testSeconds = parseInt(params.get("test"), 10);
  const isTestMode = Number.isFinite(testSeconds) && testSeconds > 0;
  const testTargetMs = isTestMode ? Date.now() + testSeconds * 1000 : null;
  const testStartMs = isTestMode ? Date.now() : null;
  let celebrationTriggered = false;

  function getTargetInfo(now) {
    if (isTestMode) {
      return {
        isCelebration: testTargetMs - now.getTime() <= 0,
        target: new Date(testTargetMs),
        prev: new Date(testStartMs),
        year: now.getFullYear()
      };
    }
    const year = now.getFullYear();
    const start = new Date(year, HOLIDAY_MONTH, HOLIDAY_DAY, 0, 0, 0, 0);
    const end = new Date(year, HOLIDAY_MONTH, HOLIDAY_DAY + 1, 0, 0, 0, 0);
    if (now >= start && now < end) {
      return { isCelebration: true, target: start, prev: new Date(year - 1, HOLIDAY_MONTH, HOLIDAY_DAY), year };
    }
    const targetYear = now >= end ? year + 1 : year;
    return {
      isCelebration: false,
      target: new Date(targetYear, HOLIDAY_MONTH, HOLIDAY_DAY, 0, 0, 0, 0),
      prev: new Date(targetYear - 1, HOLIDAY_MONTH, HOLIDAY_DAY, 0, 0, 0, 0),
      year: targetYear
    };
  }

  const prevStrings = { days: "", hours: "", minutes: "", seconds: "" };
  function renderDigits(unit, valueStr) {
    const container = digitContainers[unit];
    const prev = prevStrings[unit];
    if (prev === valueStr) return;

    if (container.children.length !== valueStr.length) {
      container.innerHTML = "";
      for (let i = 0; i < valueStr.length; i++) {
        const slot = document.createElement("span");
        slot.className = "digit-slot";
        const ch = document.createElement("span");
        ch.className = "digit-char active";
        ch.textContent = valueStr[i];
        slot.appendChild(ch);
        container.appendChild(slot);
      }
      prevStrings[unit] = valueStr;
      return;
    }

    for (let i = 0; i < valueStr.length; i++) {
      if (prev[i] === valueStr[i]) continue;
      const slot = container.children[i];
      if (prefersReducedMotion) { slot.firstChild.textContent = valueStr[i]; continue; }
      slot.querySelectorAll(".digit-char").forEach((el) => {
        el.classList.remove("active", "enter");
        el.classList.add("exit");
        setTimeout(() => el.remove(), 360);
      });
      const nextEl = document.createElement("span");
      nextEl.className = "digit-char enter";
      nextEl.textContent = valueStr[i];
      slot.appendChild(nextEl);
      void nextEl.offsetHeight;
      nextEl.classList.remove("enter");
      nextEl.classList.add("active");
    }
    prevStrings[unit] = valueStr;
  }

  /* Web Audio: Eerie Minor Organ / Spooky Chime */
  let audioCtx = null;
  let soundEnabled = false;
  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function playSpookyNote(freq, dur = 0.7, delay = 0, vol = 0.05) {
    if (!soundEnabled || !audioCtx) return;
    const t = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = "sawtooth";
    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(900, t);

    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.04);
  }

  function playEerieChord() {
    // D minor diminished hint
    playSpookyNote(293.66, 0.75, 0, 0.04);
    playSpookyNote(349.23, 0.7, 0.07, 0.035);
    playSpookyNote(415.3, 0.65, 0.14, 0.03);
  }

  /* Flying Bats & Glowing Embers Canvas */
  let w = 0, h = 0, dpr = 1;
  const mouse = { x: -9999, y: -9999, active: false };
  const bats = [];
  const embers = [];
  const bursts = [];

  function resize() {
    w = window.innerWidth;
    h = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawBat(x, y, size, flap, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#08030c";
    ctx.strokeStyle = "rgba(255, 130, 40, 0.35)";
    ctx.lineWidth = 0.8;
    const wingY = Math.sin(flap) * size * 0.55;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.18);
    ctx.quadraticCurveTo(-size * 0.6, -size * 0.8 + wingY, -size * 1.15, wingY);
    ctx.quadraticCurveTo(-size * 0.5, size * 0.12, 0, size * 0.28);
    ctx.quadraticCurveTo(size * 0.5, size * 0.12, size * 1.15, wingY);
    ctx.quadraticCurveTo(size * 0.6, -size * 0.8 + wingY, 0, -size * 0.18);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function initSceneParticles() {
    bats.length = 0;
    embers.length = 0;
    const batCount = prefersReducedMotion ? 5 : 14;
    for (let i = 0; i < batCount; i++) {
      bats.push({
        x: Math.random() * w,
        y: Math.random() * (h * 0.72),
        vx: (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 1.4),
        vy: (Math.random() - 0.5) * 0.4,
        size: 8 + Math.random() * 9,
        flap: Math.random() * Math.PI * 2,
        flapSpeed: 0.16 + Math.random() * 0.12
      });
    }
    const emberCount = prefersReducedMotion ? 16 : 48;
    for (let i = 0; i < emberCount; i++) {
      embers.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1.2 + Math.random() * 2.5,
        vy: 0.35 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        color: Math.random() < 0.7 ? "#ff7c24" : "#b574ff"
      });
    }
  }

  function spawnSpookyBurst(x, y, count = 24) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = 2 + Math.random() * 4.8;
      bursts.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 0.8,
        size: 4 + Math.random() * 7,
        isBat: i % 4 === 0,
        flap: Math.random() * Math.PI * 2,
        life: 1,
        decay: 0.015 + Math.random() * 0.014,
        color: i % 2 === 0 ? "#ff6b1a" : "#b97aff"
      });
    }
  }

  let frame = 0;
  function animate() {
    frame++;
    ctx.clearRect(0, 0, w, h);

    // Rising Embers
    for (let i = 0; i < embers.length; i++) {
      const e = embers[i];
      if (!prefersReducedMotion) {
        e.y -= e.vy;
        e.x += Math.sin(frame * 0.02 + e.phase) * 0.55;
        if (mouse.active) {
          const dx = e.x - mouse.x;
          const dy = e.y - mouse.y;
          const d = Math.hypot(dx, dy);
          if (d < 135 && d > 1) {
            e.x += (dx / d) * (1 - d / 135) * 2.5;
            e.y += (dy / d) * (1 - d / 135) * 2.5;
          }
        }
        if (e.y < -12) { e.y = h + 12; e.x = Math.random() * w; }
      }
      ctx.globalAlpha = 0.55 + Math.sin(frame * 0.05 + e.phase) * 0.3;
      ctx.fillStyle = e.color;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Flying Bats
    for (let i = 0; i < bats.length; i++) {
      const b = bats[i];
      if (!prefersReducedMotion) {
        b.x += b.vx;
        b.y += b.vy + Math.sin(frame * 0.03 + i) * 0.4;
        b.flap += b.flapSpeed;
        if (mouse.active) {
          const dx = b.x - mouse.x;
          const dy = b.y - mouse.y;
          const d = Math.hypot(dx, dy);
          if (d < 150 && d > 1) {
            b.x += (dx / d) * 3.2;
            b.y += (dy / d) * 3.2;
          }
        }
        if (b.x > w + 30) b.x = -25;
        if (b.x < -30) b.x = w + 25;
        if (b.y < 20) b.y = 20;
        if (b.y > h * 0.78) b.y = h * 0.78;
      }
      drawBat(b.x, b.y, b.size, b.flap, 0.85);
    }

    // Click Bursts
    for (let i = bursts.length - 1; i >= 0; i--) {
      const p = bursts[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.03;
      p.flap += 0.25;
      p.life -= p.decay;
      if (p.life <= 0) { bursts.splice(i, 1); continue; }
      if (p.isBat) {
        drawBat(p.x, p.y, p.size * 1.1, p.flap, p.life);
      } else {
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    if (celebrationTriggered && !prefersReducedMotion && frame % 38 === 0) {
      spawnSpookyBurst(w * (0.2 + Math.random() * 0.6), h * (0.2 + Math.random() * 0.45), 24);
    }

    requestAnimationFrame(animate);
  }

  let factIdx = 0;
  factEl.textContent = FUN_FACTS[0];
  setInterval(() => {
    factIdx = (factIdx + 1) % FUN_FACTS.length;
    factEl.classList.add("fading");
    setTimeout(() => {
      factEl.textContent = FUN_FACTS[factIdx];
      factEl.classList.remove("fading");
    }, prefersReducedMotion ? 0 : 300);
  }, 6000);

  let lastFinalSec = null;
  function tick() {
    const now = new Date();
    const info = getTargetInfo(now);

    if (info.isCelebration) {
      if (!celebrationTriggered) {
        celebrationTriggered = true;
        document.body.classList.remove("final-ten");
        celebrationEl.hidden = false;
        stageEl.style.opacity = "0.14";
        progressFill.style.width = "100%";
        progressPercent.textContent = "100%";
        [293.66, 329.63, 349.23, 440, 587.33].forEach((f, i) => playSpookyNote(f, 0.9, i * 0.14, 0.055));
        if (!prefersReducedMotion) spawnSpookyBurst(w * 0.5, h * 0.44, 48);
      }
      return;
    }

    if (celebrationTriggered) {
      celebrationTriggered = false;
      celebrationEl.hidden = true;
      stageEl.style.opacity = "1";
    }

    targetDateLabel.textContent = isTestMode
      ? `Test Mode (${testSeconds}s Preview)`
      : `October 31, ${info.year}`;

    const diffMs = Math.max(0, info.target.getTime() - now.getTime());
    const totalSec = Math.ceil(diffMs / 1000);
    const days = Math.floor(diffMs / 86400000);
    const hours = Math.floor((diffMs / 3600000) % 24);
    const minutes = Math.floor((diffMs / 60000) % 60);
    const seconds = Math.floor((diffMs / 1000) % 60);

    const p2 = (n) => String(n).padStart(2, "0");
    renderDigits("days", days >= 100 ? String(days) : p2(days));
    renderDigits("hours", p2(hours));
    renderDigits("minutes", p2(minutes));
    renderDigits("seconds", p2(seconds));

    const span = Math.max(1, info.target.getTime() - info.prev.getTime());
    const pct = Math.min(100, Math.max(0, ((now.getTime() - info.prev.getTime()) / span) * 100));
    progressFill.style.width = `${pct.toFixed(2)}%`;
    progressPercent.textContent = `${pct.toFixed(1)}%`;
    progressLabel.textContent = isTestMode ? "Haunted preview" : `Gathering toward Halloween ${info.year}`;

    if (totalSec <= 10 && totalSec > 0) {
      milestoneBadge.textContent = "Final 10 Seconds Until Midnight!";
      milestoneBadge.hidden = false;
      document.body.classList.add("final-ten");
      if (lastFinalSec !== totalSec) {
        lastFinalSec = totalSec;
        finalPulseEl.textContent = String(totalSec);
        finalPulseEl.classList.remove("pop");
        void finalPulseEl.offsetWidth;
        finalPulseEl.classList.add("pop");
        playSpookyNote(220 + (10 - totalSec) * 28, 0.35, 0, 0.05);
      }
    } else {
      document.body.classList.remove("final-ten");
      lastFinalSec = null;
      if ([100, 50, 10, 1].includes(days)) {
        milestoneBadge.textContent = days === 1 ? "1 Night Left — Beware!" : `${days} Days Until Halloween`;
        milestoneBadge.hidden = false;
      } else {
        milestoneBadge.hidden = true;
      }
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2200);
  }

  soundBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    soundEnabled = !soundEnabled;
    soundBtn.setAttribute("aria-pressed", String(soundEnabled));
    soundBtn.title = soundEnabled ? "Sound: On" : "Sound: Off";
    if (soundEnabled) { ensureAudio(); playEerieChord(); showToast("Spooky chimes enabled"); }
    else showToast("Sound muted");
  });

  shareBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    try { await navigator.clipboard.writeText(window.location.href); showToast("Halloween link copied!"); }
    catch { showToast("Copy URL from address bar"); }
  });

  fullscreenBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  });
  document.addEventListener("fullscreenchange", () => document.body.classList.toggle("is-fullscreen", Boolean(document.fullscreenElement)));

  window.addEventListener("pointermove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true; });
  window.addEventListener("pointerleave", () => { mouse.active = false; });
  window.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".controls")) return;
    spawnSpookyBurst(e.clientX, e.clientY, 24);
    if (soundEnabled) { ensureAudio(); playEerieChord(); }
  });
  window.addEventListener("resize", () => { resize(); initSceneParticles(); });

  resize();
  initSceneParticles();
  animate();
  tick();
  setInterval(tick, 200);
})();
