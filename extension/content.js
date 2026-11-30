/**
 * Antigravity Browser-Use Bridge — Content Script
 *
 * Responsibilities:
 *  1. Inject an isolated Shadow DOM visual overlay immune to host page CSS.
 *  2. Render the animated Virtual Cursor ("Antigravity" glowing pointer + badge)
 *     using smooth CSS cubic-bezier transform transitions.
 *  3. Render Click Ripple animations and temporary Target Element Bounding Boxes.
 *  4. Render the floating Status Pill with an active Emergency Stop button.
 *  5. Extract structured DOM Snapshots (interactive elements, viewport rects,
 *     attributes, unique CSS selectors, and XPath expressions).
 */

(() => {
  if (window.__ANTIGRAVITY_BRIDGE_INSTALLED__) return;
  window.__ANTIGRAVITY_BRIDGE_INSTALLED__ = true;

  const HOST_ID = 'antigravity-shadow-overlay-host';

  let shadowRoot = null;
  let cursorEl = null;
  let highlightEl = null;
  let highlightTagEl = null;
  let rippleLayerEl = null;
  let statusPillEl = null;
  let statusTextEl = null;
  let lastCoords = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };

  // -------------------------------------------------------------------------
  // Shadow DOM Overlay Injection
  // -------------------------------------------------------------------------

  function ensureOverlay() {
    if (shadowRoot && document.getElementById(HOST_ID)) {
      return shadowRoot;
    }

    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = [
      'position: fixed',
      'inset: 0',
      'width: 100vw',
      'height: 100vh',
      'pointer-events: none',
      'z-index: 2147483647',
      'contain: layout style',
    ].join(';');

    shadowRoot = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }

      .ag-root {
        position: fixed;
        inset: 0;
        pointer-events: none;
        overflow: hidden;
      }

      .ag-cursor {
        position: fixed;
        top: 0;
        left: 0;
        transform: translate3d(-120px, -120px, 0);
        transition: transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease;
        will-change: transform;
        opacity: 0;
        z-index: 30;
        pointer-events: none;
      }

      .ag-cursor.visible {
        opacity: 1;
      }

      .ag-pointer-svg {
        display: block;
        width: 24px;
        height: 24px;
        filter: drop-shadow(0 0 8px rgba(59, 130, 246, 0.85)) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.45));
      }

      .ag-badge {
        position: absolute;
        top: 20px;
        left: 16px;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 8px;
        border-radius: 6px;
        background: rgba(11, 15, 23, 0.94);
        border: 1px solid rgba(59, 130, 246, 0.7);
        color: #f8fafc;
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.01em;
        white-space: nowrap;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4);
      }

      .ag-cursor.flip-left .ag-badge {
        left: auto;
        right: 6px;
      }

      .ag-badge-dot {
        width: 6px;
        height: 6px;
        border-radius: 9999px;
        background: #3b82f6;
        box-shadow: 0 0 8px #3b82f6;
      }

      .ag-highlight {
        position: fixed;
        border: 2px solid #3b82f6;
        background: rgba(59, 130, 246, 0.12);
        border-radius: 6px;
        box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.2);
        pointer-events: none;
        opacity: 0;
        transition: opacity 140ms ease, transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
        z-index: 20;
      }

      .ag-highlight.visible {
        opacity: 1;
      }

      .ag-highlight-tag {
        position: absolute;
        top: -24px;
        left: -2px;
        background: #2563eb;
        color: #ffffff;
        font-size: 11px;
        font-weight: 600;
        padding: 2px 7px;
        border-radius: 4px;
        white-space: nowrap;
        max-width: 280px;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .ag-ripple {
        position: fixed;
        width: 14px;
        height: 14px;
        margin-left: -7px;
        margin-top: -7px;
        border-radius: 9999px;
        border: 2px solid #60a5fa;
        background: rgba(59, 130, 246, 0.32);
        pointer-events: none;
        z-index: 25;
        animation: ag-ripple-burst 520ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
      }

      @keyframes ag-ripple-burst {
        0% {
          transform: scale(0.4);
          opacity: 0.95;
        }
        100% {
          transform: scale(3.8);
          opacity: 0;
        }
      }

      .ag-status-pill {
        position: fixed;
        right: 18px;
        bottom: 18px;
        display: none;
        align-items: center;
        gap: 12px;
        padding: 8px 10px 8px 14px;
        border-radius: 10px;
        background: rgba(11, 15, 23, 0.95);
        border: 1px solid rgba(148, 163, 184, 0.22);
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
        color: #f1f5f9;
        font-size: 12.5px;
        font-weight: 500;
        pointer-events: auto;
        z-index: 40;
      }

      .ag-status-pill.visible {
        display: inline-flex;
      }

      .ag-status-indicator {
        width: 8px;
        height: 8px;
        border-radius: 9999px;
        background: #10b981;
        box-shadow: 0 0 8px rgba(16, 185, 129, 0.8);
        flex-shrink: 0;
      }

      .ag-status-text {
        max-width: 290px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .ag-stop-btn {
        appearance: none;
        border: 1px solid rgba(239, 68, 68, 0.45);
        background: rgba(220, 38, 38, 0.18);
        color: #fca5a5;
        font-size: 11.5px;
        font-weight: 600;
        padding: 5px 10px;
        border-radius: 6px;
        cursor: pointer;
        transition: background 140ms ease, color 140ms ease;
        white-space: nowrap;
      }

      .ag-stop-btn:hover {
        background: #dc2626;
        color: #ffffff;
      }

      .ag-stop-btn:focus-visible {
        outline: 2px solid #ef4444;
        outline-offset: 2px;
      }
    `;

    const root = document.createElement('div');
    root.className = 'ag-root';

    // Highlight bounding box
    highlightEl = document.createElement('div');
    highlightEl.className = 'ag-highlight';
    highlightTagEl = document.createElement('div');
    highlightTagEl.className = 'ag-highlight-tag';
    highlightEl.appendChild(highlightTagEl);

    // Ripple container
    rippleLayerEl = document.createElement('div');

    // Animated virtual cursor
    cursorEl = document.createElement('div');
    cursorEl.className = 'ag-cursor';
    cursorEl.innerHTML = `
      <svg class="ag-pointer-svg" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M4.5 2.75L19.25 11.1L12.1 13.05L9.45 20.1L4.5 2.75Z" fill="#3B82F6" stroke="#EFF6FF" stroke-width="1.6" stroke-linejoin="round"/>
      </svg>
      <div class="ag-badge">
        <span class="ag-badge-dot"></span>
        <span>Antigravity</span>
      </div>
    `;

    // Floating Status Pill with Emergency Stop
    statusPillEl = document.createElement('div');
    statusPillEl.className = 'ag-status-pill';
    statusPillEl.setAttribute('role', 'status');
    statusPillEl.setAttribute('aria-live', 'polite');

    const indicator = document.createElement('span');
    indicator.className = 'ag-status-indicator';

    statusTextEl = document.createElement('span');
    statusTextEl.className = 'ag-status-text';
    statusTextEl.textContent = 'Antigravity Active: Ready';

    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'ag-stop-btn';
    stopBtn.textContent = 'Emergency Stop';
    stopBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      chrome.runtime.sendMessage({ type: 'EMERGENCY_STOP' });
      hideOverlay();
    });

    statusPillEl.append(indicator, statusTextEl, stopBtn);
    root.append(highlightEl, rippleLayerEl, cursorEl, statusPillEl);
    shadowRoot.append(style, root);
    (document.body || document.documentElement).appendChild(host);

    return shadowRoot;
  }

  function moveCursor(x, y) {
    ensureOverlay();
    lastCoords = { x, y };
    cursorEl.classList.add('visible');
    cursorEl.classList.toggle('flip-left', x > window.innerWidth - 135);
    cursorEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  }

  function spawnRipple(x, y) {
    ensureOverlay();
    const ripple = document.createElement('div');
    ripple.className = 'ag-ripple';
    ripple.style.left = `${Math.round(x)}px`;
    ripple.style.top = `${Math.round(y)}px`;
    rippleLayerEl.appendChild(ripple);
    setTimeout(() => ripple.remove(), 560);
  }

  function showHighlight(rect, label) {
    ensureOverlay();
    highlightEl.style.left = `${Math.round(rect.left)}px`;
    highlightEl.style.top = `${Math.round(rect.top)}px`;
    highlightEl.style.width = `${Math.round(rect.width)}px`;
    highlightEl.style.height = `${Math.round(rect.height)}px`;
    highlightTagEl.textContent = label || 'Target Element';
    highlightEl.classList.add('visible');
  }

  function clearHighlight() {
    if (highlightEl) {
      highlightEl.classList.remove('visible');
    }
  }

  function setStatus(active, label) {
    ensureOverlay();
    if (!active) {
      statusPillEl.classList.remove('visible');
      return;
    }
    statusTextEl.textContent = `Antigravity Active: ${label || 'Ready'}`;
    statusPillEl.classList.add('visible');
  }

  function hideOverlay() {
    clearHighlight();
    if (cursorEl) cursorEl.classList.remove('visible');
    if (statusPillEl) statusPillEl.classList.remove('visible');
  }

  // -------------------------------------------------------------------------
  // DOM Snapshot & Selector Generation
  // -------------------------------------------------------------------------

  const INTERACTIVE_QUERY = [
    'button',
    'a[href]',
    'input:not([type="hidden"])',
    'select',
    'textarea',
    '[role="button"]',
    '[role="link"]',
    '[role="tab"]',
    '[contenteditable="true"]',
  ].join(',');

  function isElementVisible(el, rect) {
    if (rect.width < 2 || rect.height < 2) return false;
    if (rect.bottom < 0 || rect.right < 0) return false;
    if (rect.top > window.innerHeight || rect.left > window.innerWidth) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    return true;
  }

  function buildUniqueCssSelector(el) {
    if (el.id) {
      return `#${CSS.escape(el.id)}`;
    }
    const testId = el.getAttribute('data-testid');
    if (testId) {
      return `[data-testid="${CSS.escape(testId)}"]`;
    }
    const parts = [];
    let node = el;
    while (node && node.nodeType === Node.ELEMENT_NODE && node !== document.body) {
      let part = node.tagName.toLowerCase();
      const nameAttr = node.getAttribute('name');
      if (nameAttr) {
        part += `[name="${CSS.escape(nameAttr)}"]`;
        parts.unshift(part);
        break;
      }
      const parent = node.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter((c) => c.tagName === node.tagName);
        if (siblings.length > 1) {
          part += `:nth-of-type(${siblings.indexOf(node) + 1})`;
        }
      }
      parts.unshift(part);
      node = parent;
    }
    return parts.join(' > ');
  }

  function buildXPath(el) {
    if (el.id) {
      return `//*[@id="${el.id.replace(/"/g, '\\"')}"]`;
    }
    const segments = [];
    let node = el;
    while (node && node.nodeType === Node.ELEMENT_NODE) {
      const tag = node.tagName.toLowerCase();
      const parent = node.parentElement;
      if (!parent) {
        segments.unshift(tag);
        break;
      }
      const siblings = Array.from(parent.children).filter((c) => c.tagName === node.tagName);
      const index = siblings.indexOf(node) + 1;
      segments.unshift(siblings.length > 1 ? `${tag}[${index}]` : tag);
      node = parent;
    }
    return '/' + segments.join('/');
  }

  function getAccessibleLabel(el) {
    return (
      el.getAttribute('aria-label') ||
      el.getAttribute('placeholder') ||
      el.getAttribute('title') ||
      (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80) ||
      el.tagName.toLowerCase()
    );
  }

  function captureDOMSnapshot() {
    const nodes = Array.from(document.querySelectorAll(INTERACTIVE_QUERY));
    const elements = [];

    for (const el of nodes) {
      if (el.closest(`#${HOST_ID}`)) continue;
      const rect = el.getBoundingClientRect();
      if (!isElementVisible(el, rect)) continue;

      const attributes = {};
      for (const attr of ['id', 'name', 'type', 'role', 'href', 'placeholder', 'aria-label', 'disabled']) {
        const val = el.getAttribute(attr);
        if (val !== null) attributes[attr] = val;
      }

      elements.push({
        index: elements.length,
        tag: el.tagName.toLowerCase(),
        text: getAccessibleLabel(el),
        cssSelector: buildUniqueCssSelector(el),
        xpath: buildXPath(el),
        attributes,
        value: 'value' in el && el.type !== 'password' ? String(el.value || '') : undefined,
        rect: {
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          centerX: Math.round(rect.left + rect.width / 2),
          centerY: Math.round(rect.top + rect.height / 2),
        },
      });
    }

    return {
      url: window.location.href,
      title: document.title,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
      },
      interactiveCount: elements.length,
      elements,
      capturedAt: new Date().toISOString(),
    };
  }

  function resolveSelector(selector) {
    const el = document.querySelector(selector);
    if (!el) return { found: false };
    el.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
    const rect = el.getBoundingClientRect();
    return {
      found: true,
      tag: el.tagName.toLowerCase(),
      label: getAccessibleLabel(el),
      x: Math.round(rect.left + rect.width / 2),
      y: Math.round(rect.top + rect.height / 2),
      rect: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      },
    };
  }

  // -------------------------------------------------------------------------
  // Message Handler from Background Service Worker
  // -------------------------------------------------------------------------

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    switch (message?.type) {
      case 'CURSOR_MOVE':
        moveCursor(message.payload.x, message.payload.y);
        sendResponse({ ok: true, from: lastCoords });
        break;

      case 'CURSOR_RIPPLE':
        spawnRipple(message.payload.x, message.payload.y);
        sendResponse({ ok: true });
        break;

      case 'HIGHLIGHT_BOX':
        showHighlight(message.payload.rect, message.payload.label);
        sendResponse({ ok: true });
        break;

      case 'CLEAR_HIGHLIGHT':
        clearHighlight();
        sendResponse({ ok: true });
        break;

      case 'OVERLAY_STATUS':
        setStatus(message.payload.active, message.payload.label);
        sendResponse({ ok: true });
        break;

      case 'OVERLAY_HIDE':
        hideOverlay();
        sendResponse({ ok: true });
        break;

      case 'GET_DOM_SNAPSHOT':
        sendResponse(captureDOMSnapshot());
        break;

      case 'RESOLVE_SELECTOR':
        sendResponse(resolveSelector(message.payload.selector));
        break;

      case 'CLEAR_INPUT': {
        const el = document.querySelector(message.payload.selector);
        if (el && 'value' in el) {
          el.value = '';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        sendResponse({ ok: true });
        break;
      }

      default:
        sendResponse({ error: 'Unknown content script message' });
    }
  });
})();
