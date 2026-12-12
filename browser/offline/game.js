(() => {
  const BEST_KEY = "lumen.offline.best.v1";
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const scoreEl = document.getElementById("scoreVal");
  const bestEl = document.getElementById("bestVal");

  const W = canvas.width;
  const H = canvas.height;

  const sprites = {
    happy: new Image(),
    surprised: new Image(),
    sad: new Image(),
  };
  sprites.happy.src = "../assets/mascot/emotions_512/firefly_happy.png";
  sprites.surprised.src = "../assets/mascot/emotions_512/firefly_surprised.png";
  sprites.sad.src = "../assets/mascot/emotions_512/firefly_sad.png";

  let best = 0;
  try {
    best = Number(localStorage.getItem(BEST_KEY) || "0") || 0;
  } catch (_) {}
  if (bestEl) bestEl.textContent = String(best);

  const stars = Array.from({ length: 42 }, () => ({
    x: Math.random() * W,
    y: Math.random() * (H * 0.65),
    r: 0.7 + Math.random() * 1.3,
    phase: Math.random() * Math.PI * 2,
  }));

  let state = "ready"; // ready | playing | over
  let score = 0;
  let frame = 0;
  let speed = 3.2;

  const player = {
    x: 130,
    y: H * 0.45,
    vy: 0,
    r: 18,
  };

  let obstacles = [];
  let sparks = [];

  function resetGame() {
    player.y = H * 0.45;
    player.vy = 0;
    obstacles = [];
    sparks = [];
    score = 0;
    speed = 3.2;
    frame = 0;
    if (scoreEl) scoreEl.textContent = "0";
  }

  function flap() {
    if (state === "ready") {
      state = "playing";
      player.vy = -6.4;
      return;
    }
    if (state === "over") {
      resetGame();
      state = "playing";
      player.vy = -6.4;
      return;
    }
    player.vy = -6.2;
  }

  function spawnObstacle() {
    const gap = Math.max(115, 146 - Math.min(28, Math.floor(score / 40)));
    const topH = 44 + Math.random() * (H - gap - 110);
    obstacles.push({
      x: W + 30,
      w: 36,
      topH,
      bottomY: topH + gap,
      passed: false,
    });

    if (Math.random() < 0.75) {
      sparks.push({
        x: W + 30 + 18,
        y: topH + gap * 0.5 + (Math.random() * 34 - 17),
        r: 7,
        collected: false,
      });
    }
  }

  function update() {
    frame += 1;
    if (state !== "playing") return;

    player.vy += 0.31;
    player.y += player.vy;
    speed = Math.min(6.4, 3.2 + score * 0.006);

    if (frame % 95 === 0) {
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
      if (!sp.collected) {
        const dx = player.x - sp.x;
        const dy = player.y - sp.y;
        if (dx * dx + dy * dy < (player.r + sp.r + 4) * (player.r + sp.r + 4)) {
          sp.collected = true;
          score += 10;
        }
      }
    }

    obstacles = obstacles.filter((o) => o.x + o.w > -40);
    sparks = sparks.filter((s) => s.x > -30 && !s.collected);

    if (player.y - player.r < 0 || player.y + player.r > H - 24) {
      endGame();
    }

    if (scoreEl) scoreEl.textContent = String(score);
  }

  function endGame() {
    state = "over";
    if (score > best) {
      best = score;
      if (bestEl) bestEl.textContent = String(best);
      try {
        localStorage.setItem(BEST_KEY, String(best));
      } catch (_) {}
    }
  }

  function draw() {
    // Night sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#090B12");
    sky.addColorStop(1, "#141A29");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Twinkling stars
    for (const st of stars) {
      const alpha = 0.35 + 0.45 * Math.sin(frame * 0.03 + st.phase);
      ctx.fillStyle = `rgba(243, 241, 236, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Obstacles (forest branches)
    for (const ob of obstacles) {
      ctx.fillStyle = "#1E2534";
      ctx.fillRect(ob.x, 0, ob.w, ob.topH);
      ctx.fillRect(ob.x, ob.bottomY, ob.w, H - ob.bottomY - 24);
      ctx.fillStyle = "#2B3448";
      ctx.fillRect(ob.x, ob.topH - 6, ob.w, 6);
      ctx.fillRect(ob.x, ob.bottomY, ob.w, 6);
    }

    // Golden sparks
    for (const sp of sparks) {
      const grad = ctx.createRadialGradient(sp.x, sp.y, 1, sp.x, sp.y, 14);
      grad.addColorStop(0, "#FFD166");
      grad.addColorStop(0.5, "rgba(245, 166, 35, 0.55)");
      grad.addColorStop(1, "rgba(245, 166, 35, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ground strip
    ctx.fillStyle = "#0B0D14";
    ctx.fillRect(0, H - 24, W, 24);

    // Firefly player
    const drawY =
      state === "ready" ? player.y + Math.sin(frame * 0.06) * 7 : player.y;
    const sprite =
      state === "over"
        ? sprites.sad
        : player.vy < -2
        ? sprites.surprised
        : sprites.happy;

    if (sprite.complete && sprite.naturalWidth > 0) {
      ctx.drawImage(sprite, player.x - 28, drawY - 28, 56, 56);
    } else {
      ctx.fillStyle = "#F5A623";
      ctx.beginPath();
      ctx.arc(player.x, drawY, player.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (state === "ready" || state === "over") {
      ctx.fillStyle = "rgba(14, 15, 18, 0.55)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#F3F1EC";
      ctx.textAlign = "center";
      ctx.font = "600 22px Inter, system-ui, sans-serif";
      ctx.fillText(
        state === "ready" ? "Firefly Night Flight" : `Game Over · Score ${score}`,
        W / 2,
        H / 2 - 8
      );
      ctx.fillStyle = "#F5A623";
      ctx.font = "500 14px Inter, system-ui, sans-serif";
      ctx.fillText("Press Space or Click to fly", W / 2, H / 2 + 20);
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
