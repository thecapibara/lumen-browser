/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";

const DEFAULT_URLS = {
  ollama: "http://localhost:11434",
  gemini: "https://generativelanguage.googleapis.com",
  openrouter: "https://openrouter.ai/api/v1",
  openai: "https://api.openai.com/v1",
};

async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readHttpError(res, label) {
  let detail = "";
  try {
    const txt = (await res.text()).trim();
    if (txt) detail = `: ${txt.slice(0, 180)}`;
  } catch (_) {}
  return new Error(`${label} HTTP ${res.status}${detail}`);
}

export const LumenAI = {
  async fetchModels(provider, baseUrl, apiKey) {
    const cleanBase = (baseUrl || DEFAULT_URLS[provider] || "").trim().replace(/\/+$/, "");
    if (provider === "ollama") {
      const res = await fetchWithTimeout(`${cleanBase}/api/tags`, {}, 7000);
      if (!res.ok) throw await readHttpError(res, "Ollama");
      const data = await res.json();
      return (data.models || []).map((m) => m.name).filter(Boolean);
    }

    if (provider === "gemini") {
      if (!apiKey) throw new Error("Enter a Gemini API key first.");
      const res = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
        {},
        10000
      );
      if (!res.ok) throw await readHttpError(res, "Gemini");
      const data = await res.json();
      const nonChatRe =
        /(tts|image|imagen|veo|lyria|audio|live|embedding|aqa|robotics|computer-use|bison|gecko|learnlm|transcribe)/i;
      const models = (data.models || [])
        .filter(
          (m) =>
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes("generateContent")
        )
        .map((m) => String(m.name || "").replace(/^models\//, ""))
        .filter((id) => /^gemini-/i.test(id) && !nonChatRe.test(id));
      return models.sort((a, b) => {
        const aVer = parseFloat((a.match(/gemini-(\d+(?:\.\d+)?)/i) || [])[1] || "0");
        const bVer = parseFloat((b.match(/gemini-(\d+(?:\.\d+)?)/i) || [])[1] || "0");
        if (bVer !== aVer) return bVer - aVer;
        const aDated = /-\d{3,}$|-\d{2}-\d{4}/.test(a) ? 1 : 0;
        const bDated = /-\d{3,}$|-\d{2}-\d{4}/.test(b) ? 1 : 0;
        if (aDated !== bDated) return aDated - bDated;
        return a.localeCompare(b);
      });
    }

    if (provider === "openrouter") {
      const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
      const res = await fetchWithTimeout("https://openrouter.ai/api/v1/models", { headers }, 10000);
      if (!res.ok) throw await readHttpError(res, "OpenRouter");
      const data = await res.json();
      return (data.data || []).slice(0, 150).map((m) => m.id).filter(Boolean);
    }

    const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
    const res = await fetchWithTimeout(`${cleanBase}/models`, { headers }, 10000);
    if (!res.ok) throw await readHttpError(res, "API");
    const data = await res.json();
    return (data.data || []).map((m) => m.id).filter(Boolean);
  },

  async streamChat(cfg, model, fullMessages, onChunk, signal) {
    const cleanBase = (cfg.baseUrl || DEFAULT_URLS[cfg.provider] || "").trim().replace(/\/+$/, "");

    if (cfg.provider === "ollama") {
      const res = await fetch(`${cleanBase}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages: fullMessages, stream: true }),
        signal,
      });
      if (!res.ok) throw await readHttpError(res, "Ollama");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const parsed = JSON.parse(line);
            if (parsed.message?.content) onChunk(parsed.message.content);
          } catch (_) {}
        }
      }
      return;
    }

    if (cfg.provider === "gemini") {
      const contents = fullMessages
        .filter((m) => m.role !== "system")
        .map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        }));
      const sysMsg = fullMessages.find((m) => m.role === "system");
      const body = { contents };
      if (sysMsg) body.systemInstruction = { parts: [{ text: sysMsg.content }] };

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(cfg.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal,
        }
      );
      if (!res.ok) throw await readHttpError(res, "Gemini");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const json = JSON.parse(payload);
            const parts = json.candidates?.[0]?.content?.parts || [];
            for (const p of parts) {
              if (p.text) onChunk(p.text);
            }
          } catch (_) {}
        }
      }
      return;
    }

    const endpoint =
      cfg.provider === "openrouter"
        ? "https://openrouter.ai/api/v1/chat/completions"
        : `${cleanBase}/chat/completions`;
    const headers = { "Content-Type": "application/json" };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    if (cfg.provider === "openrouter") {
      headers["HTTP-Referer"] = "https://github.com/thecapibara/lumen-browser";
      headers["X-Title"] = "Lumen Browser";
    }
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({ model, messages: fullMessages, stream: true }),
      signal,
    });
    if (!res.ok) throw await readHttpError(res, "Provider");
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const json = JSON.parse(payload);
          const delta = json.choices?.[0]?.delta?.content;
          if (delta) onChunk(delta);
        } catch (_) {}
      }
    }
  },

  async checkLatestRelease() {
    const res = await fetchWithTimeout(
      "https://api.github.com/repos/thecapibara/lumen-browser/releases?per_page=3",
      {},
      7000
    );
    if (!res.ok) throw await readHttpError(res, "GitHub");
    const releases = await res.json();
    return Array.isArray(releases) ? releases[0] || null : null;
  },
};
