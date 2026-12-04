(() => {
  const elementName = 'air-headboard-spin';
  const defaultOrbit = '12deg 78deg 94%';
  const runtimeUrl = 'https://cdn.jsdelivr.net/npm/@google/model-viewer@4.4.0/dist/model-viewer.min.js';
  const runtimeIntegrity = 'sha384-wjsPzEO+lXOf7d9csIDfAQpPt2OKuUU3m0K9qsdKIuzX4N8czSF6hdh23eAbZa3p';
  let runtime;

  function loadViewer() {
    if (customElements.get('model-viewer')) return Promise.resolve();

    runtime ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.type = 'module';
      script.src = runtimeUrl;
      script.crossOrigin = 'anonymous';
      script.integrity = runtimeIntegrity;
      script.addEventListener('load', () => {
        if (customElements.get('model-viewer')) resolve();
        else reject(new Error('3D viewer unavailable'));
      }, { once: true });
      script.addEventListener('error', () => {
        script.remove();
        reject(new Error('3D viewer unavailable'));
      }, { once: true });
      document.head.append(script);
    }).catch(error => {
      runtime = undefined;
      throw error;
    });

    return runtime;
  }

  async function getModel(url, signal) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('3D model unavailable');
    const { data } = await response.json();
    return Uint8Array.fromBase64 ? Uint8Array.fromBase64(data) : Uint8Array.from(atob(data), character => character.charCodeAt(0));
  }

  class AirHeadboardSpin extends HTMLElement {
    connectedCallback() {
      this.lifetime = new AbortController();
      const options = { signal: this.lifetime.signal };
      this.slider = this.closest('slider-element');
      this.thumbnail = this.closest('media-gallery')?.querySelector('[data-spin-thumbnail]');
      this.launch = this.querySelector('[data-spin-load]');
      this.launchLabel = this.querySelector('[data-spin-load-label]');
      this.status = this.querySelector('[data-spin-status]');
      this.stage = this.querySelector('[data-spin-stage]');

      this.launch.addEventListener('click', event => this.start(event.detail === 0), options);
      this.thumbnail?.addEventListener('click', event => this.start(event.detail === 0), options);
      this.slider?.addEventListener('slider:change', event => {
        const active = event.detail.currentElement === this;
        this.toggleAttribute('inert', !active);
        if (!active) this.focusWhenReady = false;
        this.focusViewer();
      }, options);
    }

    disconnectedCallback() {
      this.lifetime?.abort();
      this.clearViewer();
      this.loading = undefined;
    }

    async start(keyboard) {
      this.focusWhenReady = keyboard;
      if (this.viewer || this.loading) {
        this.focusViewer();
        return;
      }

      this.launch.disabled = true;
      this.launchLabel.textContent = 'Loading 3D…';
      this.status.textContent = 'Loading 3D view…';
      const { signal } = this.lifetime;
      const request = Promise.all([loadViewer(), getModel(this.dataset.model, signal)]);
      this.loading = request;
      try {
        const [, model] = await request;
        if (!signal.aborted) this.showModel(model, signal);
      } catch {
        if (!signal.aborted) this.showError();
      } finally {
        if (this.loading === request) this.loading = undefined;
      }
    }

    showModel(model, signal) {
      const viewer = document.createElement('model-viewer');
      viewer.setAttribute('alt', 'Interactive 3D model of the assembled Pearl Queen headboard');
      viewer.setAttribute('camera-controls', '');
      viewer.setAttribute('camera-orbit', defaultOrbit);
      viewer.setAttribute('min-camera-orbit', 'auto 55deg auto');
      viewer.setAttribute('max-camera-orbit', 'auto 105deg auto');
      viewer.setAttribute('disable-pan', '');
      viewer.setAttribute('disable-zoom', '');
      viewer.setAttribute('touch-action', 'pan-y');
      viewer.setAttribute('interaction-prompt', 'none');
      viewer.setAttribute('loading', 'eager');
      viewer.setAttribute('environment-image', 'neutral');
      viewer.setAttribute('shadow-intensity', '0.25');
      viewer.setAttribute('tabindex', '-1');
      viewer.addEventListener('load', () => {
        this.stage.setAttribute('data-ready', '');
        this.status.textContent = 'Drag or use arrow keys to rotate.';
        this.launch.hidden = true;
        viewer.removeAttribute('tabindex');
        this.focusViewer();
      }, { signal, once: true });
      viewer.addEventListener('error', () => this.showError(), { signal, once: true });
      this.viewer = viewer;
      this.modelUrl = URL.createObjectURL(new Blob([model], { type: 'model/gltf-binary' }));
      viewer.setAttribute('src', this.modelUrl);
      this.stage.append(viewer);
    }

    focusViewer() {
      if (!this.focusWhenReady || this.inert || !this.viewer?.loaded) return;
      this.focusWhenReady = false;
      this.viewer.focus({ preventScroll: true });
    }

    showError() {
      this.clearViewer();
      this.launchLabel.textContent = 'Retry 3D';
      this.status.textContent = 'The 3D view couldn’t load. Select Retry 3D to try again.';
    }

    clearViewer() {
      this.stage?.removeAttribute('data-ready');
      if (this.launch) {
        this.launch.hidden = false;
        this.launch.disabled = false;
        this.launchLabel.textContent = 'View in 3D';
      }
      this.viewer?.remove();
      this.viewer = undefined;
      if (this.modelUrl) URL.revokeObjectURL(this.modelUrl);
      this.modelUrl = undefined;
    }
  }

  if (!customElements.get(elementName)) customElements.define(elementName, AirHeadboardSpin);
})();
