import { useEffect, useRef, useState } from 'react';

// Public embed ID only. It can be replaced per deployment without code changes.
const DEFAULT_WIDGET_ID = '9cf89010035d';
const WIDGET_ID = import.meta.env.VITE_WIDGETFLOW_WIDGET_ID?.trim() || DEFAULT_WIDGET_ID;

declare global {
  interface Window {
    __clearexitWidgetRequested?: boolean;
    WidgetFlow?: {
      open?: (embedId: string) => boolean;
      close?: (embedId: string) => boolean;
    };
  }
}

function loadWidgetScript(): void {
  if (!WIDGET_ID || window.__clearexitWidgetRequested) return;
  window.__clearexitWidgetRequested = true;
  const script = document.createElement('script');
  script.src = 'https://widgetflow.co/widget-loader.js';
  script.async = true;
  script.dataset.widgetId = WIDGET_ID;
  script.dataset.clearexitWidget = 'true';
  document.body.appendChild(script);
}

function findExternalLauncher(): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>(
    '.__wgt_launcher, [data-widgetflow-launcher], [aria-label*="Dokitami ClearExit Help" i]',
  );
  for (const candidate of candidates) {
    if (candidate.dataset.clearexitWidget === 'true') continue;
    const rect = candidate.getBoundingClientRect();
    if (rect.width >= 36 && rect.height >= 36 && rect.bottom > window.innerHeight - 180) return candidate;
  }
  return null;
}

export default function WidgetHelp() {
  const [open, setOpen] = useState(false);
  const [externalReady, setExternalReady] = useState(false);
  const [topic, setTopic] = useState('Blocked clearance');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState('');
  const launcherRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const idle = window.setTimeout(loadWidgetScript, 900);
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (findExternalLauncher()) {
        setExternalReady(true);
        window.clearInterval(timer);
      } else if (Date.now() - started > 7000) {
        window.clearInterval(timer);
      }
    }, 450);
    return () => {
      window.clearTimeout(idle);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && open) {
        setOpen(false);
        launcherRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  function handleLauncher() {
    loadWidgetScript();
    const opened = window.WidgetFlow?.open?.(WIDGET_ID);
    if (opened) {
      setExternalReady(true);
      const started = Date.now();
      const check = window.setInterval(() => {
        if (document.querySelector('.__wgt_panel.__wgt_open')) {
          window.clearInterval(check);
        } else if (Date.now() - started > 3000) {
          window.clearInterval(check);
          setOpen(true);
        }
      }, 250);
      return;
    }
    const external = findExternalLauncher();
    if (external && external !== launcherRef.current) {
      external.click();
      setExternalReady(true);
      return;
    }
    setOpen((value) => !value);
  }

  function prepareHelpRequest() {
    const text = `ClearExit help request\nTopic: ${topic}\n${message.trim() || 'Please help with this clearance.'}`;
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    setSent('Help request copied. Paste it into the widget, WhatsApp or email to HR. No employee or pay data was shared.');
  }

  return (
    <>
      {open && (
        <section className="help-panel" role="dialog" aria-label="Clearance help">
          <div className="help-panel-head">
            <div>
              <p className="eyebrow">Widgetflow, lead capture widgets for websites</p>
              <h2>Clearance help</h2>
            </div>
            <button className="icon-button" type="button" onClick={() => setOpen(false)} aria-label="Close clearance help">
              ×
            </button>
          </div>
          <p className="muted">
            Report a blocked clearance, request IT access removal help, or ask HR about an exit interview.
          </p>
          <label>
            Topic
            <select value={topic} onChange={(event) => setTopic(event.target.value)}>
              <option>Blocked clearance</option>
              <option>IT access removal</option>
              <option>Exit interview booking</option>
              <option>Final pay question</option>
            </select>
          </label>
          <label>
            Message
            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              rows={4}
              placeholder="What is blocked, and who owns the next step?"
            />
          </label>
          <button className="primary-button full" type="button" onClick={prepareHelpRequest}>
            Copy help request
          </button>
          <p className="privacy-note">
            Privacy guard: this panel never sends employee names, pay amounts or clearance records to the widget.
          </p>
          {sent && <p className="success-note" role="status">{sent}</p>}
          <a className="widget-link" href="https://widgetflow.co" target="_blank" rel="noreferrer">
            Powered by Widgetflow, lead capture widgets for websites
          </a>
        </section>
      )}

      <button
        ref={launcherRef}
        className={`widget-launcher ${externalReady ? 'widget-launcher-external-ready' : ''}`}
        type="button"
        onClick={handleLauncher}
        aria-label="Open clearance help widget"
        aria-expanded={open}
      >
        <span className="widget-dot" aria-hidden="true">?</span>
        <span>Clearance help</span>
      </button>
    </>
  );
}
