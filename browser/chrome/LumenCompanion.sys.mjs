/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Subprocess } from "resource://gre/modules/Subprocess.sys.mjs";
import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";

const READY_RE = /^READY\s+127\.0\.0\.1:(\d+)\r?$/m;
const STARTUP_TIMEOUT_MS = 5000;

let _proc = null;
let _baseUrl = null;
let _token = null;
let _startPromise = null;
let _observerRegistered = false;

function getBinaryFile() {
  try {
    const file = Services.dirsvc.get("GreD", Ci.nsIFile);
    const binName =
      Services.appinfo.OS === "WINNT"
        ? "lumen-companion.exe"
        : "lumen-companion";
    file.append(binName);
    return file;
  } catch (_) {
    return null;
  }
}

function generateRandomHex32() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function resetState() {
  _proc = null;
  _baseUrl = null;
  _token = null;
}

const quitObserver = {
  observe(_subject, topic) {
    if (topic !== "quit-application") {
      return;
    }
    if (_observerRegistered) {
      try {
        Services.obs.removeObserver(quitObserver, "quit-application");
      } catch (_) {}
      _observerRegistered = false;
    }
    const proc = _proc;
    resetState();
    _startPromise = null;
    if (proc) {
      try {
        proc.kill(300);
      } catch (_) {}
    }
  },
};

function ensureQuitObserver() {
  if (_observerRegistered) {
    return;
  }
  Services.obs.addObserver(quitObserver, "quit-application");
  _observerRegistered = true;
}

async function waitForReady(proc) {
  let buffer = "";
  let timerId = null;

  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      reject(new Error("lumen-companion startup timed out"));
    }, STARTUP_TIMEOUT_MS);
  });

  const readReadyPromise = (async () => {
    while (true) {
      const chunk = await proc.stdout.readString();
      if (!chunk) {
        throw new Error("lumen-companion exited before signaling READY");
      }
      buffer += chunk;
      const match = buffer.match(READY_RE);
      if (match) {
        return Number(match[1]);
      }
      if (buffer.length > 8192) {
        buffer = buffer.slice(-1024);
      }
    }
  })();

  try {
    return await Promise.race([readReadyPromise, timeoutPromise]);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

export const LumenCompanion = {
  isAvailable() {
    const file = getBinaryFile();
    return Boolean(
      file && file.exists() && file.isFile() && file.isExecutable()
    );
  },

  async ensureStarted() {
    if (_proc && _proc.exitCode === null && _baseUrl && _token) {
      return { baseUrl: _baseUrl, token: _token };
    }
    if (_startPromise) {
      return _startPromise;
    }

    _startPromise = (async () => {
      const file = getBinaryFile();
      if (!file || !file.exists() || !file.isFile() || !file.isExecutable()) {
        throw new Error("lumen-companion binary is not available");
      }

      ensureQuitObserver();
      const token = generateRandomHex32();
      const proc = await Subprocess.call({
        command: file.path,
        arguments: ["--port", "0"],
        environmentAppend: true,
        environment: {
          LUMEN_COMPANION_TOKEN: token,
        },
      });

      proc.wait().then(() => {
        if (_proc === proc) {
          resetState();
        }
      });

      let port;
      try {
        port = await waitForReady(proc);
      } catch (err) {
        try {
          await proc.kill(300);
        } catch (_) {}
        throw err;
      }

      _proc = proc;
      _baseUrl = `http://127.0.0.1:${port}`;
      _token = token;
      return { baseUrl: _baseUrl, token: _token };
    })();

    try {
      return await _startPromise;
    } finally {
      _startPromise = null;
    }
  },

  async request(path, opts = {}) {
    const { baseUrl, token } = await this.ensureStarted();
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const headers = new Headers(opts.headers || {});
    headers.set("X-Lumen-Token", token);

    return fetch(`${baseUrl}${normalizedPath}`, {
      ...opts,
      headers,
    });
  },
};
