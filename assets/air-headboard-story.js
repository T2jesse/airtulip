(() => {
  if (customElements.get('air-headboard-story')) return;

  const clamp = value => Math.max(0, Math.min(1, value));
  const ease = (start, end, value) => {
    const x = clamp((value - start) / (end - start));
    return x * x * (3 - 2 * x);
  };
  const mix = (start, end, amount) => start + (end - start) * amount;
  const turnEnd = 0.11;
  const openAt = 0.275;
  const chapterLength = 0.09;
  const closeAt = openAt + 5 * chapterLength;
  const closedAt = 0.87;
  const modelHiddenAt = 0.963;
  const roomFullAt = 0.966;
  const entryRise = 150;
  const frontTop = 0.079;
  const frontBottom = 0.672;
  const frontFrame = 112;
  const frameAt = progress => {
    if (progress < turnEnd) return frontFrame - 16 * ease(0.025, turnEnd, progress);
    if (progress < openAt) return 96 * (1 - ease(turnEnd, openAt, progress));
    return 96 * ease(closeAt, closedAt, progress);
  };
  const closedTop = { left: 0.069, y: 0.1173, width: 0.8708 };
  let runtimePromise;
  function loadMotionRuntime(url) {
    if (window.AirTulipRenderer?.createAirTulipMotion) return Promise.resolve(window.AirTulipRenderer);
    if (!runtimePromise) {
      runtimePromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.async = true;
        script.src = url;
        script.onload = () => {
          const runtime = window.AirTulipRenderer;
          if (runtime?.createAirTulipMotion) resolve(runtime);
          else reject(new Error('Missing motion renderer'));
        };
        script.onerror = () => reject(new Error('Motion renderer unavailable'));
        document.head.append(script);
      });
    }
    return runtimePromise;
  }

  class AirHeadboardStory extends HTMLElement {
    connectedCallback() {
      this.room = this.querySelector('.at-story__room img');
      this.stage = this.querySelector('.at-story__stage');
      this.figure = this.querySelector('.at-story__figure');
      this.motionCanvas = this.querySelector('[data-motion-canvas]');
      this.poster = this.querySelector('.at-story__poster');
      this.titleText = this.querySelector('.at-story__title-text');
      this.progressFill = this.querySelector('.at-story__progress span');
      this.notes = this.querySelector('.at-story__notes');
      this.list = [...this.querySelectorAll('[data-point]')];
      this.points = this.list.map(item => item.dataset.point.split(',').map(Number));
      this.leader = this.querySelector('.at-story__leader');
      this.path = this.leader.querySelector('path');
      this.pin = this.leader.querySelector('circle');
      this.steps = this.querySelector('.at-story__steps');
      this.steps.replaceChildren();
      this.buttons = this.list.map((item, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        const name = item.querySelector('h3').textContent;
        button.setAttribute('aria-label', 'Show ' + name);
        button.title = name;
        button.addEventListener('click', () => {
          const target = this.getBoundingClientRect().top - this.sticky - this.lead + this.travel * (openAt + (index + 0.48) * chapterLength);
          window.scrollBy({ top: target, behavior: 'smooth' });
        });
        this.steps.append(button);
        return button;
      });
      this.small = matchMedia('(max-width: 749px), (max-width: 1199px) and (orientation: portrait)');
      this.motion = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 590px)');
      this.roomPrefetch = /^(slow-2g|2g|3g)$/.test(navigator.connection?.effectiveType) ? 0.3 : 0.43;
      this.life = new AbortController();
      const options = { signal: this.life.signal };
      this.motionCanvas?.addEventListener('webglcontextlost', () => {
        if (this.motionLoad || this.motionView) this.failMotion();
      }, options);
      this.small.addEventListener('change', () => this.layout(), options);
      this.motion.addEventListener('change', () => this.configure(), options);
      this.room.addEventListener('load', () => this.schedule(), options);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) this.schedule();
      }, options);
      this.configure();
    }

    disconnectedCallback() {
      this.stop();
      this.life?.abort();
    }

    configure() {
      if (!this.motion.matches || navigator.connection?.saveData || this.motionFailed ||
          !('IntersectionObserver' in window) || !('ResizeObserver' in window) ||
          !window.WebGL2RenderingContext || typeof DecompressionStream !== 'function' ||
          !this.motionCanvas || !this.dataset.motionScript || !this.dataset.motionModel) {
        this.showFallback();
        return;
      }
      this.stop();
      if (!this.poster) {
        const template = this.figure.querySelector('.at-story__poster-template');
        template.after(template.content.cloneNode(true));
        this.poster = this.figure.querySelector('.at-story__poster');
      }
      if (!this.room.dataset.src) this.room.parentElement.style.removeProperty('display');
      this.classList.add('at-running');
      this.listen = new AbortController();
      this.seen = new IntersectionObserver(([entry]) => {
        this.near = entry.isIntersecting;
        clearTimeout(this.releaseTimer);
        if (this.near) this.layout();
        else this.releaseTimer = setTimeout(() => this.releaseMotion(), 45000);
      }, { rootMargin: '360px 0px' });
      this.seen.observe(this);
      this.resize = new ResizeObserver(() => this.layout());
      this.resize.observe(this.stage);
      this.resize.observe(this.notes);
      if (this.titleText) this.resize.observe(this.titleText);
      window.addEventListener('scroll', () => {
        if (this.near) this.schedule();
      }, { passive: true, signal: this.listen.signal });
      this.layout();
    }

    stop() {
      this.near = false;
      this.resize?.disconnect();
      this.seen?.disconnect();
      this.listen?.abort();
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      clearTimeout(this.releaseTimer);
      this.releaseMotion();
      this.progress = undefined;
      this.titleProgress = undefined;
      this.titleText?.style.removeProperty('--at-title-progress');
      this.progressFill?.style.removeProperty('transform');
      this.current = -1;
      this.classList.remove('at-running');
      if (!this.figure) return;
      this.figure.removeAttribute('style');
      this.notes.style.removeProperty('transform');
      this.leader.style.removeProperty('transform');
      this.list.forEach(item => item.removeAttribute('style'));
      this.steps.inert = false;
    }

    loadRoom(eager = false) {
      const room = this.room;
      if (!room?.dataset.src) return;
      const picture = room.parentElement;
      const source = picture.querySelector('source[data-srcset]');
      if (eager) room.loading = 'eager';
      if (source) source.srcset = source.dataset.srcset;
      room.srcset = room.dataset.srcset;
      room.src = room.dataset.src;
      delete room.dataset.src;
      picture.style.removeProperty('display');
    }

    prepareMotion() {
      if (this.motionLoad || this.motionView) return;
      const controller = new AbortController();
      this.motionLoad = controller;
      const modelRequest = fetch(this.dataset.motionModel, { signal: controller.signal, priority: 'low' });
      Promise.all([loadMotionRuntime(this.dataset.motionScript), modelRequest])
        .then(([runtime, modelResponse]) => {
          if (controller.signal.aborted) return;
          return runtime.createAirTulipMotion(this.motionCanvas, this.dataset.motionModel, {
            signal: controller.signal,
            modelResponse
          });
        })
        .then(view => {
          if (!view) return;
          if (controller.signal.aborted) { view.dispose(); return; }
          this.motionView = view;
          this.schedule();
        })
        .catch(() => { if (!controller.signal.aborted) this.failMotion(); })
        .finally(() => { if (this.motionLoad === controller) this.motionLoad = null; });
    }

    releaseMotion() {
      const load = this.motionLoad, view = this.motionView;
      this.motionLoad = null;
      this.motionView = null;
      load?.abort();
      view?.dispose();
      if (this.motionCanvas) this.motionCanvas.style.visibility = 'hidden';
      if (this.poster) this.poster.style.visibility = '';
      this.paintKey = '';
      this.displayFrame = undefined;
    }

    showFallback() {
      const heading = this.titleText.parentElement;
      const restoreFocus = this.steps.contains(document.activeElement);
      const keepInView = this.classList.contains('at-running') &&
        this.stage.getBoundingClientRect().top <= this.sticky + 1 &&
        this.getBoundingClientRect().bottom > this.sticky;

      this.stop();
      const room = this.room.parentElement;
      room.style.display = 'none';
      if (!this.querySelector('.at-story__exploded')) {
        const template = this.querySelector('.at-story__fallback-template');
        template.after(template.content.cloneNode(true));
      }
      if (keepInView) window.scrollBy({ top: this.getBoundingClientRect().top - this.sticky, behavior: 'instant' });
      if (restoreFocus) heading.focus({ preventScroll: true });
    }

    failMotion() {
      this.motionFailed = true;
      this.showFallback();
    }

    drawMotion(frame) {
      const key = 'geometry/' + frame + '/' + this.bufferWidth;
      if (this.paintKey === key) return true;
      try {
        if (!this.motionView.draw(frame, this.bufferWidth)) {
          this.failMotion();
          return false;
        }
      } catch {
        this.failMotion();
        return false;
      }
      this.displayFrame = frame;
      this.paintKey = key;
      this.motionCanvas.style.visibility = 'visible';
      this.poster.style.visibility = 'hidden';
      return true;
    }

    layout() {
      if (!this.classList.contains('at-running')) return;
      const rect = this.stage.getBoundingClientRect();
      const mobile = this.small.matches;
      this.sticky = parseFloat(getComputedStyle(this.stage).top) || 0;
      const width = Math.min(rect.width * (mobile ? 0.98 : 0.64), rect.height * (mobile ? 0.72 : 1.15));
      const openLift = mobile ? Math.max(0, (720 - rect.height) * 0.1) : 0;
      this.open = {
        x: mobile ? (rect.width - width) / 2 : rect.width * 0.024,
        y: rect.height * (mobile ? 0.395 : 0.525) - width * 0.375 - openLift,
        width
      };
      const entryWidth = Math.min(rect.width * (mobile ? 0.96 : 0.66), rect.height * (mobile ? 1.04 : 1.18));
      const centeredEntryY = Math.min(
        (rect.height - entryWidth * 0.75) / 2,
        rect.height - entryWidth * frontBottom - entryRise - (mobile ? 56 : 24)
      );
      const title = mobile ? this.titleText?.parentElement : null;
      const entryGap = Math.max(38, Math.min(52, rect.width * 0.105));
      // Position the visible front panel below the heading, excluding the canvas's transparent margin.
      const entryY = title
        ? title.offsetTop + title.offsetHeight + entryGap - entryWidth * frontTop - entryRise
        : centeredEntryY;
      this.entry = { x: (rect.width - entryWidth) / 2, y: entryY, width: entryWidth };
      const entryBottom = entryY + entryRise + entryWidth * frontBottom;
      // Begin the mobile timeline as the compact opening composition fits below the preceding section.
      this.lead = title ? Math.max(0, rect.height - entryBottom - title.offsetTop) : 0;
      this.travel = Math.max(1, this.offsetHeight - rect.height + this.lead);
      this.introRailOffset = title
        ? entryY + entryRise + entryWidth * (frontTop + frontBottom) / 2 - rect.height / 2
        : 0;
      this.figure.style.width = width + 'px';
      const photo = mobile
        ? { width: 768, height: 1024, x: 106, y: 357, edge: 555 }
        : { width: 1536, height: 1024, x: 654, y: 357, edge: 555 };
      const fit = Math.max(rect.width / photo.width, rect.height / photo.height);
      const endWidth = photo.edge * fit / closedTop.width;
      this.closed = {
        x: (rect.width - photo.width * fit) / 2 + photo.x * fit - closedTop.left * endWidth,
        y: (rect.height - photo.height * fit) / 2 + photo.y * fit - closedTop.y * endWidth * 0.75,
        width: endWidth
      };
      const tileWidth = mobile ? 960 : 1920;
      this.bufferWidth = Math.min(tileWidth, Math.ceil(Math.max(width, entryWidth, endWidth) * Math.min(window.devicePixelRatio || 1, 2)));
      // Use layout coordinates so the animated translation doesn't affect the leader on resize.
      this.end = mobile
        ? { x: this.notes.offsetLeft + 2, y: this.notes.offsetTop - 6 }
        : { x: this.notes.offsetLeft - 12, y: this.notes.offsetTop + 13 };
      this.drawLeader = true;
      this.schedule();
    }

    schedule() {
      if (this.raf || !this.classList.contains('at-running')) return;
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.render();
      });
    }

    render() {
      if (document.hidden || !this.near) return;
      const top = this.getBoundingClientRect().top;
      const p = clamp((this.sticky + this.lead - top) / this.travel);
      const mobile = this.small.matches;
      if (this.progressFill && (p !== this.progress || this.drawLeader)) {
        this.progressFill.style.transform = 'scaleY(' + p + ')';
        const railOffset = this.introRailOffset * (1 - ease(0.045, 0.24, p));
        this.progressFill.parentElement.style.setProperty('--at-intro-rail-offset', railOffset + 'px');
      }
      const titleProgress = ease(0.013, 0.123, p);
      if (this.titleText && this.titleProgress !== titleProgress) {
        this.titleText.style.setProperty('--at-title-progress', titleProgress);
        this.titleProgress = titleProgress;
      }
      this.progress = p;
      const chapter = Math.max(0, Math.min(4, Math.floor((p - openAt) / chapterLength)));
      const local = (p - openAt - chapter * chapterLength) / chapterLength;
      const enter = chapter === 0 ? 1 : ease(0, 0.13, local);
      const leave = chapter === 4 ? 1 : 1 - ease(0.83, 1, local);
      const opacity = enter * leave;
      const shiftLeft = ease(0.074, openAt, p);
      if (p >= this.roomPrefetch && this.room.dataset.src) this.loadRoom(true);
      const photoReady = this.room.complete && this.room.naturalWidth > 0;
      const frame = frameAt(p);
      const approached = p > 0 || (window.scrollY > 8 && top < window.innerHeight + 320);
      if (approached && (p < modelHiddenAt || !photoReady)) this.prepareMotion();
      // On phones, hold the wider view until the detached pieces are almost back in place.
      const roomStart = mobile ? 0.895 : 0.888;
      const shiftRoom = ease(mobile ? 0.84 : closeAt, roomStart, p);
      const remainingRise = 1 - clamp(p / roomStart);
      // Clear the bottom of the viewport early and keep a steady rise through the callouts.
      const verticalOffset = 50 * remainingRise + (entryRise - 50) * remainingRise ** 5;
      const reveal = photoReady ? ease(roomStart + 0.004, mobile ? 0.95 : 0.926, p) : 0;
      this.figure.style.maskImage = reveal > 0 && p < modelHiddenAt
        ? 'linear-gradient(to bottom, black ' + mix(98, 18, reveal) + '%, transparent ' + mix(112, 37, reveal) + '%)'
        : '';
      this.stage.style.setProperty('--at-cool', ease(0.017, openAt, p) * (1 - ease(closeAt, roomStart, p)));
      this.stage.style.setProperty('--at-warm', ease(closeAt, roomStart, p));
      this.stage.style.setProperty('--at-room', photoReady ? ease(roomStart, roomFullAt, p) : 0);
      this.stage.style.setProperty('--at-model', photoReady ? 1 - ease(roomStart + 0.01, modelHiddenAt, p) : 1);
      const x = mix(mix(this.entry.x, this.open.x, shiftLeft), this.closed.x, shiftRoom);
      const titleClearance = mobile ? 16 * Math.sin(Math.PI * titleProgress) : 0;
      const y = mix(mix(this.entry.y, this.open.y, shiftLeft), this.closed.y, shiftRoom) + verticalOffset + titleClearance;
      const scale = mix(mix(this.entry.width, this.open.width, shiftLeft), this.closed.width, shiftRoom) / this.open.width;
      this.figure.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + scale + ')';
      const annotationTransform = 'translate3d(0,' + verticalOffset + 'px,0)';
      this.notes.style.transform = annotationTransform;
      this.leader.style.transform = annotationTransform;
      if ((p < modelHiddenAt || !photoReady) && this.motionView && !this.drawMotion(frame)) return;
      const labels = this.displayFrame <= 0.03
        ? ease(openAt, openAt + 0.019, p) * (1 - ease(closeAt - 0.038, closeAt, p))
        : 0;
      this.stage.style.setProperty('--at-label', labels);
      if (this.current !== chapter || this.drawLeader) {
        this.list.forEach((item, i) => {
          item.style.opacity = '0';
          if (i === chapter) this.buttons[i].setAttribute('aria-current', 'step');
          else this.buttons[i].removeAttribute('aria-current');
        });
        this.current = chapter;
        this.drawLeader = false;
        const point = this.points[chapter];
        const startX = this.open.x + point[0] * this.open.width;
        const startY = this.open.y + point[1] * this.open.width * 0.75;
        const clearY = Math.min(this.end.y - 23, this.open.y + this.open.width * 0.75 * 0.89);
        const elbow = this.small.matches
          ? startX + ' ' + Math.max(startY, clearY) + ' L' + this.end.x + ' ' + (this.end.y - 14)
          : (this.end.x - 26) + ' ' + this.end.y;
        this.path.setAttribute('d', 'M' + startX + ' ' + startY + ' L' + elbow + ' L' + this.end.x + ' ' + this.end.y);
        this.pin.setAttribute('cx', startX);
        this.pin.setAttribute('cy', startY);
      }
      this.list[chapter].style.opacity = opacity;
      this.leader.style.opacity = opacity * labels;
      if (this.steps.inert !== (labels < 0.01)) this.steps.inert = labels < 0.01;
    }

  }

  customElements.define('air-headboard-story', AirHeadboardStory);
})();
