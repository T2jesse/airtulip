class AnnouncementBar extends HTMLElement {
  constructor() {
    super();

    this.addEventListener('slider:previous', () => this.slider?.previous());
    this.addEventListener('slider:next', () => this.slider?.next());
    this.addEventListener('slider:play', () => this.slider?.playPlayer());
    this.addEventListener('slider:pause', () => this.slider?.stopPlayer());

    if (Shopify.designMode) {
      this.addEventListener('shopify:block:select', (event) => {
        const index = this.slider?.getCellElements().indexOf(event.target);
        if (index >= 0) this.slider.select(index);
      });
    }
  }

  connectedCallback() {
    const slides = this.querySelectorAll(':scope > .announcement__slide');
    if (slides.length < 2) return;

    const autoplay = this.hasAttribute('autoplay');
    const reduceMotion = theme.config.motionReduced;
    this.slider = new Flickity(this, {
      accessibility: false,
      fade: !reduceMotion,
      pageDots: false,
      prevNextButtons: false,
      wrapAround: true,
      rightToLeft: theme.config.rtl,
      autoPlay: autoplay ? Number(this.getAttribute('autoplay-speed')) * 1000 || 5000 : false,
    });

    if (autoplay && reduceMotion) {
      this.parentElement.querySelector('button[is="control-button"]')?.setAttribute('paused', '');
      this.slider.stopPlayer();
    }

    this.syncSlides();
    this.setAttribute('loaded', '');
    this.slider.on('change', () => {
      this.syncSlides();
      this.dispatchEvent(new CustomEvent('slider:change', {
        bubbles: true,
        detail: { currentPage: this.slider.selectedIndex },
      }));
    });
  }

  disconnectedCallback() {
    this.slider?.destroy();
    this.slider = null;
  }

  syncSlides() {
    this.slider.getCellElements().forEach((slide) => {
      const selected = slide === this.slider.selectedElement;
      const link = slide.querySelector('a.announcement__content');

      if (selected) {
        slide.removeAttribute('aria-hidden');
        link?.removeAttribute('tabindex');
      } else {
        slide.setAttribute('aria-hidden', 'true');
        link?.setAttribute('tabindex', '-1');
      }
    });
  }
}

customElements.define('announcement-bar', AnnouncementBar);
