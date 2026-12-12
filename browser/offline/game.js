(() => {
  const BEST_KEY = "lumen.offline.best.v1";
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const scoreEl = document.getElementById("scoreVal");
  const bestEl = document.getElementById("bestVal");

  const W = canvas.width;
  const H = canvas.height;
  const GROUND_H = 26;
  const RESTART_COOLDOWN_MS = 700;

  const bodies = {
    happy: new Image(),
    surprised: new Image(),
    sad: new Image(),
    celebrating: new Image(),
  };
  bodies.happy.src = "../assets/mascot/layers/bodies/body_happy_512.png";
  bodies.surprised.src = "../assets/mascot/layers/bodies/body_surprised_512.png";
  bodies.sad.src = "../assets/mascot/layers/bodies/body_sad_512.png";
  bodies.celebrating.src = "../assets/mascot/layers/bodies/body_celebrating_512.png";

  const wingsImg = new Image();
  wingsImg.src = "../assets/mascot/layers/wings/wings_512.png";

  let best = 0;
  try {
    best = Number(localStorage.getItem(BEST_KEY) || "0") || 0;
  } catch (_) {}
  if (bestEl) bestEl.textContent = String(best);

  const stars = Array.from({ length: 48 }, () => ({
    x: Math.random() * W,
    y: Math.random() * (H * 0.62),
    r: 0.7 + Math.random() * 1.4,
    phase: Math.random() * Math.PI * 2,
  }));

  const ambientMotes = Array.from({ length: 14 }, () => ({
    x: Math.random() * W,
    y: 40 + Math.random() * (H - 100),
    vx: 0.25 + Math.random() * 0.35,
    phase: Math.random() * Math.PI * 2,
    r: 1.5 + Math.random() * 1.5,
  }));

  // Deterministic pine tree heights for parallax forest
  const pines = Array.from({ length: 26 }, (_, i) => ({
    x: i * 42,
    h: 36 + ((i * 29) % 34),
    w: 26 + ((i * 13) % 12),
  }));

  let state = "ready"; // ready | playing | over
  let score = 0;
  let newBest = false;
  let gameOverAt = 0;
  let frame = 0;
  let speed = 3.2;
  let scrollFar = 0;
  let scrollNear = 0;
  let wingPhase = 0;

  const player = {
    x: 140,
    y: H * 0.45,
    vy: 0,
    r: 17,
  };

  let obstacles = [];
  let sparks = [];
  let particles = [];
  let popups = [];

  function resetGame() {
    player.y = H * 0.45;
    player.vy = 0;
    obstacles = [];
    sparks = [];
    particles = [];
    popups = [];
    score = 0;
    newBest = false;
    speed = 3.2;
    frame = 0;
    if (scoreEl) scoreEl.textContent = "0";
  }

  function flap() {
    if (state === "ready") {
      state = "playing";
      player.vy = -6.2;
      spawnTrail(4);
      return;
    }
    if (state === "over") {
      if (performance.now() - gameOverAt < RESTART_COOLDOWN_MS) {
        return;
      }
      resetGame();
      state = "playing";
      player.vy = -6.2;
      spawnTrail(4);
      return;
    }
    player.vy = -6.0;
    spawnTrail(3);
  }

  function spawnTrail(count) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x: player.x - 18 + (Math.random() * 8 - 4),
        y: player.y + 8 + (Math.random() * 10 - 5),
        vx: -1.4 - Math.random() * 1.2,
        vy: Math.random() * 1.2 - 0.6,
        life: 1,
        decay: 0.035 + Math.random() * 0.02,
        r: 2 + Math.random() * 2.2,
      });
    }
  }

  function spawnSparkBurst(x, y) {
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI * 2 * i) / 10 + Math.random() * 0.3;
      const spd = 1.4 + Math.random() * 2.2;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 1,
        decay: 0.04,
        r: 2.4 + Math.random() * 2,
      });
    }
    popups.push({ x, y: y - 10, text: "+10", life: 1 });
  }

  function spawnObstacle() {
    const gap = Math.max(118, 150 - Math.min(28, Math.floor(score / 45)));
    const topH = 44 + Math.random() * (H - gap - GROUND_H - 88);
    const obX = W + 40;
    obstacles.push({
      x: obX,
      w: 40,
      topH,
      bottomY: topH + gap,
      passed: false,
    });

    // Occasional bonus spark (~40% of gaps)
    if (Math.random() < 0.4) {
      sparks.push({
        x: obX + 20,
        baseY: topH + gap * 0.5 + (Math.random() * 44 - 22),
        y: topH + gap * 0.5,
        r: 8,
        phase: Math.random() * Math.PI * 2,
        collected: false,
      });
    }
  }

  function endGame() {
    if (state === "over") return;
    state = "over";
    gameOverAt = performance.now();
    if (score > best) {
      best = score;
      newBest = true;
      if (bestEl) bestEl.textContent = String(best);
      try {
        localStorage.setItem(BEST_KEY, String(best));
      } catch (_) {}
    }
  }

  function update() {
    frame += 1;

    // Drift background motes even on ready screen
    for (const m of ambientMotes) {
      m.x -= m.vx;
      if (m.x < -10) m.x = W + 10;
    }

    if (state === "ready") {
      wingPhase += 0.35;
      scrollFar += 0.25;
      scrollNear += 0.6;
      return;
    }

    if (state === "over") {
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.life -= p.decay;
      }
      particles = particles.filter((p) => p.life > 0);
      return;
    }

    // Playing state
    player.vy += 0.30;
    player.y += player.vy;
    speed = Math.min(6.4, 3.2 + score * 0.0055);
    scrollFar += speed * 0.22;
    scrollNear += speed * 0.5;

    // Wing flutter faster when climbing
    wingPhase += player.vy < 0 ? 0.85 : 0.42;

    if (frame % 4 === 0) {
      spawnTrail(1);
    }

    if (frame % 92 === 0) {
      spawnObstacle();
    }

    for (const ob of obstacles) {
      ob.x -= speed;
      if (!ob.passed && ob.x + ob.w < player.x) {
        ob.passed = true;
        score += 5;
      }

      const inX = player.x + player.r - 4 > ob.x && player.x - player.r + 4 < ob.x + ob.w;
      const hitTop = player.y - player.r + 4 < ob.topH;
      const hitBot = player.y + player.r - 4 > ob.bottomY;
      if (inX && (hitTop || hitBot)) {
        endGame();
      }
    }

    for (const sp of sparks) {
      sp.x -= speed;
      sp.y = sp.baseY + Math.sin(frame * 0.08 + sp.phase) * 6;
      if (!sp.collected) {
        const dx = player.x - sp.x;
        const dy = player.y - sp.y;
        if (dx * dx + dy * dy < (player.r + sp.r + 6) * (player.r + sp.r + 6)) {
          sp.collected = true;
          score += 10;
          spawnSparkBurst(sp.x, sp.y);
        }
      }
    }

    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;
    }

    for (const pop of popups) {
      pop.y -= 0.9;
      pop.life -= 0.028;
    }

    obstacles = obstacles.filter((o) => o.x + o.w > -50);
    sparks = sparks.filter((s) => s.x > -30 && !s.collected);
    particles = particles.filter((p) => p.life > 0);
    popups = popups.filter((p) => p.life > 0);

    if (player.y - player.r < 0 || player.y + player.r > H - GROUND_H) {
      endGame();
    }

    if (scoreEl) scoreEl.textContent = String(score);
  }

  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#080A11");
    sky.addColorStop(0.65, "#111626");
    sky.addColorStop(1, "#192236");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Crescent moon + soft halo
    const moonX = W - 110;
    const moonY = 66;
    const moonHalo = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 64);
    moonHalo.addColorStop(0, "rgba(255, 226, 150, 0.22)");
    moonHalo.addColorStop(1, "rgba(255, 226, 150, 0)");
    ctx.fillStyle = moonHalo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, 64, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#F6E7B8";
    ctx.beginPath();
    ctx.arc(moonX, moonY, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0B0E17";
    ctx.beginPath();
    ctx.arc(moonX + 7, moonY - 4, 15, 0, Math.PI * 2);
    ctx.fill();

    // Twinkling stars
    for (const st of stars) {
      const alpha = 0.3 + 0.5 * Math.sin(frame * 0.03 + st.phase);
      ctx.fillStyle = `rgba(243, 241, 236, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Far parallax mountain ridge
    ctx.fillStyle = "#101624";
    ctx.beginPath();
    ctx.moveTo(0, H - GROUND_H);
    const farSpan = 160;
    const farOffset = scrollFar % farSpan;
    for (let x = -farSpan; x <= W + farSpan; x += farSpan) {
      const px = x - farOffset;
      ctx.lineTo(px + 40, H - GROUND_H - 72);
      ctx.lineTo(px + 95, H - GROUND_H - 42);
      ctx.lineTo(px + 135, H - GROUND_H - 86);
    }
    ctx.lineTo(W, H - GROUND_H);
    ctx.closePath();
    ctx.fill();

    // Near parallax pine forest
    ctx.fillStyle = "#0C111C";
    const forestLoop = pines.length * 42;
    const nearOffset = scrollNear % forestLoop;
    for (let repeat = 0; repeat < 2; repeat++) {
      for (const p of pines) {
        const px = p.x - nearOffset + repeat * forestLoop;
        if (px < -40 || px > W + 40) continue;
        const baseY = H - GROUND_H;
        ctx.beginPath();
        ctx.moveTo(px, baseY - p.h);
        ctx.lineTo(px - p.w * 0.5, baseY);
        ctx.lineTo(px + p.w * 0.5, baseY);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Ambient distant firefly motes
    for (const m of ambientMotes) {
      const a = 0.25 + 0.35 * Math.sin(frame * 0.05 + m.phase);
      ctx.fillStyle = `rgba(255, 209, 102, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawObstacle(ob) {
    // Tree-trunk pillar with bark edge and rounded cap
    const drawPillar = (x, y, w, h, capAtBottom) => {
      if (h <= 0) return;
      const grad = ctx.createLinearGradient(x, 0, x + w, 0);
      grad.addColorStop(0, "#19202E");
      grad.addColorStop(0.7, "#222B3D");
      grad.addColorStop(1, "#141A26");
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      // Subtle bark highlight line
      ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
      ctx.fillRect(x + 4, y, 2, h);

      // Rounded mossy cap
      const capY = capAtBottom ? y + h - 10 : y;
      ctx.fillStyle = "#2E3B52";
      ctx.beginPath();
      ctx.roundRect(x - 3, capY, w + 6, 10, 5);
      ctx.fill();
    };

    drawPillar(ob.x, 0, ob.w, ob.topH, true);
    drawPillar(ob.x, ob.bottomY, ob.w, H - ob.bottomY - GROUND_H, false);
  }

  function drawPlayer() {
    const drawY =
      state === "ready" ? player.y + Math.sin(frame * 0.06) * 7 : player.y;

    // Tail glow aura
    const aura = ctx.createRadialGradient(player.x - 6, drawY + 6, 2, player.x - 6, drawY + 6, 36);
    aura.addColorStop(0, "rgba(255, 206, 72, 0.42)");
    aura.addColorStop(1, "rgba(255, 206, 72, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(player.x - 6, drawY + 6, 36, 0, Math.PI * 2);
    ctx.fill();

    const tilt =
      state === "ready"
        ? 0
        : state === "over"
        ? 0.45
        : Math.max(-0.35, Math.min(0.5, player.vy * 0.048));

    const bodyImg =
      state === "over"
        ? newBest
          ? bodies.celebrating
          : bodies.sad
        : player.vy < -1.8
        ? bodies.surprised
        : bodies.happy;

    ctx.save();
    ctx.translate(player.x, drawY);
    ctx.rotate(tilt);
    // Flip horizontally so the firefly faces right (flight direction)
    ctx.scale(-1, 1);

    const size = 58;
    const half = size * 0.5;

    // 1. Animated wings layer behind body
    if (wingsImg.complete && wingsImg.naturalWidth > 0) {
      const flapAngle = state === "over" ? 0.1 : Math.sin(wingPhase) * 0.22;
      const flapScaleY = state === "over" ? 1 : 0.92 + Math.cos(wingPhase) * 0.08;
      ctx.save();
      ctx.translate(4, -4);
      ctx.rotate(flapAngle);
      ctx.scale(1, flapScaleY);
      ctx.drawImage(wingsImg, -half - 4, -half + 4, size, size);
      ctx.restore();
    }

    // 2. Body layer
    if (bodyImg.complete && bodyImg.naturalWidth > 0) {
      ctx.drawImage(bodyImg, -half, -half, size, size);
    } else {
      ctx.fillStyle = "#F5A623";
      ctx.beginPath();
      ctx.arc(0, 0, player.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function draw() {
    drawBackground();

    for (const ob of obstacles) {
      drawObstacle(ob);
    }

    // Golden sparks
    for (const sp of sparks) {
      const grad = ctx.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, 16);
      grad.addColorStop(0, "#FFF3C4");
      grad.addColorStop(0.35, "#FFD166");
      grad.addColorStop(0.7, "rgba(245, 166, 35, 0.45)");
      grad.addColorStop(1, "rgba(245, 166, 35, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Trail & burst particles
    for (const p of particles) {
      ctx.fillStyle = `rgba(255, 209, 102, ${(p.life * 0.85).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
      ctx.fill();
    }

    // Floating +10 popups
    for (const pop of popups) {
      ctx.fillStyle = `rgba(255, 209, 102, ${pop.life.toFixed(2)})`;
      ctx.font = "600 13px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(pop.text, pop.x, pop.y);
    }

    // Ground strip
    ctx.fillStyle = "#080A10";
    ctx.fillRect(0, H - GROUND_H, W, GROUND_H);
    ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
    ctx.fillRect(0, H - GROUND_H, W, 1);

    drawPlayer();

    if (state === "ready" || state === "over") {
      ctx.fillStyle = "rgba(10, 12, 18, 0.58)";
      ctx.fillRect(0, 0, W, H);

      ctx.textAlign = "center";
      if (state === "ready") {
        ctx.fillStyle = "#F3F1EC";
        ctx.font = "650 24px Inter, system-ui, sans-serif";
        ctx.fillText("Firefly Night Flight", W / 2, H / 2 - 10);
        ctx.fillStyle = "#F5A623";
        ctx.font = "500 14px Inter, system-ui, sans-serif";
        ctx.fillText("Press Space or Click to fly", W / 2, H / 2 + 18);
      } else {
        // Frosted Game Over card
        const cardW = 290;
        const cardH = 128;
        const cx = W / 2 - cardW / 2;
        const cy = H / 2 - cardH / 2;

        ctx.fillStyle = "rgba(22, 24, 29, 0.92)";
        ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(cx, cy, cardW, cardH, 14);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = newBest ? "#FFD166" : "#F3F1EC";
        ctx.font = "650 20px Inter, system-ui, sans-serif";
        ctx.fillText(newBest ? "New Best!" : "Flight Ended", W / 2, cy + 36);

        ctx.fillStyle = "#9BA1B0";
        ctx.font = "500 14px Inter, system-ui, sans-serif";
        ctx.fillText(`Score: ${score}   ·   Best: ${best}`, W / 2, cy + 64);

        const readyToRestart = performance.now() - gameOverAt >= RESTART_COOLDOWN_MS;
        ctx.fillStyle = readyToRestart ? "#F5A623" : "rgba(155, 161, 176, 0.55)";
        ctx.font = "500 13px Inter, system-ui, sans-serif";
        ctx.fillText(
          readyToRestart ? "Press Space or Click to fly again" : "Wait a moment...",
          W / 2,
          cy + 98
        );
      }
    }
  }

  function loop() {
    update();
    draw();
    requestAnimationFrame(loop);
  }

  document.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "ArrowUp") {
      e.preventDefault();
      flap();
    }
  });
  canvas.addEventListener("mousedown", flap);

  loop();
})();
