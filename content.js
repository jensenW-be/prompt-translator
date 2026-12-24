(() => {
  'use strict';

  const core = globalThis.PromptTranslatorCore;
  if (!core) {
    console.error('[Prompt Translator] Missing shared PromptTranslatorCore (core.js).');
    return;
  }

  const { DEFAULT_SETTINGS, TYPE_LABELS, normalizeText, normalizeSettings, convertPrompt } = core;

  const CHATGPT_INPUT_SELECTORS = [
    '#prompt-textarea',
    'div.ProseMirror[contenteditable="true"]',
    'textarea[data-id="root"]',
    'form div[contenteditable="true"][role="textbox"]',
    'main div[contenteditable="true"][role="textbox"]',
    'textarea[placeholder*="Ask" i]',
    'textarea[placeholder*="Message" i]',
    'textarea[placeholder*="发送"]',
    'textarea[placeholder*="输入"]',
    'textarea[placeholder*="提问"]'
  ];

  const GEMINI_INPUT_SELECTORS = [
    'rich-textarea div.ql-editor[contenteditable="true"]',
    'div.ql-editor[contenteditable="true"][role="textbox"]',
    'div[contenteditable="true"][aria-label*="prompt" i]',
    'div[contenteditable="true"][aria-label*="Gemini" i]',
    'div[contenteditable="true"][aria-label*="问"]',
    'div[contenteditable="true"][aria-label*="输入"]',
    'rich-textarea textarea',
    'textarea[aria-label*="prompt" i]',
    'textarea[aria-label*="Gemini" i]'
  ];

  const ANCHOR_SELECTORS = [
    'form[data-type="unified-composer"]',
    'form',
    'input-area-v2',
    '.input-area-container',
    '.input-area',
    '[data-testid="composer"]',
    '.text-input-field',
    'rich-textarea'
  ];

  let settings = { ...DEFAULT_SETTINGS };
  let currentInput = null;
  let currentToolbar = null;
  let undoBtn = null;
  let statusEl = null;
  let lastOriginalText = null;
  let statusTimer = null;
  let syncScheduled = false;
  let observer = null;
  let themeObserver = null;
  let floatingListenersBound = false;
  let contextDead = false;

  /* ---------- Settings ---------- */

  function isExtensionContextValid() {
    if (contextDead) return false;
    try {
      return Boolean(chrome?.runtime?.id && chrome?.storage?.local);
    } catch {
      contextDead = true;
      return false;
    }
  }

  async function loadSettings() {
    if (!isExtensionContextValid()) return;
    try {
      const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
      settings = normalizeSettings(stored);
    } catch (err) {
      if (String(err).includes('Extension context invalidated')) {
        contextDead = true;
      }
      settings = { ...DEFAULT_SETTINGS };
    }
  }

  /* ---------- Theme Detection ---------- */

  function parseRgbLuminance(colorStr) {
    const match = colorStr && colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
    if (!match) return null;
    const alpha = match[4] !== undefined ? Number(match[4]) : 1;
    if (alpha < 0.2) return null;
    const r = Number(match[1]) / 255;
    const g = Number(match[2]) / 255;
    const b = Number(match[3]) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function isHostDarkMode() {
    const root = document.documentElement;
    const body = document.body;

    const rootClass = root?.className || '';
    const bodyClass = body?.className || '';
    const themeAttr = (root?.getAttribute('data-theme') || body?.getAttribute('data-theme') || '').toLowerCase();

    if (themeAttr === 'dark') return true;
    if (themeAttr === 'light') return false;
    if (/\b(dark|dark-theme)\b/i.test(`${rootClass} ${bodyClass}`)) return true;
    if (/\b(light|light-theme)\b/i.test(`${rootClass} ${bodyClass}`)) return false;

    const bodyLum = body ? parseRgbLuminance(getComputedStyle(body).backgroundColor) : null;
    if (bodyLum !== null) return bodyLum < 0.45;

    const rootLum = root ? parseRgbLuminance(getComputedStyle(root).backgroundColor) : null;
    if (rootLum !== null) return rootLum < 0.45;

    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function applyToolbarTheme() {
    if (!currentToolbar) return;
    currentToolbar.classList.toggle('pt-theme-dark', isHostDarkMode());
  }

  /* ---------- DOM Input Discovery ---------- */

  function isVisibleElement(el) {
    if (!el || !el.isConnected) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width >= 120 && rect.height >= 18;
  }

  function findInputBySelectors(selectors) {
    for (const selector of selectors) {
      let candidates;
      try {
        candidates = document.querySelectorAll(selector);
      } catch {
        continue;
      }
      for (const el of candidates) {
        if (isVisibleElement(el)) return el;
      }
    }
    return null;
  }

  function findFallbackInput() {
    const candidates = document.querySelectorAll(
      'textarea:not([disabled]):not([readonly]), div[contenteditable="true"]:not([aria-hidden="true"]), [role="textbox"][contenteditable="true"]'
    );
    let best = null;
    let bestScore = -1;
    const halfHeight = window.innerHeight * 0.45;

    for (const el of candidates) {
      if (!isVisibleElement(el)) continue;
      if (el.closest('[data-pt-toolbar="true"]')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 160) continue;
      let score = rect.width;
      if (rect.bottom > halfHeight) score += 500;
      if (el.getAttribute('role') === 'textbox') score += 200;
      if (el.tagName === 'TEXTAREA' || el.isContentEditable) score += 100;
      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }
    return best;
  }

  function findInputElement() {
    const host = location.hostname;
    let el = null;
    if (host.includes('chatgpt.com')) {
      el = findInputBySelectors(CHATGPT_INPUT_SELECTORS);
    } else if (host.includes('gemini.google.com')) {
      el = findInputBySelectors(GEMINI_INPUT_SELECTORS);
    } else {
      el =
        findInputBySelectors(CHATGPT_INPUT_SELECTORS) ||
        findInputBySelectors(GEMINI_INPUT_SELECTORS);
    }
    return el || findFallbackInput();
  }

  function findAnchor(inputEl) {
    for (const selector of ANCHOR_SELECTORS) {
      const candidate = inputEl.closest(selector);
      if (!candidate || candidate === document.body || candidate === document.documentElement) {
        continue;
      }
      const parent = candidate.parentElement;
      if (!parent || parent === document.documentElement) continue;
      const parentStyle = getComputedStyle(parent);
      const isRowFlex =
        (parentStyle.display === 'flex' || parentStyle.display === 'inline-flex') &&
        parentStyle.flexDirection.startsWith('row');
      const isGrid = parentStyle.display === 'grid' || parentStyle.display === 'inline-grid';
      if (!isRowFlex && !isGrid && parentStyle.overflow !== 'hidden') {
        return { anchor: candidate, mode: 'inline' };
      }
    }
    return { anchor: inputEl, mode: 'floating' };
  }

  function positionFloatingToolbar() {
    if (!currentToolbar || currentToolbar.dataset.mode !== 'floating') return;
    const target = currentInput && currentInput.isConnected ? currentInput : findInputElement();
    if (!target) {
      currentToolbar.style.visibility = 'hidden';
      return;
    }
    currentInput = target;
    const rect = target.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      currentToolbar.style.visibility = 'hidden';
      return;
    }
    const barHeight = currentToolbar.offsetHeight || 34;
    const top = Math.max(8, rect.top - barHeight - 8);
    const right = Math.max(12, window.innerWidth - rect.right);
    currentToolbar.style.top = `${top}px`;
    currentToolbar.style.right = `${right}px`;
    currentToolbar.style.left = 'auto';
    currentToolbar.style.visibility = 'visible';
  }

  function bindFloatingListeners() {
    if (floatingListenersBound) return;
    floatingListenersBound = true;
    const onMove = () => {
      if (currentToolbar && currentToolbar.dataset.mode === 'floating') {
        requestAnimationFrame(positionFloatingToolbar);
      }
    };
    window.addEventListener('resize', onMove, { passive: true });
    window.addEventListener('scroll', onMove, { passive: true, capture: true });
  }

  /* ---------- Input Read / Write (Trusted Types Safe) ---------- */

  function readInputText(el) {
    if (!el) return '';
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      return normalizeText(el.value);
    }
    return normalizeText(el.innerText || el.textContent || '');
  }

  function dispatchInputEvents(el, inputType, data) {
    try {
      el.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: false,
          inputType,
          data
        })
      );
    } catch {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function moveCaretToEnd(el) {
    try {
      const sel = window.getSelection();
      if (!sel) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch {
      // Ignore selection errors in detached or restricted nodes
    }
  }

  function writeInputText(el, text) {
    if (!el) return false;
    el.focus();

    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      const proto =
        el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) {
        setter.call(el, text);
      } else {
        el.value = text;
      }
      el.setSelectionRange(text.length, text.length);
      dispatchInputEvents(el, 'insertText', text);
      return true;
    }

    try {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch {
      // Continue to fallback below
    }

    let execOk = false;
    try {
      execOk = document.execCommand('insertText', false, text);
    } catch {
      execOk = false;
    }

    const normalizedTarget = normalizeText(text);
    const targetLines = normalizedTarget.split('\n').filter(Boolean);
    const expectedHead = targetLines[0] || '';
    const expectedTail = targetLines[targetLines.length - 1] || '';
    const actualNow = readInputText(el);
    const headProbe = expectedHead.slice(0, Math.min(20, expectedHead.length));
    const tailProbe = expectedTail.slice(Math.max(0, expectedTail.length - 20));
    const updatedViaExec =
      execOk &&
      (normalizedTarget === ''
        ? actualNow === ''
        : actualNow.includes(headProbe) &&
          actualNow.includes(tailProbe) &&
          actualNow.length >= Math.floor(normalizedTarget.length * 0.8));

    if (updatedViaExec) {
      moveCaretToEnd(el);
      return true;
    }

    // Trusted-Types-safe DOM replacement fallback (never assigns innerHTML)
    const lines = text.split('\n');
    const nodes = lines.map((line) => {
      const p = document.createElement('p');
      if (line.length > 0) {
        p.appendChild(document.createTextNode(line));
      } else {
        p.appendChild(document.createElement('br'));
      }
      return p;
    });
    el.replaceChildren(...nodes);
    moveCaretToEnd(el);
    dispatchInputEvents(el, 'insertFromPaste', null);
    return true;
  }

  /* ---------- UI Injection & Lifecycle ---------- */

  function createIconSvg(paths) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  }

  function showStatus(message, tone = 'neutral', durationMs = 2600) {
    if (!statusEl) return;
    if (statusTimer) clearTimeout(statusTimer);
    statusEl.textContent = message;
    statusEl.dataset.tone = tone;
    if (durationMs > 0) {
      statusTimer = setTimeout(() => {
        if (statusEl) statusEl.textContent = '';
      }, durationMs);
    }
  }

  function handleTranslateClick() {
    const input = currentInput && currentInput.isConnected ? currentInput : findInputElement();
    if (!input) {
      showStatus('未找到输入框', 'warn');
      return;
    }
    currentInput = input;

    const raw = readInputText(input);
    if (!raw) {
      showStatus('请先输入需求内容', 'warn');
      input.focus();
      return;
    }

    lastOriginalText = raw;
    const result = convertPrompt(raw, {
      language: settings.language,
      detailLevel: settings.detailLevel,
      requestType: 'auto'
    });
    writeInputText(input, result.text);

    if (undoBtn) undoBtn.hidden = false;
    showStatus(`已转换 · ${TYPE_LABELS[result.type].zh}`, 'ok');
  }

  function handleUndoClick() {
    if (lastOriginalText === null) return;
    const input = currentInput && currentInput.isConnected ? currentInput : findInputElement();
    if (!input) {
      showStatus('未找到输入框', 'warn');
      return;
    }
    currentInput = input;
    writeInputText(input, lastOriginalText);
    lastOriginalText = null;
    if (undoBtn) undoBtn.hidden = true;
    showStatus('已恢复原文', 'neutral');
  }

  function buildToolbar() {
    const bar = document.createElement('div');
    bar.className = 'pt-toolbar';
    bar.setAttribute('data-pt-toolbar', 'true');
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Prompt Translator 工具栏');

    const status = document.createElement('span');
    status.className = 'pt-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    const group = document.createElement('div');
    group.className = 'pt-toolbar-group';

    const btnConvert = document.createElement('button');
    btnConvert.type = 'button';
    btnConvert.className = 'pt-btn pt-btn-primary';
    btnConvert.setAttribute('aria-label', '转换：将当前输入转换为结构化提示词');
    btnConvert.appendChild(createIconSvg(['M4 7h10', 'M4 12h14', 'M4 17h7', 'm17 14 3 3-3 3']));
    const convertLabel = document.createElement('span');
    convertLabel.textContent = '转换';
    btnConvert.appendChild(convertLabel);
    btnConvert.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      handleTranslateClick();
    });

    const btnUndo = document.createElement('button');
    btnUndo.type = 'button';
    btnUndo.className = 'pt-btn pt-btn-secondary';
    btnUndo.setAttribute('aria-label', '撤销：恢复转换前的原始输入');
    btnUndo.hidden = lastOriginalText === null;
    btnUndo.appendChild(createIconSvg(['M9 14 4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3']));
    const undoLabel = document.createElement('span');
    undoLabel.textContent = '撤销';
    btnUndo.appendChild(undoLabel);
    btnUndo.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      handleUndoClick();
    });

    group.appendChild(btnConvert);
    group.appendChild(btnUndo);
    bar.appendChild(status);
    bar.appendChild(group);

    undoBtn = btnUndo;
    statusEl = status;
    return bar;
  }

  function removeToolbar() {
    document.querySelectorAll('[data-pt-toolbar="true"]').forEach((node) => node.remove());
    currentToolbar = null;
    undoBtn = null;
    statusEl = null;
  }

  function ensureToolbarMounted() {
    if (!settings.enabled) {
      if (currentToolbar) removeToolbar();
      return;
    }

    const inputEl = findInputElement();
    if (!inputEl) {
      if (currentToolbar && currentToolbar.dataset.mode === 'floating') {
        currentToolbar.style.visibility = 'hidden';
      }
      return;
    }

    const { anchor, mode } = findAnchor(inputEl);

    if (
      currentToolbar &&
      currentToolbar.isConnected &&
      currentInput === inputEl &&
      currentToolbar.dataset.mode === mode
    ) {
      applyToolbarTheme();
      if (mode === 'floating') positionFloatingToolbar();
      return;
    }

    removeToolbar();
    currentInput = inputEl;
    const bar = buildToolbar();
    bar.dataset.mode = mode;
    currentToolbar = bar;

    if (mode === 'inline' && anchor.parentElement) {
      anchor.insertAdjacentElement('beforebegin', bar);
    } else {
      bar.dataset.mode = 'floating';
      document.body.appendChild(bar);
      bindFloatingListeners();
      positionFloatingToolbar();
    }

    applyToolbarTheme();
  }

  function scheduleSync() {
    if (syncScheduled) return;
    syncScheduled = true;
    requestAnimationFrame(() => {
      syncScheduled = false;
      ensureToolbarMounted();
    });
  }

  function startObservers() {
    if (observer) return;
    observer = new MutationObserver(() => {
      if (settings.enabled && currentToolbar?.isConnected && currentInput?.isConnected) {
        if (currentToolbar.dataset.mode === 'floating') scheduleSync();
        return;
      }
      scheduleSync();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });

    themeObserver = new MutationObserver(() => applyToolbarTheme());
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'style']
    });
    if (document.body) {
      themeObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ['class', 'data-theme', 'style']
      });
    }

    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyToolbarTheme);
    }
  }

  async function init() {
    await loadSettings();
    if (isExtensionContextValid()) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        const partial = {};
        if ('enabled' in changes) partial.enabled = changes.enabled.newValue;
        if ('language' in changes) partial.language = changes.language.newValue;
        if ('detailLevel' in changes) partial.detailLevel = changes.detailLevel.newValue;
        if (Object.keys(partial).length > 0) {
          settings = normalizeSettings({ ...settings, ...partial });
          ensureToolbarMounted();
        }
      });
    }
    ensureToolbarMounted();
    startObservers();
  }

  init();
})();
