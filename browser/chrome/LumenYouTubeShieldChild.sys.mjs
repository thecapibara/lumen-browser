/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const YT_AD_CSS = `
  ytd-ad-slot-renderer,
  ytd-in-feed-ad-layout-renderer,
  ytd-display-ad-renderer,
  ytd-promoted-sparkles-web-renderer,
  ytd-promoted-video-renderer,
  ytd-action-companion-ad-renderer,
  ytd-companion-slot-renderer,
  #player-ads,
  #masthead-ad,
  ytd-banner-promo-renderer,
  ytd-mealbar-promo-renderer,
  yt-mealbar-promo-renderer,
  ytd-statement-banner-renderer,
  ytd-promoted-sparkles-text-search-renderer,
  ytd-rich-item-renderer:has(ytd-ad-slot-renderer),
  ytd-item-section-renderer:has(ytd-ad-slot-renderer),
  ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"],
  ad-avatar-lockup-view-model,
  .ytp-ad-overlay-container,
  .ytp-ad-text-overlay {
    display: none !important;
  }
`;

export class LumenYouTubeShieldChild extends JSWindowActorChild {
  #observer = null;
  #scheduled = false;
  #sheetLoaded = false;

  handleEvent(event) {
    if (event.type !== "DOMContentLoaded") return;
    if (!Services.prefs.getBoolPref("lumen.shield.adblock.enabled", true)) return;

    const doc = this.document;
    const win = this.contentWindow;
    if (!doc || !win || win !== win.top) return;

    if (!this.#sheetLoaded) {
      try {
        win.windowUtils.loadSheetUsingURIString(
          "data:text/css;charset=utf-8," + encodeURIComponent(YT_AD_CSS),
          win.windowUtils.USER_SHEET
        );
        this.#sheetLoaded = true;
      } catch (_) {}
    }

    const sweepAds = () => {
      this.#scheduled = false;
      if (!Services.prefs.getBoolPref("lumen.shield.adblock.enabled", true)) return;

      const player = doc.querySelector(".html5-video-player");
      if (!player || !player.classList.contains("ad-showing")) return;

      const skipBtn = doc.querySelector(
        ".ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern"
      );
      if (skipBtn) {
        skipBtn.click();
      }

      const video = player.querySelector("video");
      if (video) {
        video.muted = true;
        if (Number.isFinite(video.duration) && video.duration > 0) {
          video.currentTime = video.duration;
        }
      }
    };

    if (!this.#observer && doc.body) {
      this.#observer = new win.MutationObserver(() => {
        if (this.#scheduled) return;
        this.#scheduled = true;
        win.requestAnimationFrame(sweepAds);
      });
      this.#observer.observe(doc.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class"],
      });
      sweepAds();
    }
  }

  didDestroy() {
    if (this.#observer) {
      this.#observer.disconnect();
      this.#observer = null;
    }
  }
}
