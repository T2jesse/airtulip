if (!customElements.get('air-research-video')) {
  customElements.define('air-research-video', class extends HTMLElement {
    connectedCallback() {
      if (!('IntersectionObserver' in window)) return;
      this.video = this.querySelector('video');
      this.motion = matchMedia('(prefers-reduced-motion: reduce)');
      this.connection = navigator.connection;
      this.handlers = new AbortController();
      const options = { signal: this.handlers.signal };

      this.video.addEventListener('playing', () => this.setAttribute('data-frame-ready', ''), options);
      this.video.addEventListener('error', () => this.showStill(), options);
      this.motion.addEventListener('change', () => this.update(), options);
      this.connection?.addEventListener('change', () => this.update(), options);
      document.addEventListener('visibilitychange', () => this.update(), options);

      this.observer = new IntersectionObserver(([entry]) => {
        this.inView = entry.isIntersecting && entry.intersectionRatio >= 0.1;
        this.update();
      }, { threshold: 0.1 });
      this.observer.observe(this);
    }

    disconnectedCallback() {
      this.handlers?.abort();
      this.observer?.disconnect();
      this.video?.pause();
      this.inView = false;
    }

    showStill() {
      this.failed = true;
      this.removeAttribute('data-frame-ready');
    }

    update() {
      const still = this.motion.matches || Boolean(this.connection?.saveData);
      this.toggleAttribute('data-still', still);
      if (still || this.failed || !this.inView || document.hidden) {
        this.video.pause();
        return;
      }
      if (!this.video.paused) return;
      if (!this.video.firstElementChild) this.loadSources();
      this.video.play().catch(error => {
        if (error.name === 'NotAllowedError' || error.name === 'NotSupportedError') this.showStill();
      });
    }

    loadSources() {
      const mobile = matchMedia('(max-width: 989px)').matches;
      const urls = mobile
        ? [this.video.dataset.mobileWebm, this.video.dataset.mobileMp4]
        : [this.video.dataset.desktopWebm, this.video.dataset.desktopMp4];
      const types = ['video/webm; codecs="av01.0.04M.08"', 'video/mp4'];
      const sources = urls.map((url, index) => {
        const source = document.createElement('source');
        source.type = types[index];
        source.src = url;
        return source;
      });
      sources[1].addEventListener('error', () => this.showStill(), { once: true });
      this.video.append(...sources);
      this.video.muted = true;
      this.video.load();
    }
  });
}
