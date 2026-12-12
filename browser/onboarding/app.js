(() => {
  const STORAGE_KEY = "lumen.onboarding.config.v1";

  const state = {
    layout: "vertical",
    theme: "dark",
    firefly: "quiet",
    shield: "strict",
  };

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved && typeof saved === "object") {
      Object.assign(state, saved);
    }
  } catch (_) {
    // Ignore storage errors in restricted contexts
  }

  const labels = {
    layout: { vertical: "Вертикальні вкладки", horizontal: "Верхні вкладки" },
    theme: { dark: "Темна", light: "Світла", system: "Системна" },
    firefly: { quiet: "Тихий світлячок", hidden: "Світлячок прихований" },
    shield: { strict: "Строгий Shield", standard: "Стандартний Shield" },
  };

  const summaryEl = document.getElementById("summaryText");
  const cliEl = document.getElementById("cliCommand");
  const mascotEl = document.getElementById("mascotPreview");
  const copyBtn = document.getElementById("copyBtn");

  function syncUI() {
    document.documentElement.setAttribute("data-theme", state.theme);

    if (mascotEl) {
      mascotEl.classList.toggle("is-hidden", state.firefly === "hidden");
    }

    document.querySelectorAll("[data-group]").forEach((btn) => {
      const group = btn.getAttribute("data-group");
      const val = btn.getAttribute("data-value");
      btn.classList.toggle("active", state[group] === val);
    });

    if (summaryEl) {
      summaryEl.textContent = [
        labels.layout[state.layout],
        labels.theme[state.theme],
        labels.firefly[state.firefly],
        labels.shield[state.shield],
      ].join(" · ");
    }

    if (cliEl) {
      cliEl.textContent =
        `cargo run --manifest-path core/Cargo.toml -p lumen-cli -- apply ` +
        `--layout ${state.layout} --theme ${state.theme} --shield ${state.shield} --firefly ${state.firefly}`;
    }

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // Ignore storage errors
    }
  }

  document.querySelectorAll("[data-group]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const group = btn.getAttribute("data-group");
      const val = btn.getAttribute("data-value");
      if (group && val) {
        state[group] = val;
        syncUI();
      }
    });
  });

  if (copyBtn && cliEl) {
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(cliEl.textContent);
        const orig = copyBtn.textContent;
        copyBtn.textContent = "Скопійовано!";
        setTimeout(() => {
          copyBtn.textContent = orig;
        }, 1500);
      } catch (_) {
        copyBtn.textContent = "Виділи вручну";
      }
    });
  }

  syncUI();
})();
