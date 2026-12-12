(() => {
  const STORAGE_KEY = "lumen.onboarding.config.v1";

  let nativeStoreCache = null;
  function getNativeStore() {
    if (!window.LumenNative) return null;
    if (!nativeStoreCache) {
      try {
        nativeStoreCache = JSON.parse(window.LumenNative.getStorageJson() || "{}") || {};
      } catch (_) {
        nativeStoreCache = {};
      }
    }
    return nativeStoreCache;
  }

  function lumenGet(key) {
    const store = getNativeStore();
    if (store) return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    return localStorage.getItem(key);
  }

  function lumenSet(key, val) {
    const store = getNativeStore();
    if (store && window.LumenNative) {
      store[key] = String(val);
      window.LumenNative.setStorageItem(key, String(val));
      return;
    }
    localStorage.setItem(key, String(val));
  }

  const state = {
    layout: "vertical",
    theme: "dark",
    shield: "strict",
    firefly: "quiet",
  };

  try {
    const saved = JSON.parse(lumenGet(STORAGE_KEY) || "null");
    if (saved && typeof saved === "object") {
      Object.assign(state, saved);
    }
  } catch (_) {
    // Ignore restricted storage contexts
  }

  let currentStep = 0;
  const totalSetupSteps = 4; // 0..3, step 4 is Done

  const steps = Array.from(document.querySelectorAll(".step"));
  const dots = Array.from(document.querySelectorAll(".dot"));
  const nav = document.getElementById("wizardNav");
  const backBtn = document.getElementById("backBtn");
  const nextBtn = document.getElementById("nextBtn");
  const startBtn = document.getElementById("startBtn");
  const revisitBtn = document.getElementById("revisitBtn");
  const doneSummary = document.getElementById("doneSummary");
  const fireflyMascot = document.getElementById("fireflyMascot");
  let reactionTimer = null;

  const labels = {
    layout: { vertical: "Vertical Sidebar", horizontal: "Classic Top Tabs" },
    theme: { dark: "Dark", light: "Light", system: "System" },
    shield: { strict: "Strict Shield", standard: "Standard Shield" },
    firefly: { quiet: "Quiet Firefly", hidden: "Firefly Hidden" },
  };

  function cliApplyCommand() {
    return (
      `cargo run --manifest-path core/Cargo.toml -p lumen-cli -- apply ` +
      `--layout ${state.layout} --theme ${state.theme} --shield ${state.shield} --firefly ${state.firefly}`
    );
  }

  function triggerMascotReaction(emotion, settleTo = "happy", ms = 1400) {
    if (!fireflyMascot || typeof fireflyMascot.setEmotion !== "function") return;
    if (reactionTimer) clearTimeout(reactionTimer);
    fireflyMascot.setEmotion(emotion);
    if (settleTo) {
      reactionTimer = setTimeout(() => {
        reactionTimer = null;
        if (state.firefly === "quiet") {
          fireflyMascot.setEmotion(settleTo);
        }
      }, ms);
    }
  }

  function syncState() {
    document.documentElement.setAttribute("data-theme", state.theme);

    if (fireflyMascot) {
      const hidden = state.firefly === "hidden";
      fireflyMascot.classList.toggle("is-hidden", hidden);
      if (typeof fireflyMascot.setEmotion === "function") {
        if (hidden) {
          if (reactionTimer) {
            clearTimeout(reactionTimer);
            reactionTimer = null;
          }
          fireflyMascot.setEmotion("sleeping");
        } else if (!reactionTimer) {
          fireflyMascot.setEmotion("happy");
        }
      }
    }

    document.querySelectorAll("[data-group]").forEach((el) => {
      const group = el.getAttribute("data-group");
      const val = el.getAttribute("data-value");
      el.classList.toggle("is-selected", state[group] === val);
    });

    if (doneSummary) {
      doneSummary.textContent = [
        labels.layout[state.layout],
        labels.theme[state.theme],
        labels.shield[state.shield],
        labels.firefly[state.firefly],
      ].join(" · ");
    }

    try {
      lumenSet(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // Ignore storage errors
    }
  }

  function goToStep(index) {
    currentStep = Math.max(0, Math.min(totalSetupSteps, index));

    steps.forEach((s, i) => s.classList.toggle("is-active", i === currentStep));
    dots.forEach((d, i) => d.classList.toggle("is-active", i === currentStep));

    if (nav) {
      nav.classList.toggle("is-hidden", currentStep === 0 || currentStep === 4);
    }
    if (backBtn) {
      backBtn.style.visibility = currentStep <= 1 ? "hidden" : "visible";
    }
    if (nextBtn) {
      nextBtn.textContent = currentStep === 3 ? "Finish Setup" : "Continue";
    }
  }

  document.querySelectorAll("[data-group]").forEach((el) => {
    el.addEventListener("click", () => {
      const group = el.getAttribute("data-group");
      const val = el.getAttribute("data-value");
      if (group && val) {
        state[group] = val;
        syncState();
        window.LumenNative?.applyBrowserSettings({
          layout: state.layout,
          theme: state.theme,
          shield: state.shield,
        });
        if (group === "shield" && state.firefly === "quiet") {
          triggerMascotReaction(val === "strict" ? "shield" : "thinking");
        } else if (group === "firefly" && val === "quiet") {
          if (reactionTimer) {
            clearTimeout(reactionTimer);
            reactionTimer = null;
          }
          if (fireflyMascot && typeof fireflyMascot.setEmotion === "function") {
            fireflyMascot.setEmotion("happy");
          }
        }
      }
    });
  });

  if (startBtn) startBtn.addEventListener("click", () => goToStep(1));
  if (backBtn) backBtn.addEventListener("click", () => goToStep(currentStep - 1));
  if (nextBtn) nextBtn.addEventListener("click", () => goToStep(currentStep + 1));
  if (revisitBtn) revisitBtn.addEventListener("click", () => goToStep(1));

  const finishBtn = document.getElementById("finishBtn");
  if (finishBtn) {
    finishBtn.addEventListener("click", (e) => {
      if (!window.LumenNative) return;
      e.preventDefault();
      window.LumenNative.applyBrowserSettings({
        layout: state.layout,
        theme: state.theme,
        shield: state.shield,
        onboardingCompleted: true,
      });
      window.LumenNative.openUrl("about:newtab", "current");
    });
  }

  dots.forEach((d) => {
    d.addEventListener("click", () => {
      const target = Number(d.getAttribute("data-jump"));
      if (!Number.isNaN(target)) goToStep(target);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" && currentStep > 0 && currentStep < 4) {
      goToStep(currentStep + 1);
    } else if (e.key === "ArrowLeft" && currentStep > 1 && currentStep < 4) {
      goToStep(currentStep - 1);
    } else if (e.key === "Enter" && currentStep === 0) {
      goToStep(1);
    }
  });

  if (fireflyMascot) {
    const reactions = ["surprised", "covering_eyes", "happy"];
    let reactionIdx = 0;
    fireflyMascot.addEventListener("click", () => {
      if (state.firefly === "hidden") return;
      const next = reactions[reactionIdx % reactions.length];
      reactionIdx += 1;
      triggerMascotReaction(next, "happy", 1600);
    });
  }

  syncState();
  goToStep(0);
})();
