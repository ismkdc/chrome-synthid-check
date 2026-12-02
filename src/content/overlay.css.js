(function (root) {
  'use strict';

  root.SynthIDCheck = root.SynthIDCheck || {};
  root.SynthIDCheck.OVERLAY_CSS = `
    *, *::before, *::after { box-sizing: border-box; }
    button { font: inherit; }
    [hidden] { display: none !important; }

    .pill,
    .badge {
      position: fixed;
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 240px;
      padding: 6px 10px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.94);
      color: #f8fafc;
      box-shadow: 0 6px 20px rgba(2, 6, 23, 0.38);
      font: 600 12px/1.2 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: transform 120ms ease, filter 120ms ease;
    }

    .pill:hover,
    .badge:hover { filter: brightness(1.12); transform: translateY(-1px); }

    .pill:focus-visible,
    .badge:focus-visible {
      outline: 2px solid #c4b5fd;
      outline-offset: 2px;
    }

    .pill .spark { color: #c4b5fd; font-size: 13px; line-height: 1; }
    .badge .spark { color: var(--badge-color, #c4b5fd); font-size: 13px; line-height: 1; }

    /* "AI detected" stands out: same pill, filled with the status colour. */
    .badge.alert {
      border-color: rgba(255, 255, 255, 0.35);
      background: var(--badge-color, #7c3aed);
      color: #fff;
    }
    .badge.alert .spark { color: #fff; }
    .badge .dot {
      width: 8px;
      height: 8px;
      flex: 0 0 8px;
      border-radius: 50%;
      background: var(--badge-color, #7c3aed);
      box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.12);
    }

    .badge .badge-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .spinner {
      width: 11px;
      height: 11px;
      flex: 0 0 11px;
      border: 2px solid rgba(255, 255, 255, 0.35);
      border-top-color: #fff;
      border-radius: 50%;
      animation: synthid-spin 800ms linear infinite;
    }

    @keyframes synthid-spin { to { transform: rotate(360deg); } }

    .popover {
      position: fixed;
      pointer-events: auto;
      width: 320px;
      max-width: calc(100vw - 24px);
      max-height: min(70vh, 520px);
      overflow: auto;
      padding: 14px;
      border: 1px solid #334155;
      border-radius: 14px;
      background: #0f172a;
      color: #e5e7eb;
      box-shadow: 0 20px 50px rgba(2, 6, 23, 0.55);
      font: 12px/1.5 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }

    .pop-head {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
    }

    .pop-head .dot {
      width: 9px;
      height: 9px;
      flex: 0 0 9px;
      border-radius: 50%;
      background: var(--badge-color, #7c3aed);
    }

    .pop-label {
      flex: 1;
      font-size: 14px;
      font-weight: 700;
      color: #f8fafc;
    }

    .icon-btn {
      border: 0;
      background: transparent;
      color: #94a3b8;
      font-size: 16px;
      line-height: 1;
      cursor: pointer;
      padding: 2px 4px;
      border-radius: 6px;
    }

    .icon-btn:hover { color: #f8fafc; background: rgba(148, 163, 184, 0.15); }

    .pop-confidence,
    .pop-partner {
      margin: 0 0 6px;
      color: #cbd5e1;
    }

    .pop-confidence strong,
    .pop-partner strong { color: #f8fafc; }

    .pop-disclaimer {
      margin: 10px 0;
      padding: 8px 10px;
      border: 1px solid rgba(217, 119, 6, 0.35);
      border-radius: 8px;
      background: rgba(217, 119, 6, 0.12);
      color: #fcd34d;
      font-size: 11px;
      line-height: 1.45;
    }

    .pop-raw {
      margin: 0 0 10px;
      max-height: 150px;
      overflow: auto;
      padding: 8px;
      border: 1px solid #334155;
      border-radius: 8px;
      background: #020617;
      color: #cbd5e1;
      font: 11px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace;
      white-space: pre-wrap;
      word-break: break-word;
    }

    .pop-actions {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
      flex-wrap: wrap;
    }

    .pop-actions button {
      border: 0;
      border-radius: 8px;
      padding: 7px 10px;
      cursor: pointer;
      font-weight: 600;
    }

    .pop-actions .link {
      background: transparent;
      color: #c4b5fd;
    }

    .pop-actions .link:hover { background: rgba(196, 181, 253, 0.12); }

    .pop-actions .primary {
      background: #7c3aed;
      color: #fff;
    }

    .pop-actions .primary:hover { filter: brightness(1.12); }

    .toast {
      position: fixed;
      right: 16px;
      bottom: 16px;
      max-width: min(360px, calc(100vw - 32px));
      pointer-events: auto;
      padding: 10px 12px;
      border: 1px solid #334155;
      border-left: 4px solid var(--badge-color, #7c3aed);
      border-radius: 10px;
      background: rgba(15, 23, 42, 0.96);
      color: #f8fafc;
      box-shadow: 0 12px 30px rgba(2, 6, 23, 0.5);
      font: 12px/1.45 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }

    .live {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }
  `;
})(typeof globalThis !== 'undefined' ? globalThis : this);
