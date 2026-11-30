import { useEffect, useRef } from 'react';

export interface HighlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
  label: string;
}

export interface RippleEvent {
  id: number;
  x: number;
  y: number;
}

interface ShadowCursorOverlayProps {
  cursorX: number;
  cursorY: number;
  cursorVisible: boolean;
  highlight: HighlightRect | null;
  ripples: RippleEvent[];
  statusActive: boolean;
  statusLabel: string;
  onEmergencyStop: () => void;
}

/**
 * Renders the exact isolated Shadow DOM virtual cursor, bounding-box highlighter,
 * click ripple layer, and Emergency Stop status pill over the sandbox browser viewport.
 */
export function ShadowCursorOverlay({
  cursorX,
  cursorY,
  cursorVisible,
  highlight,
  ripples,
  statusActive,
  statusLabel,
  onEmergencyStop,
}: ShadowCursorOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const refs = useRef<{
    cursor: HTMLDivElement | null;
    highlight: HTMLDivElement | null;
    highlightTag: HTMLDivElement | null;
    rippleLayer: HTMLDivElement | null;
    statusPill: HTMLDivElement | null;
    statusText: HTMLSpanElement | null;
    lastRippleId: number;
  }>({
    cursor: null,
    highlight: null,
    highlightTag: null,
    rippleLayer: null,
    statusPill: null,
    statusText: null,
    lastRippleId: 0,
  });

  const stopCbRef = useRef(onEmergencyStop);
  stopCbRef.current = onEmergencyStop;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '';

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        font-family: "DM Sans", -apple-system, BlinkMacSystemFont, sans-serif;
      }
      .ag-layer {
        position: absolute;
        inset: 0;
        pointer-events: none;
        overflow: hidden;
      }
      .ag-cursor {
        position: absolute;
        top: 0;
        left: 0;
        transform: translate3d(-120px, -120px, 0);
        transition: transform 360ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease;
        will-change: transform;
        opacity: 0;
        z-index: 30;
      }
      .ag-cursor.visible {
        opacity: 1;
      }
      .ag-pointer {
        width: 24px;
        height: 24px;
        display: block;
        filter: drop-shadow(0 0 8px rgba(59, 130, 246, 0.85)) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.5));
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
        border: 1px solid rgba(59, 130, 246, 0.72);
        color: #f8fafc;
        font-size: 11px;
        font-weight: 600;
        white-space: nowrap;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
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
        position: absolute;
        border: 2px solid #3b82f6;
        background: rgba(59, 130, 246, 0.14);
        border-radius: 6px;
        box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.22);
        opacity: 0;
        transition: opacity 150ms ease, left 180ms ease, top 180ms ease, width 180ms ease, height 180ms ease;
        z-index: 20;
      }
      .ag-highlight.visible {
        opacity: 1;
      }
      .ag-highlight-tag {
        position: absolute;
        top: -23px;
        left: -2px;
        background: #2563eb;
        color: #ffffff;
        font-size: 11px;
        font-weight: 600;
        padding: 2px 7px;
        border-radius: 4px;
        white-space: nowrap;
        max-width: 240px;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .ag-ripple {
        position: absolute;
        width: 14px;
        height: 14px;
        margin-left: -7px;
        margin-top: -7px;
        border-radius: 9999px;
        border: 2px solid #60a5fa;
        background: rgba(59, 130, 246, 0.35);
        z-index: 25;
        animation: ag-ripple-burst 520ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
      }
      @keyframes ag-ripple-burst {
        0% { transform: scale(0.4); opacity: 0.95; }
        100% { transform: scale(3.8); opacity: 0; }
      }
      .ag-pill {
        position: absolute;
        right: 14px;
        bottom: 14px;
        display: none;
        align-items: center;
        gap: 10px;
        padding: 7px 9px 7px 12px;
        border-radius: 10px;
        background: rgba(11, 15, 23, 0.95);
        border: 1px solid rgba(148, 163, 184, 0.25);
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.45);
        color: #f1f5f9;
        font-size: 12px;
        font-weight: 500;
        pointer-events: auto;
        z-index: 40;
      }
      .ag-pill.visible {
        display: inline-flex;
      }
      .ag-status-dot {
        width: 8px;
        height: 8px;
        border-radius: 9999px;
        background: #10b981;
        box-shadow: 0 0 8px rgba(16, 185, 129, 0.8);
        flex-shrink: 0;
      }
      .ag-status-text {
        max-width: 240px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .ag-stop {
        appearance: none;
        border: 1px solid rgba(239, 68, 68, 0.5);
        background: rgba(220, 38, 38, 0.2);
        color: #fca5a5;
        font-size: 11px;
        font-weight: 600;
        padding: 4px 9px;
        border-radius: 6px;
        cursor: pointer;
        white-space: nowrap;
        transition: background 140ms ease, color 140ms ease;
      }
      .ag-stop:hover {
        background: #dc2626;
        color: #ffffff;
      }
    `;

    const layer = document.createElement('div');
    layer.className = 'ag-layer';

    const highlightEl = document.createElement('div');
    highlightEl.className = 'ag-highlight';
    const highlightTagEl = document.createElement('div');
    highlightTagEl.className = 'ag-highlight-tag';
    highlightEl.appendChild(highlightTagEl);

    const rippleLayerEl = document.createElement('div');

    const cursorEl = document.createElement('div');
    cursorEl.className = 'ag-cursor';
    cursorEl.innerHTML = `
      <svg class="ag-pointer" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M4.5 2.75L19.25 11.1L12.1 13.05L9.45 20.1L4.5 2.75Z" fill="#3B82F6" stroke="#EFF6FF" stroke-width="1.6" stroke-linejoin="round"/>
      </svg>
      <div class="ag-badge">
        <span class="ag-badge-dot"></span>
        <span>Antigravity</span>
      </div>
    `;

    const statusPillEl = document.createElement('div');
    statusPillEl.className = 'ag-pill';
    statusPillEl.setAttribute('role', 'status');

    const dot = document.createElement('span');
    dot.className = 'ag-status-dot';
    const statusTextEl = document.createElement('span');
    statusTextEl.className = 'ag-status-text';
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'ag-stop';
    stopBtn.textContent = 'Emergency Stop';
    stopBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      stopCbRef.current();
    });

    statusPillEl.append(dot, statusTextEl, stopBtn);
    layer.append(highlightEl, rippleLayerEl, cursorEl, statusPillEl);
    shadow.append(style, layer);

    refs.current.cursor = cursorEl;
    refs.current.highlight = highlightEl;
    refs.current.highlightTag = highlightTagEl;
    refs.current.rippleLayer = rippleLayerEl;
    refs.current.statusPill = statusPillEl;
    refs.current.statusText = statusTextEl;
  }, []);

  useEffect(() => {
    const cursorEl = refs.current.cursor;
    const hostEl = hostRef.current;
    if (!cursorEl) return;
    const containerWidth = hostEl?.clientWidth || 720;
    cursorEl.classList.toggle('visible', cursorVisible);
    cursorEl.classList.toggle('flip-left', cursorX > containerWidth - 135);
    cursorEl.style.transform = `translate3d(${Math.round(cursorX)}px, ${Math.round(cursorY)}px, 0)`;
  }, [cursorX, cursorY, cursorVisible]);

  useEffect(() => {
    const hl = refs.current.highlight;
    const tag = refs.current.highlightTag;
    if (!hl || !tag) return;
    if (!highlight) {
      hl.classList.remove('visible');
      return;
    }
    hl.style.left = `${Math.round(highlight.left)}px`;
    hl.style.top = `${Math.round(highlight.top)}px`;
    hl.style.width = `${Math.round(highlight.width)}px`;
    hl.style.height = `${Math.round(highlight.height)}px`;
    tag.textContent = highlight.label;
    hl.classList.add('visible');
  }, [highlight]);

  useEffect(() => {
    const layer = refs.current.rippleLayer;
    if (!layer) return;
    for (const r of ripples) {
      if (r.id <= refs.current.lastRippleId) continue;
      refs.current.lastRippleId = r.id;
      const node = document.createElement('div');
      node.className = 'ag-ripple';
      node.style.left = `${Math.round(r.x)}px`;
      node.style.top = `${Math.round(r.y)}px`;
      layer.appendChild(node);
      setTimeout(() => node.remove(), 560);
    }
  }, [ripples]);

  useEffect(() => {
    const pill = refs.current.statusPill;
    const text = refs.current.statusText;
    if (!pill || !text) return;
    pill.classList.toggle('visible', statusActive);
    text.textContent = `Antigravity Active: ${statusLabel}`;
  }, [statusActive, statusLabel]);

  return (
    <div
      ref={hostRef}
      data-testid="shadow-cursor-overlay"
      className="pointer-events-none absolute inset-0 z-20"
    />
  );
}
