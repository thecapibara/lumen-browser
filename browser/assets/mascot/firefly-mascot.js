/**
 * <firefly-mascot> — легкий Web Component для вашого браузера (Electron, Tauri, Chromium WebUI, розширення, React/Vue/HTML).
 *
 * Використання:
 *   <script src="./firefly-mascot.js"></script>
 *   <firefly-mascot id="mascot" emotion="happy" buzz="normal" size="160"></firefly-mascot>
 *
 * Керування з JS:
 *   const m = document.getElementById('mascot');
 *   m.setEmotion('angry');         // happy | angry | covering_eyes | surprised | sleeping | thinking | sad
 *   m.setBuzz('turbo');            // off | calm | normal | turbo | auto
 *   m.setTransition('spring');     // spring | smooth | pop
 */
class FireflyMascot extends HTMLElement {
  static get observedAttributes() {
    return ['emotion', 'buzz', 'size', 'transition', 'base-path'];
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._emotions = [
      'happy',
      'angry',
      'covering_eyes',
      'surprised',
      'sleeping',
      'thinking',
      'sad',
      'shield',
      'celebrating',
      'waving_1',
      'waving_2',
      'reading',
      'writing_1',
      'writing_2',
    ];
    this._currentEmotion = 'happy';
    this._isTransitioning = false;
    this._waveTimer = null;
  }

  connectedCallback() {
    this._render();
    this._applyEmotion(this.getAttribute('emotion') || 'happy', false);
    this._applyBuzz(this.getAttribute('buzz') || 'auto');
    this._applySize(this.getAttribute('size') || '180');
  }

  disconnectedCallback() {
    this._stopWaving();
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (!this.shadowRoot || !this.shadowRoot.firstChild || oldVal === newVal) return;
    if (name === 'emotion') this._applyEmotion(newVal || 'happy', true);
    if (name === 'buzz') this._applyBuzz(newVal || 'auto');
    if (name === 'size') this._applySize(newVal || '180');
    if (name === 'base-path') this._render();
  }

  setEmotion(emotion) {
    if (emotion === 'waving' || emotion === 'writing' || this._emotions.includes(emotion)) {
      this.setAttribute('emotion', emotion);
    }
  }

  _stopWaving() {
    if (this._waveTimer) {
      clearInterval(this._waveTimer);
      this._waveTimer = null;
    }
  }

  setBuzz(mode) {
    this.setAttribute('buzz', mode);
  }

  setTransition(style) {
    this.setAttribute('transition', style);
  }

  _basePath() {
    return (this.getAttribute('base-path') || '../layers').replace(/\/+$/, '');
  }

  _render() {
    const base = this._basePath();
    const layersHtml = this._emotions
      .map(
        (em) =>
          `<img class="layer body-layer" data-emotion="${em}" src="${base}/bodies/body_${em}_512.png" alt="${em}" draggable="false" />`
      )
      .join('');

    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: inline-block;
          width: var(--mascot-size, 180px);
          height: var(--mascot-size, 180px);
          position: relative;
          user-select: none;
          -webkit-user-select: none;
        }
        .stage {
          position: relative;
          width: 100%;
          height: 100%;
          animation: float-idle var(--float-dur, 3.2s) ease-in-out infinite;
          transform-origin: 50% 60%;
          will-change: transform;
        }
        .stage.pop-spring {
          animation: float-idle var(--float-dur, 3.2s) ease-in-out infinite,
                     emotion-spring 460ms cubic-bezier(0.34, 1.56, 0.64, 1);
        }
        .stage.pop-bounce {
          animation: float-idle var(--float-dur, 3.2s) ease-in-out infinite,
                     emotion-bounce 420ms cubic-bezier(0.22, 1, 0.36, 1);
        }
        .aura {
          position: absolute;
          inset: 22% 16% 8% 24%;
          border-radius: 50%;
          background: radial-gradient(circle, var(--aura-color, rgba(255, 206, 72, 0.45)) 0%, transparent 70%);
          filter: blur(12px);
          opacity: var(--aura-opacity, 0.75);
          transition: background 380ms ease, opacity 380ms ease, transform 380ms ease;
          animation: aura-pulse 2.4s ease-in-out infinite;
          pointer-events: none;
        }
        .layer {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: contain;
          pointer-events: none;
        }
        .wings-wrap {
          position: absolute;
          inset: 0;
          transform-origin: 55% 43%;
          will-change: transform, filter;
        }
        .wings-ghost {
          opacity: 0;
          filter: blur(1.5px);
        }
        :host([data-buzz-active="calm"]) .wings-wrap {
          animation: wing-buzz-calm 260ms ease-in-out infinite;
        }
        :host([data-buzz-active="normal"]) .wings-wrap {
          animation: wing-buzz-normal 95ms linear infinite;
        }
        :host([data-buzz-active="normal"]) .wings-ghost {
          opacity: 0.32;
          animation: wing-buzz-ghost 95ms linear infinite;
        }
        :host([data-buzz-active="turbo"]) .wings-wrap {
          animation: wing-buzz-turbo 52ms linear infinite;
        }
        :host([data-buzz-active="turbo"]) .wings-ghost {
          opacity: 0.48;
          animation: wing-buzz-ghost 52ms linear infinite;
        }
        .body-layer {
          opacity: 0;
          transform: scale(0.96);
          transition: opacity 240ms cubic-bezier(0.4, 0, 0.2, 1),
                      transform 280ms cubic-bezier(0.34, 1.56, 0.64, 1);
          will-change: opacity, transform;
        }
        .body-layer.active {
          opacity: 1;
          transform: scale(1);
        }
        @keyframes float-idle {
          0%, 100% { transform: translateY(0px) rotate(0deg); }
          50%      { transform: translateY(-6px) rotate(1.2deg); }
        }
        @keyframes aura-pulse {
          0%, 100% { transform: scale(0.95); }
          50%      { transform: scale(1.08); }
        }
        @keyframes wing-buzz-calm {
          0%, 100% { transform: rotate(0deg) scaleY(1); }
          50%      { transform: rotate(6deg) scaleY(0.94); }
        }
        @keyframes wing-buzz-normal {
          0%   { transform: rotate(-6deg) scaleY(0.91) scaleX(1.02); }
          50%  { transform: rotate(8deg) scaleY(1.04) scaleX(0.97); }
          100% { transform: rotate(-6deg) scaleY(0.91) scaleX(1.02); }
        }
        @keyframes wing-buzz-turbo {
          0%   { transform: rotate(-11deg) scaleY(0.84) scaleX(1.05); }
          50%  { transform: rotate(12deg) scaleY(1.07) scaleX(0.95); }
          100% { transform: rotate(-11deg) scaleY(0.84) scaleX(1.05); }
        }
        @keyframes wing-buzz-ghost {
          0%   { transform: rotate(10deg) scaleY(1.04); }
          50%  { transform: rotate(-9deg) scaleY(0.88); }
          100% { transform: rotate(10deg) scaleY(1.04); }
        }
        @keyframes emotion-spring {
          0%   { transform: scale(1, 1); }
          25%  { transform: scale(1.1, 0.9); }
          55%  { transform: scale(0.95, 1.07) translateY(-5px); }
          80%  { transform: scale(1.03, 0.98); }
          100% { transform: scale(1, 1); }
        }
        @keyframes emotion-bounce {
          0%   { transform: translateY(0) scale(1); }
          40%  { transform: translateY(-12px) scale(1.05); }
          100% { transform: translateY(0) scale(1); }
        }
      </style>
      <div class="stage">
        <div class="aura"></div>
        <div class="wings-wrap">
          <img class="layer wings-ghost" src="${base}/wings/wings_512.png" alt="" draggable="false" />
          <img class="layer wings-main" src="${base}/wings/wings_512.png" alt="" draggable="false" />
        </div>
        ${layersHtml}
      </div>
    `;
  }

  _applyEmotion(emotion, animate) {
    this._stopWaving();
    const isWaving = emotion === 'waving';
    const isWriting = emotion === 'writing';
    if (!isWaving && !isWriting && !this._emotions.includes(emotion)) emotion = 'happy';
    this._currentEmotion = emotion;

    const showFrame = (targetEmotion) => {
      const bodies = this.shadowRoot.querySelectorAll('.body-layer');
      bodies.forEach((img) => {
        img.classList.toggle('active', img.dataset.emotion === targetEmotion);
      });
    };

    if (isWaving) {
      let frame = 0;
      showFrame('waving_1');
      this._waveTimer = setInterval(() => {
        frame = 1 - frame;
        showFrame(frame === 0 ? 'waving_1' : 'waving_2');
      }, 320);
    } else if (isWriting) {
      let frame = 0;
      showFrame('writing_1');
      this._waveTimer = setInterval(() => {
        frame = 1 - frame;
        showFrame(frame === 0 ? 'writing_1' : 'writing_2');
      }, 240);
    } else {
      showFrame(emotion);
    }

    // Aura & float tuning per emotion
    const palette = {
      happy:         ['rgba(255, 206, 72, 0.45)', 0.8, '3.2s'],
      angry:         ['rgba(255, 107, 43, 0.60)', 0.95, '1.8s'],
      covering_eyes: ['rgba(255, 196, 112, 0.38)', 0.65, '3.4s'],
      surprised:     ['rgba(255, 224, 96, 0.65)', 1.0, '2.0s'],
      sleeping:      ['rgba(255, 210, 120, 0.25)', 0.4, '5.0s'],
      thinking:      ['rgba(165, 216, 255, 0.40)', 0.7, '3.6s'],
      sad:           ['rgba(148, 179, 214, 0.30)', 0.45, '4.5s'],
      shield:        ['rgba(94, 234, 212, 0.42)', 0.82, '3.0s'],
      celebrating:   ['rgba(255, 215, 72, 0.70)', 1.0, '1.8s'],
      waving:        ['rgba(255, 206, 72, 0.50)', 0.85, '2.8s'],
      waving_1:      ['rgba(255, 206, 72, 0.50)', 0.85, '2.8s'],
      waving_2:      ['rgba(255, 206, 72, 0.50)', 0.85, '2.8s'],
      reading:       ['rgba(125, 211, 252, 0.44)', 0.78, '3.0s'],
      writing:       ['rgba(245, 166, 35, 0.55)', 0.90, '2.4s'],
      writing_1:     ['rgba(245, 166, 35, 0.55)', 0.90, '2.4s'],
      writing_2:     ['rgba(245, 166, 35, 0.55)', 0.90, '2.4s'],
    }[emotion];

    this.style.setProperty('--aura-color', palette[0]);
    this.style.setProperty('--aura-opacity', palette[1]);
    this.style.setProperty('--float-dur', palette[2]);

    if ((this.getAttribute('buzz') || 'auto') === 'auto') {
      this._applyBuzz('auto');
    }

    if (animate) {
      const stage = this.shadowRoot.querySelector('.stage');
      const style = this.getAttribute('transition') || 'spring';
      stage.classList.remove('pop-spring', 'pop-bounce');
      void stage.offsetWidth;
      if (style === 'spring') stage.classList.add('pop-spring');
      else if (style === 'pop') stage.classList.add('pop-bounce');
    }
  }

  _applyBuzz(mode) {
    let resolved = mode;
    if (mode === 'auto') {
      const map = {
        happy: 'normal',
        angry: 'turbo',
        covering_eyes: 'calm',
        surprised: 'turbo',
        sleeping: 'off',
        thinking: 'calm',
        sad: 'calm',
        shield: 'calm',
        celebrating: 'turbo',
        waving: 'normal',
        waving_1: 'normal',
        waving_2: 'normal',
        reading: 'calm',
        writing: 'normal',
        writing_1: 'normal',
        writing_2: 'normal',
      };
      resolved = map[this._currentEmotion] || 'normal';
    }
    this.setAttribute('data-buzz-active', resolved);
  }

  _applySize(size) {
    const px = /^\d+$/.test(String(size)) ? `${size}px` : size;
    this.style.setProperty('--mascot-size', px);
  }
}

if (!customElements.get('firefly-mascot')) {
  customElements.define('firefly-mascot', FireflyMascot);
}
