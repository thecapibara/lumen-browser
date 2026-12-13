/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

export class LumenPageContextChild extends JSWindowActorChild {
  receiveMessage(message) {
    if (message.name !== "LumenAI:GetPageContext") {
      return null;
    }
    const doc = this.document;
    const win = this.contentWindow;
    if (!doc || !win) {
      return null;
    }
    let selection = "";
    try {
      selection = String(win.getSelection()?.toString() || "").trim().slice(0, 4000);
    } catch (_) {}

    let description = "";
    try {
      description = String(
        doc.querySelector('meta[name="description"], meta[property="og:description"]')?.content || ""
      ).trim();
    } catch (_) {}

    let text = "";
    try {
      text = String(doc.body?.innerText || doc.documentElement?.innerText || "")
        .replace(/\s+\n/g, "\n")
        .trim()
        .slice(0, 16000);
    } catch (_) {}

    return {
      title: String(doc.title || "").trim(),
      url: String(doc.location?.href || ""),
      description,
      selection,
      text,
    };
  }
}
