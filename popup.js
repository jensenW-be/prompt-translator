(() => {
  'use strict';

  const DEFAULT_SETTINGS = {
    enabled: true,
    language: 'zh',
    detailLevel: 'standard'
  };

  const VALID_LANGUAGES = new Set(['zh', 'en', 'bilingual']);
  const VALID_DETAILS = new Set(['brief', 'standard', 'detailed']);

  const enabledInput = document.getElementById('pt-enabled');
  const stateBadge = document.getElementById('pt-state-badge');
  const langFieldset = document.getElementById('pt-lang-fieldset');
  const detailFieldset = document.getElementById('pt-detail-fieldset');
  const saveStatus = document.getElementById('pt-save-status');
  const form = document.getElementById('pt-settings-form');

  let statusTimer = null;

  function normalizeSettings(raw) {
    const enabled = typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULT_SETTINGS.enabled;
    const language = VALID_LANGUAGES.has(raw?.language) ? raw.language : DEFAULT_SETTINGS.language;
    const detailLevel = VALID_DETAILS.has(raw?.detailLevel)
      ? raw.detailLevel
      : DEFAULT_SETTINGS.detailLevel;
    return { enabled, language, detailLevel };
  }

  function applySettingsToUI(settings) {
    enabledInput.checked = settings.enabled;
    enabledInput.setAttribute('aria-checked', String(settings.enabled));

    stateBadge.textContent = settings.enabled ? '已启用' : '已关闭';
    stateBadge.dataset.state = settings.enabled ? 'on' : 'off';

    langFieldset.disabled = !settings.enabled;
    detailFieldset.disabled = !settings.enabled;

    const langRadio = form.querySelector(`input[name="language"][value="${settings.language}"]`);
    if (langRadio) langRadio.checked = true;

    const detailRadio = form.querySelector(
      `input[name="detailLevel"][value="${settings.detailLevel}"]`
    );
    if (detailRadio) detailRadio.checked = true;
  }

  function showStatus(message) {
    if (statusTimer) clearTimeout(statusTimer);
    saveStatus.textContent = message;
    saveStatus.dataset.visible = 'true';
    statusTimer = setTimeout(() => {
      saveStatus.dataset.visible = 'false';
    }, 1600);
  }

  function readSettingsFromUI() {
    const langChecked = form.querySelector('input[name="language"]:checked');
    const detailChecked = form.querySelector('input[name="detailLevel"]:checked');
    return normalizeSettings({
      enabled: enabledInput.checked,
      language: langChecked ? langChecked.value : DEFAULT_SETTINGS.language,
      detailLevel: detailChecked ? detailChecked.value : DEFAULT_SETTINGS.detailLevel
    });
  }

  async function loadSettings() {
    try {
      const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
      applySettingsToUI(normalizeSettings(stored));
    } catch (err) {
      console.error('[Prompt Translator] 读取设置失败:', err);
      applySettingsToUI(DEFAULT_SETTINGS);
      showStatus('读取失败');
    }
  }

  async function saveSettings() {
    const next = readSettingsFromUI();
    applySettingsToUI(next);
    try {
      await chrome.storage.local.set(next);
      showStatus('已保存');
    } catch (err) {
      console.error('[Prompt Translator] 保存设置失败:', err);
      showStatus('保存失败');
    }
  }

  form.addEventListener('change', async () => {
    await saveSettings();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    const partial = {};
    if ('enabled' in changes) partial.enabled = changes.enabled.newValue;
    if ('language' in changes) partial.language = changes.language.newValue;
    if ('detailLevel' in changes) partial.detailLevel = changes.detailLevel.newValue;
    if (Object.keys(partial).length > 0) {
      applySettingsToUI(normalizeSettings({ ...readSettingsFromUI(), ...partial }));
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    loadSettings();
  });
})();
