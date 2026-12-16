if (!customElements.get('mobile-dock')) {
  const positionChatLauncher = () => {
    const widget = document.querySelector('chat-widget[source="custom-code"]');
    const shadowRoot = widget?.shadowRoot;
    if (!shadowRoot) return;
    const chatButton = document.querySelector('[data-headboard-chat-button]');
    const chat = window.leadConnector?.chatWidget;
    if (chatButton?.hidden && typeof chat?.openWidget === 'function') {
      chatButton.addEventListener('click', () => chat.openWidget());
      chatButton.hidden = false;
    }
    widget.toggleAttribute('data-inline-chat', Boolean(chatButton && !chatButton.hidden));
    if (shadowRoot.querySelector('[data-mobile-dock-chat]')) return;

    const style = document.createElement('style');
    style.setAttribute('data-mobile-dock-chat', '');
    style.textContent = `
      .lc_text-widget--prompt,
      :host([data-inline-chat]:not([data-active="true"])) #lc_text-widget--btn {
        display: none !important;
      }
      :host(:not([data-active="true"])) .lc_text-widget--bubble {
        width: 44px !important;
        height: 44px !important;
      }
      @media screen and (max-width: 767px) {
        #lc_text-widget--btn {
          translate: 0 calc(0px - var(--mobile-dock-height, 0px) - var(--mobile-sticky-buy-height, 0px));
        }
      }
    `;
    shadowRoot.append(style);
  };

  // The widget may finish after the theme has initialized the dock.
  window.addEventListener('LC_chatWidgetLoaded', positionChatLauncher);
  document.addEventListener('shopify:section:load', positionChatLauncher);
  window.addEventListener('load', positionChatLauncher, { once: true });
  positionChatLauncher();

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-payment-help]');
    if (!button) return;
    const panel = document.getElementById(button.getAttribute('aria-controls'));
    if (!panel) return;
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
  });

  customElements.define(
    'mobile-dock',
    class MobileDock extends HTMLElement {
      constructor() {
        super();
    
        if (Shopify.designMode) {
          this.init();
        }
        else {
          new theme.initWhenVisible(theme.utils.throttle(this.init.bind(this)));
        }
      }
    
      get section() {
        return this._section = this._section || this.closest('.mobile-dock-section');
      }
    
      init() {
        if (this.initialized) return;
        this.initialized = true;
        this.setAttribute('loaded', '');
    
        this.detectForHeader();
        this.detectForFooter();
        setTimeout(this.setHeight.bind(this));
        document.addEventListener('matchSmall', this.setHeight.bind(this));
    
        if (Shopify.designMode) {
          this.section.addEventListener('shopify:section:select', () => {
            this.section.classList.add('shopify-active');
          });
          this.section.addEventListener('shopify:section:deselect', () => {
            this.section.classList.remove('shopify-active');
          });
        }
      }
    
      detectForHeader() {
        const header = document.querySelector('.header-section');
        if (header === null) {
          this.section.classList.add('active');
          return;
        }
        
        if (!header.classList.contains('header-sticky')) {
          this.scrollY  = parseInt(header.getBoundingClientRect().bottom);
          window.addEventListener('scroll', theme.utils.throttle(this.onScrollForHeader.bind(this)), false);
        }
      }
    
      onScrollForHeader() {
        if (window.scrollY >= this.scrollY) {
          this.section.classList.add('active');
        }
        else {
          this.section.classList.remove('active');
        }
      }
    
      detectForFooter() {
        const footer = document.querySelector('.footer-copyright');
        if (footer === null) return;
    
        window.addEventListener('scroll', theme.utils.throttle(this.onScrollForFooter.bind(this)), false);
      }
    
      onScrollForFooter() {
        if (!theme.config.mqlSmall) return;
        
        const scrolledTo = window.scrollY + window.innerHeight;
        const threshold = this.offsetHeight;
        const isReachBottom = document.body.scrollHeight - threshold <= scrolledTo;
        this.classList.toggle('active', isReachBottom);
      }
    
      setHeight() {
        document.documentElement.style.setProperty('--mobile-dock-height', `${this.offsetHeight}px`);
      }
    }, { extends: 'nav' }
  );
}
