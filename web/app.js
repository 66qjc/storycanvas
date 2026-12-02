/* StoryCanvas 前端逻辑 —— 原生 JS，无构建步骤 */

const STYLES = [
  { key: 'japanese', label: '日式漫画' },
  { key: 'retro', label: '复古美漫' },
  { key: 'watercolor', label: '水彩绘本' },
  { key: 'noir', label: '黑白电影感' },
  { key: 'cyber', label: '赛博霓虹' },
];

const QUICK_THEMES = [
  '深夜末班地铁，一只流浪猫跟着女孩上了车，它脖子上挂着一把钥匙',
  '废弃观测站里，老机器人陪小机器人等第七次日落',
  '便利店最后一盏灯，收银员和一只会说话的乌鸦打了个赌',
];

const PROVIDERS = {
  custom: {
    name: '自定义服务', note: '适用于自建网关或其他 OpenAI 兼容服务。',
    baseUrl: '', chatModel: '', imageModel: '', chat: [], image: [],
  },
  openai: {
    name: 'OpenAI', note: '同时支持文本与图像。GPT Image 会按能力档案自动处理参考图与返回格式。',
    baseUrl: 'https://api.openai.com/v1', chatModel: 'gpt-4o-mini', imageModel: 'gpt-image-2.6-sunburst',
    chat: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
    image: ['gpt-image-2.6-sunburst', 'gpt-image-2.6-flare', 'gpt-image-1'],
  },
  deepseek: {
    name: 'DeepSeek', note: 'DeepSeek 只提供文本剧本服务。选择后会自动切换为独立图像服务，请另配图像地址与 Key。',
    baseUrl: 'https://api.deepseek.com/v1', chatModel: 'deepseek-chat', imageModel: '',
    chat: ['deepseek-chat', 'deepseek-reasoner'], image: [], textOnly: true,
  },
  zhipu: {
    name: '智谱 AI', note: '支持 GLM 文本与 CogView / GLM Image 出图；该服务不使用参考图编辑端点。',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4', chatModel: 'glm-4-flash', imageModel: 'cogview-4',
    chat: ['glm-4-flash', 'glm-4-plus', 'glm-4-air'], image: ['cogview-4', 'glm-image'],
  },
  qwen: {
    name: '通义千问', note: '使用 DashScope 的 OpenAI 兼容模式；图像尺寸会自动转换为本服务所需格式。',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', chatModel: 'qwen-plus', imageModel: 'wanx2.1-t2i-turbo',
    chat: ['qwen-plus', 'qwen-turbo', 'qwen-max'], image: ['wanx2.1-t2i-turbo', 'wanx2.1-t2i-plus'],
  },
};

const state = {
  cfg: { hasKey: false, hasTextKey: false, hasImageKey: false, imageReady: false, connectionMode: 'shared' },
  demo: [],
  history: [],
  caseIndex: 0,
  story: null,
  controlStory: null,
  lastBatch: null,
  quality: null,
  editing: false,
  style: 'japanese',
  withCards: true,
  busy: false,
  compare: false,
  inspector: 'characters',
  dirty: false,
  preview: null,
  lastFocused: null,
};

const $ = (sel) => document.querySelector(sel);
const el = (id) => document.getElementById(id);
const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;

/* ------------------------------------------------------------------ 工具 */

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function styleLabel(key) {
  const s = STYLES.find((x) => x.key === key);
  return s ? s.label : '日式漫画';
}

function toast(msg, ms = 3200) {
  const old = document.querySelector('.toast');
  if (old) old.remove();
  const node = document.createElement('div');
  node.className = 'toast';
  node.setAttribute('role', 'status');
  node.textContent = msg;
  document.body.appendChild(node);
  setTimeout(() => node.remove(), ms);
}

function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('storycanvas-theme', next); } catch (_) { /* 隐私模式下仅本次生效 */ }
  const btn = el('btnTheme');
  if (btn) btn.setAttribute('aria-label', next === 'dark' ? '切换到浅色主题' : '切换到深色主题');
}

function showBusy(active, text = '正在处理…') {
  el('globalProgress').hidden = !active;
  el('globalProgressText').textContent = text;
  document.body.classList.toggle('is-busy', active);
}

function setInspector(tab) {
  state.inspector = tab;
  document.querySelectorAll('[data-inspector]').forEach((btn) => {
    const active = btn.dataset.inspector === tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.inspector-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === tab + 'Panel');
  });
}

function openInspector(tab) {
  if (tab) setInspector(tab);
  document.body.classList.add('inspector-open');
  el('mobileOverlay').hidden = false;
}

function closeMobilePanels() {
  document.body.classList.remove('nav-open', 'inspector-open');
  el('mobileOverlay').hidden = true;
}

function openModal(id, focusSelector) {
  state.lastFocused = document.activeElement;
  closeComboMenus();
  const modal = el(id);
  modal.hidden = false;
  const focusTarget = focusSelector && modal.querySelector(focusSelector);
  (focusTarget || modal.querySelector('button, input, select, textarea'))?.focus();
}

function closeModal(modal) {
  if (!modal) return;
  modal.hidden = true;
  closeComboMenus();
  if (state.lastFocused && document.contains(state.lastFocused)) state.lastFocused.focus();
}

function closeComboMenus() {
  document.querySelectorAll('.combobox.open').forEach((box) => {
    box.classList.remove('open');
    box.querySelector('.combo-menu').hidden = true;
    box.querySelector('input').setAttribute('aria-expanded', 'false');
  });
}

async function api(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  let data;
  try {
    data = await res.json();
  } catch (e) {
    throw new Error('服务器响应异常（' + res.status + '）');
  }
  if (!data.ok) throw new Error(data.error || '请求失败');
  return data;
}

async function apiGet(path) {
  const res = await fetch(path);
  let data;
  try {
    data = await res.json();
  } catch (e) {
    throw new Error('服务器响应异常（' + res.status + '）');
  }
  if (!data.ok) throw new Error(data.error || '请求失败');
  return data;
}

/* ------------------------------------------------------------------ 初始化 */

async function init() {
  applyTheme(document.documentElement.dataset.theme || 'light');
  renderStyleChips();
  renderQuickThemes();
  bindEvents();
  setInspector('characters');
  updateCharCount();

  try {
    const cfg = await (await fetch('/api/config')).json();
    state.cfg = cfg;
    syncSettingsForm();
    updateModeBadge();
    showModelWarning(cfg.imageModelWarning);
    fillImageOptions(cfg.imageOptions, cfg.imageSize, cfg.imageQuality);
  } catch (e) {
    toast('本地服务未就绪，请先运行 python server.py');
  }

  try {
    const res = await (await fetch('/api/demo')).json();
    state.demo = res.stories || [];
  } catch (e) {
    state.demo = [];
  }
  renderDemoLibrary();

  try {
    const res = await apiGet('/api/history');
    state.history = res.items || [];
  } catch (e) {
    state.history = [];
  }
  renderHistoryLibrary();

  // 没接入模型时，直接展示内置成品，避免打开是一片空白
  const hash = location.hash.replace('#', '');
  if (state.demo.length && (hash === 'compare' || hash === 'branch' || !state.cfg.hasTextKey)) {
    loadDemo(0, { silent: true });
    if (hash === 'compare') openCompare();
    if (hash === 'branch') {
      setView('branch');
      pickBranch(0);
    }
  }
}

function updateModeBadge() {
  const badge = el('modeBadge');
  const hasText = !!state.cfg.hasTextKey;
  const hasImage = !!state.cfg.imageReady;
  badge.className = 'badge ' + (hasText && hasImage ? 'badge-live' : 'badge-demo');
  badge.textContent = hasText && hasImage ? '在线生成' : hasText ? '仅文本就绪' : hasImage ? '仅图像就绪' : '离线演示';
  el('btnModelStatus').classList.toggle('configured', hasText && hasImage);
  el('headerModelName').textContent = hasText || hasImage
    ? `${state.cfg.chatModel || '文本未配'} / ${state.cfg.imageModel || '图像未配'}`
    : '内置故事';
  el('composerModel').textContent = hasText
    ? `文本：${state.cfg.chatModel}${hasImage ? ' · 图像已就绪' : ' · 图像待配置'}`
    : '当前：离线演示 · 不消耗 API';
  el('inspectorModelSummary').textContent = hasImage ? (state.cfg.imageModel || '图像模型已配置') : '图像服务待配置';
  el('inspectorModelDetail').textContent = hasImage
    ? `${state.cfg.connectionMode === 'separate' ? '独立服务' : '统一服务'} · ${state.cfg.imageSize || '自动尺寸'} · ${state.cfg.imageQuality || '默认画质'}`
    : '离线演示不会调用 API';
  el('apiKeyHint').textContent = state.cfg.hasTextKey
    ? '本机已保存文本 Key。留空表示保持不变；新输入会替换旧 Key。'
    : '文本 Key 仅用于文本 Base URL，保存在本机 config.json。';
  el('imageApiKeyHint').textContent = state.cfg.hasImageKey
    ? '本机已保存图像 Key。留空表示保持不变；图像请求不会使用文本 Key。'
    : '图像 Key 仅发送到图像 Base URL，与文本服务独立保存。';
}

function syncSettingsForm() {
  el('cfgBaseUrl').value = state.cfg.baseUrl || '';
  el('cfgChatModel').value = state.cfg.chatModel || '';
  el('cfgImageBaseUrl').value = state.cfg.imageBaseUrl || state.cfg.baseUrl || '';
  el('cfgImageModel').value = state.cfg.imageModel || '';
  el('cfgConnectionMode').value = state.cfg.connectionMode === 'separate' ? 'separate' : 'shared';
  const textHit = Object.entries(PROVIDERS).find(([key, p]) => key !== 'custom' && p.baseUrl === state.cfg.baseUrl);
  el('cfgProvider').value = textHit ? textHit[0] : 'custom';
  const imageBase = state.cfg.connectionMode === 'separate' ? state.cfg.imageBaseUrl : state.cfg.baseUrl;
  const imageHit = Object.entries(PROVIDERS).find(([key, p]) => key !== 'custom' && !p.textOnly && p.baseUrl === imageBase);
  el('cfgImageProvider').value = imageHit ? imageHit[0] : 'custom';
  updateProviderNote();
  updateImageProviderNote();
  updateConnectionMode(false);
}

function updateConnectionMode(announce = true) {
  const separate = el('cfgConnectionMode').value === 'separate';
  el('imageConnectionFields').hidden = !separate;
  el('sharedConnectionNotice').hidden = separate;
  if (!separate) {
    el('cfgImageBaseUrl').value = el('cfgBaseUrl').value.trim();
    if (announce) toast('已切换为统一服务：图像将使用文本服务的地址与 Key。');
  } else if (announce) {
    toast('已切换为分别配置：请为图像服务填写自己的地址与 Key。');
  }
}

function renderDemoLibrary() {
  el('demoCount').textContent = String(state.demo.length);
  if (!state.demo.length) {
    el('demoList').innerHTML = '<p class="nav-empty">暂无演示数据</p>';
    return;
  }
  el('demoList').innerHTML = state.demo.map((item, i) => {
    const story = item.withCards || {};
    const active = state.story && state.story._demo && state.caseIndex === i;
    return `<button class="demo-item${active ? ' active' : ''}" data-demo-index="${i}" type="button" title="${esc(story.theme || story.title)}">
      <span class="demo-thumb">${esc((story.title || '漫').slice(0, 1))}</span>
      <div><b>${esc(story.title || '演示作品')}</b><small>${styleLabel(story.style)} · ${(story.panels || []).length} 格</small></div>
    </button>`;
  }).join('');
}

function showModelWarning(text) {
  const box = el('modelWarning');
  if (!box) return;
  box.hidden = !text;
  box.textContent = text || '';
  if (text) box.className = 'model-warning';
}


function fillImageOptions(opts, size, quality) {
  const sizeSel = el('cfgImageSize');
  const qSel = el('cfgImageQuality');
  if (!sizeSel || !qSel) return;
  const sizes = (opts && opts.sizes && opts.sizes.length) ? [...new Set(opts.sizes)] : ['1024x1024', '1536x1024', '1024x1536'];
  const picked = size || state.cfg.imageSize || sizes[0];
  if (picked && !sizes.includes(picked)) sizes.push(picked);
  sizeSel.innerHTML = sizes.map((s) => {
    const parts = String(s).toLowerCase().split(/[x*]/).map(Number);
    const ratio = parts.length === 2 && parts.every((n) => n > 0)
      ? (parts[0] === parts[1] ? '方形' : parts[0] > parts[1] ? '横版' : '竖版') : '';
    return `<option value="${esc(s)}"${s === picked ? ' selected' : ''}>${esc(s)}${ratio ? ' · ' + ratio : ''}</option>`;
  }).join('');
  const qualities = ['', ...new Set(((opts && opts.qualities) || []).filter(Boolean))];
  const pickedQ = quality != null ? quality : (state.cfg.imageQuality || '');
  if (pickedQ && !qualities.includes(pickedQ)) qualities.push(pickedQ);
  qSel.innerHTML = qualities.map((q) => {
    const labels = { '': '默认（auto）', low: '低 · 快速预览', medium: '中 · 均衡', high: '高 · 精细', hd: 'HD · 高清', standard: '标准', xhigh: '超高', max: '最高' };
    return `<option value="${esc(q)}"${q === pickedQ ? ' selected' : ''}>${esc(labels[q] || q)}</option>`;
  }).join('');
  const note = el('imageCapNote');
  if (note) {
    const bits = [];
    if (opts) bits.push('能力档案：' + opts.family);
    if (opts && !opts.edits) bits.push('不支持参考图锚定，将逐格独立出图');
    if (opts && opts.edits) bits.push('支持参考图锚定');
    if (opts && opts.customSizes) bits.push('支持自定义尺寸');
    note.innerHTML = icon('info') + `<span>${esc(bits.join(' · ') || '选择图像模型后读取能力档案。')}</span>`;
  }
}

async function refreshImageOptions() {
  const model = el('cfgImageModel').value.trim();
  const imageBaseUrl = el('cfgConnectionMode').value === 'separate'
    ? el('cfgImageBaseUrl').value.trim()
    : el('cfgBaseUrl').value.trim();
  el('imageCapNote').innerHTML = icon('info') + '<span>正在读取图像模型能力…</span>';
  try {
    const q = new URLSearchParams({ model, imageBaseUrl });
    const r = await (await fetch('/api/image-options?' + q.toString())).json();
    if (!r.ok) return;
    state.cfg.imageOptions = r.imageOptions;
    fillImageOptions(r.imageOptions, el('cfgImageSize').value, el('cfgImageQuality').value);
    showModelWarning(r.imageModelWarning);
  } catch (e) {
    el('imageCapNote').innerHTML = icon('info') + '<span>暂时无法读取能力档案，保存时仍会按当前模型处理。</span>';
  }
}

function updateProviderNote() {
  const preset = PROVIDERS[el('cfgProvider').value] || PROVIDERS.custom;
  el('providerNote').textContent = preset.note;
}

function updateImageProviderNote() {
  const preset = PROVIDERS[el('cfgImageProvider').value] || PROVIDERS.custom;
  el('imageProviderNote').textContent = preset.note;
}

function applyProviderPreset(key) {
  const preset = PROVIDERS[key] || PROVIDERS.custom;
  updateProviderNote();
  if (key === 'custom') return;
  el('cfgBaseUrl').value = preset.baseUrl;
  el('cfgChatModel').value = preset.chatModel;
  if (preset.textOnly) {
    el('cfgConnectionMode').value = 'separate';
    updateConnectionMode(false);
    el('cfgImageProvider').value = 'custom';
    updateImageProviderNote();
    el('cfgImageModel').value = '';
    toast('DeepSeek 不提供图像模型，请在下方配置独立图像服务。', 5000);
  } else {
    el('cfgImageProvider').value = key;
    updateImageProviderNote();
    el('cfgImageBaseUrl').value = preset.baseUrl;
    el('cfgImageModel').value = preset.imageModel;
    if (el('cfgConnectionMode').value === 'shared') updateConnectionMode(false);
  }
  closeComboMenus();
  refreshImageOptions();
}

function applyImageProviderPreset(key) {
  const preset = PROVIDERS[key] || PROVIDERS.custom;
  updateImageProviderNote();
  if (key === 'custom') return;
  el('cfgConnectionMode').value = 'separate';
  updateConnectionMode(false);
  el('cfgImageBaseUrl').value = preset.baseUrl;
  el('cfgImageModel').value = preset.imageModel;
  refreshImageOptions();
}

function presetForField(type) {
  const selector = type === 'chat' ? 'cfgProvider' : 'cfgImageProvider';
  const field = type === 'chat' ? 'cfgBaseUrl' : 'cfgImageBaseUrl';
  const selected = PROVIDERS[el(selector).value] || PROVIDERS.custom;
  if (el(selector).value !== 'custom') return selected;
  const base = el(field).value.trim();
  return Object.values(PROVIDERS).find((p) => p.baseUrl && p.baseUrl === base && (type === 'chat' || !p.textOnly)) || selected;
}

function modelSuggestions(type) {
  const preset = presetForField(type);
  const input = el(type === 'chat' ? 'cfgChatModel' : 'cfgImageModel');
  return [...new Set([input.value.trim(), ...(preset[type] || [])].filter(Boolean))];
}

function renderComboMenu(type, filter = '') {
  const menu = el(type === 'chat' ? 'chatModelMenu' : 'imageModelMenu');
  const normalized = filter.trim().toLowerCase();
  const values = modelSuggestions(type).filter((value) => value.toLowerCase().includes(normalized));
  menu.innerHTML = values.length
    ? values.map((value) => `<button class="combo-option" type="button" role="option" data-model-type="${type}" data-model-value="${esc(value)}"><span>${esc(value)}</span><small>使用</small></button>`).join('')
    : '<div class="combo-empty">无匹配预设，可直接输入自定义模型名</div>';
}

function toggleComboMenu(type, showAll = true) {
  const input = el(type === 'chat' ? 'cfgChatModel' : 'cfgImageModel');
  const box = input.closest('.combobox');
  const willOpen = !box.classList.contains('open');
  closeComboMenus();
  if (!willOpen && showAll) return;
  renderComboMenu(type, showAll ? '' : input.value);
  box.classList.add('open');
  box.querySelector('.combo-menu').hidden = false;
  input.setAttribute('aria-expanded', 'true');
  if (showAll) requestAnimationFrame(() => box.querySelector('.combo-menu').scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
}

function chooseModelSuggestion(btn) {
  const type = btn.dataset.modelType;
  const input = el(type === 'chat' ? 'cfgChatModel' : 'cfgImageModel');
  input.value = btn.dataset.modelValue || '';
  closeComboMenus();
  input.focus();
  if (type === 'image') refreshImageOptions();
}

function renderStyleChips() {
  const box = el('styleChips');
  box.innerHTML = STYLES.map(
    (s) => `<button type="button" class="style-chip${s.key === state.style ? ' active' : ''}" data-style="${s.key}">${s.label}</button>`
  ).join('');
  box.querySelectorAll('.style-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.style = btn.dataset.style;
      renderStyleChips();
    });
  });
}

function renderQuickThemes() {
  const box = el('quickThemes');
  box.innerHTML = '<span>试试</span>' + QUICK_THEMES.map(
    (t) => `<button type="button" data-theme="${esc(t)}">${esc(t.slice(0, 12))}…</button>`
  ).join('');
  box.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => {
      el('themeInput').value = b.dataset.theme;
      el('themeInput').focus();
    });
  });
}

/* ------------------------------------------------------------------ 事件 */

function bindEvents() {
  el('btnGenerate').addEventListener('click', generate);
  el('btnDemo')?.addEventListener('click', () => loadDemo(0));
  el('btnSettings').addEventListener('click', openSettings);
  el('btnModelStatus').addEventListener('click', openSettings);
  el('btnInspectorSettings').addEventListener('click', openSettings);
  el('btnSaveCfg').addEventListener('click', saveConfig);
  el('btnTest').addEventListener('click', testConnection);
  el('cfgProvider').addEventListener('change', (e) => applyProviderPreset(e.target.value));
  el('cfgImageProvider').addEventListener('change', (e) => applyImageProviderPreset(e.target.value));
  el('cfgConnectionMode').addEventListener('change', () => { updateConnectionMode(); refreshImageOptions(); });
  el('cfgImageModel').addEventListener('change', refreshImageOptions);
  el('cfgBaseUrl').addEventListener('change', () => {
    if (el('cfgConnectionMode').value === 'shared') el('cfgImageBaseUrl').value = el('cfgBaseUrl').value.trim();
    refreshImageOptions();
  });
  el('cfgImageBaseUrl').addEventListener('change', refreshImageOptions);

  el('btnTheme').addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });
  el('btnNav').addEventListener('click', () => {
    document.body.classList.add('nav-open');
    el('mobileOverlay').hidden = false;
  });
  el('btnInspector').addEventListener('click', () => openInspector());
  el('btnCloseInspector').addEventListener('click', closeMobilePanels);
  el('mobileOverlay').addEventListener('click', closeMobilePanels);
  el('btnNewStory').addEventListener('click', () => {
    closeMobilePanels();
    setView('composer');
    el('themeInput').focus();
    el('themeInput').select();
  });
  el('brandHome').addEventListener('click', (e) => { e.preventDefault(); setView('composer'); });

  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });
  document.querySelectorAll('[data-inspector]').forEach((btn) => {
    btn.addEventListener('click', () => setInspector(btn.dataset.inspector));
  });
  el('demoList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-demo-index]');
    if (!btn) return;
    closeMobilePanels();
    loadDemo(Number(btn.dataset.demoIndex));
  });

  el('historyList').addEventListener('click', (e) => {
    const del = e.target.closest('[data-history-del]');
    if (del) { deleteHistory(del.dataset.historyDel, del.dataset.historyTitle); return; }
    const btn = e.target.closest('[data-history-id]');
    if (!btn) return;
    closeMobilePanels();
    loadHistory(btn.dataset.historyId);
  });

  document.querySelectorAll('[data-combo]').forEach((btn) => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); toggleComboMenu(btn.dataset.combo, true); });
  });
  ['chat', 'image'].forEach((type) => {
    const input = el(type === 'chat' ? 'cfgChatModel' : 'cfgImageModel');
    input.addEventListener('input', () => toggleComboMenu(type, false));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!input.closest('.combobox').classList.contains('open')) toggleComboMenu(type, true);
        input.closest('.combobox').querySelector('.combo-option')?.focus();
      }
    });
  });

  el('btnToggleKey').addEventListener('click', () => {
    const input = el('cfgApiKey');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    el('btnToggleKey').innerHTML = icon(show ? 'eye-off' : 'eye');
    el('btnToggleKey').setAttribute('aria-label', show ? '隐藏文本 API Key' : '显示文本 API Key');
  });
  el('btnToggleImageKey').addEventListener('click', () => {
    const input = el('cfgImageApiKey');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    el('btnToggleImageKey').innerHTML = icon(show ? 'eye-off' : 'eye');
    el('btnToggleImageKey').setAttribute('aria-label', show ? '隐藏图像 API Key' : '显示图像 API Key');
  });
  el('btnCopyPrompt').addEventListener('click', copyPrompt);

  document.querySelectorAll('[data-close]').forEach((b) => {
    b.addEventListener('click', (e) => closeModal(e.target.closest('.modal')));
  });
  document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => { if (e.target === m) closeModal(m); });
  });

  el('themeInput').addEventListener('input', updateCharCount);
  el('themeInput').addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') generate();
  });
  el('cardToggle').addEventListener('change', (e) => { state.withCards = e.target.checked; });

  el('stage').addEventListener('click', onStageClick);
  el('stage').addEventListener('input', onStageInput);
  el('stage').addEventListener('change', onStageInput);
  el('qualityReport').addEventListener('click', onStageClick);

  document.addEventListener('click', (e) => {
    const option = e.target.closest('[data-model-value]');
    if (option) { chooseModelSuggestion(option); return; }
    if (!e.target.closest('.combobox')) closeComboMenus();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const modal = [...document.querySelectorAll('.modal')].reverse().find((m) => !m.hidden);
      if (modal) closeModal(modal);
      else { closeComboMenus(); closeMobilePanels(); }
    }
    if (e.key === 'Tab') trapModalFocus(e);
  });
}

function updateCharCount() {
  el('charCount').textContent = `${el('themeInput').value.length} / 600 字`;
}

function trapModalFocus(e) {
  const modal = [...document.querySelectorAll('.modal')].reverse().find((m) => !m.hidden);
  if (!modal) return;
  const items = [...modal.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')]
    .filter((node) => node.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

/* ------------------------------------------------------------------ 设置 */

function openSettings() {
  syncSettingsForm();
  fillImageOptions(state.cfg.imageOptions, state.cfg.imageSize, state.cfg.imageQuality);
  el('testResult').textContent = '';
  el('testResult').className = 'test-result';
  openModal('settingsModal', '#cfgProvider');
}

function configPayload() {
  const connectionMode = el('cfgConnectionMode').value === 'separate' ? 'separate' : 'shared';
  return {
    connectionMode,
    baseUrl: el('cfgBaseUrl').value.trim(),
    apiKey: el('cfgApiKey').value.trim(),
    chatModel: el('cfgChatModel').value.trim(),
    imageBaseUrl: connectionMode === 'separate' ? el('cfgImageBaseUrl').value.trim() : el('cfgBaseUrl').value.trim(),
    imageApiKey: connectionMode === 'separate' ? el('cfgImageApiKey').value.trim() : '',
    imageModel: el('cfgImageModel').value.trim(),
    imageSize: el('cfgImageSize').value,
    imageQuality: el('cfgImageQuality').value,
  };
}

function setConfigBusy(busy) {
  el('btnTest').disabled = busy;
  el('btnSaveCfg').disabled = busy;
  el('btnTest').textContent = busy ? '正在测试…' : '测试连通';
}

function applyConfigResponse(data) {
  const payload = configPayload();
  Object.assign(state.cfg, payload, data, {
    hasKey: data.hasKey,
    hasTextKey: data.hasTextKey ?? data.hasKey,
    hasImageKey: data.hasImageKey ?? false,
    imageReady: data.imageReady ?? false,
    imageOptions: data.imageOptions || state.cfg.imageOptions,
  });
  delete state.cfg.apiKey;
  delete state.cfg.imageApiKey;
  fillImageOptions(state.cfg.imageOptions, payload.imageSize, payload.imageQuality);
  updateModeBadge();
  showModelWarning(data.imageModelWarning);
}

async function saveConfig() {
  const payload = configPayload();
  if ((payload.apiKey || state.cfg.hasTextKey) && (!payload.baseUrl || !payload.chatModel)) {
    el('testResult').className = 'test-result err';
    el('testResult').textContent = '请至少填写文本 Base URL 和文本模型。';
    return;
  }
  if (payload.connectionMode === 'separate' && (payload.imageApiKey || state.cfg.hasImageKey) && (!payload.imageBaseUrl || !payload.imageModel)) {
    el('testResult').className = 'test-result err';
    el('testResult').textContent = '请至少填写图像 Base URL 和图像模型。';
    return;
  }
  setConfigBusy(true);
  try {
    const data = await api('/api/config', payload);
    applyConfigResponse(data);
    closeModal(el('settingsModal'));
    el('cfgApiKey').value = '';
    el('cfgImageApiKey').value = '';
    const warn = data.imageModelWarning ? '；注意：' + data.imageModelWarning : '';
    const msg = data.hasTextKey && data.imageReady ? '文本与图像服务均已配置' :
      data.hasTextKey ? '文本已配置，图像服务仍待补全' :
      data.imageReady ? '图像已配置，文本服务仍待补全' : '配置已保存，请补全服务地址、Key 与模型';
    toast(msg + warn, 6000);
  } catch (e) {
    el('testResult').className = 'test-result err';
    el('testResult').textContent = '保存失败：' + e.message;
  } finally {
    setConfigBusy(false);
  }
}

async function testConnection() {
  const box = el('testResult');
  const payload = configPayload();
  if (!payload.baseUrl || !payload.chatModel || (!payload.apiKey && !state.cfg.hasTextKey)) {
    box.className = 'test-result err';
    box.textContent = '测试前请填写文本 Base URL、文本模型和文本 API Key。';
    return;
  }
  setConfigBusy(true);
  box.className = 'test-result';
  box.textContent = '正在保存双服务配置并测试文本接口…';
  try {
    const saved = await api('/api/config', payload);
    applyConfigResponse(saved);
    const r = await api('/api/test', {});
    box.className = 'test-result ok';
    box.textContent = '文本接口连通正常：' + (r.reply || '就绪') + '。图像连接已保存，但未实际生成付费图片。';
    showModelWarning(r.imageModelWarning);
    el('cfgApiKey').value = '';
    el('cfgImageApiKey').value = '';
  } catch (e) {
    box.className = 'test-result err';
    box.textContent = '测试失败：' + e.message;
  } finally {
    setConfigBusy(false);
  }
}

/* ------------------------------------------------------------------ 生成 */

async function generate() {
  if (state.busy) return;
  const theme = el('themeInput').value.trim();
  if (!theme) {
    toast('先写一个主题，一句话就行');
    el('themeInput').focus();
    return;
  }
  if (!state.cfg.hasTextKey) {
    openSettings();
    toast('生成剧本需要配置文本服务；没有 Key 也可以载入内置演示。');
    return;
  }

  state.busy = true;
  showBusy(true, '正在编排故事与四格分镜…');
  state.compare = false;
  const btn = el('btnGenerate');
  btn.disabled = true;
  btn.querySelector('.spinner').hidden = false;
  const setText = (t) => { btn.querySelector('.btn-text').textContent = t; };

  try {
    setText('编排分镜…');
    const plan = await api('/api/plan', {
      theme,
      style: state.style,
      withCards: state.withCards,
    });
    state.story = plan.story;
    state.theme = theme;
    state.controlStory = null;
    state.lastBatch = null;
    state.quality = plan.quality || null;
    state.story.panels.forEach((p) => { p._state = 'idle'; });
    state.editing = true;
    state.dirty = false;
    syncNavigation('script');
    render();
    setText('生成分镜剧本');
    toast('剧本已生成。先改角色、对白和分镜，再点「确认并绘制」。');
    saveHistory({ silent: true });
  } catch (e) {
    toast('生成失败：' + e.message, 6000);
    setText('生成分镜剧本');
  } finally {
    state.busy = false;
    showBusy(false);
    btn.disabled = false;
    btn.querySelector('.spinner').hidden = true;
  }
}

async function drawPanel(story, idx) {
  const panel = story.panels[idx];
  if (!panel) return;
  panel._state = 'drawing';
  showBusy(true, `正在绘制第 ${idx + 1} 格…`);
  updatePanelMedia(story, idx, { branch: false });
  try {
    const body = { story, panel };
    const refUrls = referenceUrlsForPanel(story, panel, idx);
    if (refUrls.length) body.refUrls = refUrls;
    const r = await api('/api/draw', body);
    panel.image = r.url;
    panel._anchored = !!r.anchored;
    panel.referencesUsed = r.referencesUsed || [];
    panel._notes = r.notes || [];
    panel._stale = false;
    panel._state = 'idle';
  } catch (e) {
    panel._state = 'error';
    panel._error = e.message;
    toast('第 ' + (idx + 1) + ' 格绘制失败：' + e.message, 6000);
  }
  updatePanelMedia(story, idx, { branch: false });
  if (!state.busy) {
    showBusy(false);
    saveHistory({ silent: true });
  }
}

/* ------------------------------------------------------------------ 渲染 */

function syncNavigation(view) {
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
}

function setView(view) {
  closeMobilePanels();
  if (view === 'composer') {
    syncNavigation('composer');
    el('composerSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (!state.story) {
    syncNavigation('composer');
    toast('先输入主题生成分镜，或打开一部演示作品。');
    el('composerSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (view === 'compare') { openCompare(); return; }
  state.compare = false;
  state.editing = view === 'script';
  render();
  syncNavigation(view);
  requestAnimationFrame(() => {
    if (view === 'branch') {
      const target = document.querySelector('.branches, .branch-result');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else toast('当前故事还没有剧情分支。');
    } else {
      el('stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
}

function openCompare() {
  if (!state.story) { setView('canvas'); return; }
  closeMobilePanels();
  state.editing = false;
  state.compare = true;
  render();
  syncNavigation('compare');
  requestAnimationFrame(() => el('stage').scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

function render() {
  const stage = el('stage');
  const story = state.story;
  if (!story) {
    stage.innerHTML = emptyStateHTML();
    document.body.classList.remove('compare-view');
    el('topProjectTitle').textContent = '未命名创作';
    bindEmpty();
    renderRail(null);
    return;
  }

  el('topProjectTitle').textContent = story.title || '未命名创作';
  const demoCase = state.demo[state.caseIndex];
  const isDemo = story._demo === true;
  const demoPair = isDemo && !!(demoCase && demoCase.withoutCards && demoCase.withCards);
  const canCompare = demoPair || !!state.controlStory;
  const canControl = !isDemo && !!state.cfg.imageReady && !!(story.panels || []).some((p) => p.image);

  const useControl = !!state.controlStory;
  const left = useControl ? story : (demoPair ? demoCase.withCards : story);
  const right = useControl ? state.controlStory : (demoPair ? demoCase.withoutCards : null);
  let html = storyHeadHTML(story, { canCompare, isDemo, canControl });

  if (state.editing) {
    html += scriptEditorHTML(story);
  } else if (state.compare) {
    html += canCompare
      ? `<div class="compare-grid">${compareColumn(left, true)}${compareColumn(right, false)}</div>`
      : compareEmptyHTML(story, canControl);
  } else {
    html += pagesHTML(story);
    html += branchesHTML(story);
    if (story._branchDone) html += branchResultHTML(story);
  }

  stage.innerHTML = html;
  document.body.classList.toggle('compare-view', state.compare && !state.editing);
  renderRail(state.compare && canCompare && !state.editing ? left : story);
  syncNavigation(state.editing ? 'script' : state.compare ? 'compare' : 'canvas');
}
function pagesHTML(story) {
  return pageGroups(story).map(([page, items]) => {
    const pending = items.some(({ panel }) => !panel.image || panel._stale);
    let action = `<span class="status-chip done">${icon('check')}本页已完成</span>`;
    if (pending) {
      action = `<button class="mini-btn accent" data-act="draw-page" data-page="${page}" type="button"${state.busy ? ' disabled' : ''}>${icon('image')}${story._demo && !state.cfg.imageReady ? '接入图像服务绘制' : '生成本页'}</button>`;
    }
    return `<section class="page-group" data-page="${page}">
      <header class="page-head">
        <div class="page-title"><span class="page-kicker">整页 · 上下四格</span><span class="page-status">${esc(pageStatus(items))}</span></div>
        <div class="page-actions">${action}</div>
      </header>
      <div class="panels page-panels">${items.map(({ panel, index }) => panelHTML(story, panel, index)).join('')}</div>
    </section>`;
  }).join('');
}

function emptyStateHTML() {
  return `<div class="empty" id="emptyState">
    <div class="empty-frame">
      <div class="empty-grid"><span></span><span></span><span></span><span></span></div>
      <h2>四个格子，等你填。</h2>
      <p>没有 API Key 也可以先浏览内置作品，体验完整的分镜、分支与对照流程。</p>
      <button class="button secondary" id="btnDemo2" type="button">浏览演示作品</button>
    </div>
  </div>`;
}

function bindEmpty() {
  const b = el('btnDemo2');
  if (b) b.addEventListener('click', () => loadDemo(0));
}

function storyHeadHTML(story, opts = {}) {
  const pending = (story.panels || []).filter((p) => !p.image || p._stale).length;
  const total = (story.panels || []).length;
  const tools = [
    `<button class="button secondary small" data-act="prompt-all" type="button">${icon('code')}提示词</button>`,
    `<button class="button secondary small" data-act="export" type="button">${icon('download')}导出</button>`,
  ];
  if (!opts.isDemo) tools.push(`<button class="button secondary small" data-act="save-history" type="button" title="保存当前作品到历史">${icon('book')}保存</button>`);
  if (state.demo.length > 1 && opts.isDemo && !state.editing) tools.push(`<button class="button ghost small" data-act="next-demo" type="button">${icon('refresh')}下一部</button>`);
  if (pending && !state.editing) tools.push(`<button class="button primary small" data-act="draw-pending" type="button"${state.busy ? ' disabled' : ''}>${icon('image')}绘制 ${pending} 格</button>`);
  const progress = state.editing ? (state.dirty ? '剧本有未重算的修改' : '剧本编辑模式') : state.compare ? '同剧本 · 仅切换角色设定卡' : `<b>${total - pending} / ${total}</b> 格画稿完成`;
  const batch = state.lastBatch ? `<p class="draw-stat">本批绘制 ${state.lastBatch.drawn} / ${state.lastBatch.total} 格，复用 ${state.lastBatch.total - state.lastBatch.drawn} 格已有画稿。</p>` : '';
  return `<div class="story-head">
    <div class="story-title-row"><div class="story-heading">
      <p class="story-kicker"><span class="live-dot"></span>${story._demo ? '预生成演示' : '在线创作'}<span>·</span>${story.withCards ? '角色设定已锁定' : '无角色设定卡'}<span>·</span>${styleLabel(story.style)}</p>
      <h2>${esc(story.title)}</h2><p class="logline">${esc(story.logline || '')}</p>
    </div><div class="story-actions">${tools.join('')}</div></div>
    <div class="story-toolbar"><div class="view-switch" role="tablist">
      <button class="view-tab${!state.editing && !state.compare ? ' active' : ''}" data-act="view-canvas" type="button">${icon('grid')}分镜画布</button>
      <button class="view-tab${state.editing ? ' active' : ''}" data-act="view-script" type="button">${icon('script')}剧本编辑</button>
      <button class="view-tab${state.compare ? ' active' : ''}" data-act="view-compare" type="button">${icon('compare')}对照实验</button>
    </div><span class="story-progress">${progress}</span></div>${batch}
  </div>`;
}

function compareEmptyHTML(story, canControl) {
  const button = story._demo ? '<button class="button secondary" data-act="first-demo" type="button">查看有对照组的演示</button>'
    : canControl ? `<button class="button primary" data-act="control" type="button"${state.busy ? ' disabled' : ''}>${icon('compare')}生成同剧本对照组</button>`
    : '<button class="button secondary" data-act="view-canvas" type="button">先完成主线四格</button>';
  const text = story._demo ? '当前演示没有预生成的无卡对照组。第一部演示提供完整对照，也可以接入模型生成真实对照。'
    : '复制主线剧本，仅关闭角色设定卡与参考图，场景、镜头和对白保持一致。';
  return `<section class="compare-empty"><div>${icon('compare')}<h3>还没有可对比的画稿</h3><p>${text}</p>${button}</div></section>`;
}

function legacyStoryHeadHTML(story, opts = {}) {
  const tools = [];
  tools.push('<button class="mini-btn" data-act="prompt-all" type="button">查看提示词</button>');
  tools.push('<button class="mini-btn" data-act="export" type="button">导出 JSON</button>');
  tools.push(`<button class="mini-btn" data-act="edit-toggle" type="button">${state.editing ? '退出编辑' : '编辑剧本'}</button>`);
  if (opts.canCompare && !state.editing) {
    tools.push(`<button class="mini-btn" data-act="compare" type="button">${state.compare ? '退出对比' : '对比：有 / 无设定卡'}</button>`);
  }
  if (opts.canControl && !state.editing) {
    tools.push(`<button class="mini-btn" data-act="control" type="button"${state.busy ? ' disabled' : ''}>${state.controlStory ? '重新生成对照组' : '生成对照组（同剧本）'}</button>`);
  }
  if (state.demo.length > 1 && opts.isDemo && !state.editing) {
    tools.push(`<button class="mini-btn" data-act="next-demo" type="button">换一个短故事</button>`);
  }
  const pending = (story.panels || []).filter((p) => !p.image || p._stale).length;
  const batch = state.lastBatch
    ? `<p class="draw-stat">本批绘制 ${state.lastBatch.drawn} / ${state.lastBatch.total} 格，节省 ${state.lastBatch.total - state.lastBatch.drawn} 次出图调用。</p>`
    : '';
  const mode = story._demo ? '预生成演示 · ' : '';
  return `<div class="story-head">
    <p class="kicker">${mode}${story.withCards ? '角色设定卡已锁定' : '对照组 · 无设定卡'} · ${styleLabel(story.style)}${pending ? ' · ' + pending + ' 格待绘制' : ''}</p>
    <h2>${esc(story.title)}</h2>
    <p class="logline">${esc(story.logline || '')}</p>
    <div class="story-tools">${tools.join('')}</div>
    ${qualityHTML()}
    ${batch}
  </div>`;
}

function qualityHTML() {
  const q = state.quality;
  if (!q) return `<div class="quality-empty">${icon('check')}<p>生成或重算剧本后，这里会检查结构、对白预算、角色白名单与镜头多样性。</p></div>`;
  const cls = q.errors.length ? 'bad' : q.warnings.length ? 'warn' : 'ok';
  const issues = [...q.errors, ...q.warnings].slice(0, 12);
  const list = issues.map((item) => {
    const content = `<code>${esc(item.code)}</code>${item.panel ? '第 ' + item.panel + ' 格：' : ''}${esc(item.message)}`;
    const error = q.errors.includes(item);
    return `<li>${item.panel ? `<button class="quality-issue ${error ? 'err' : 'warn'}" data-act="quality-jump" data-panel="${item.panel}" type="button">${content}</button>` : `<div class="quality-issue ${error ? 'err' : 'warn'}">${content}</div>`}</li>`;
  }).join('');
  const stats = q.stats || {};
  const headline = q.errors.length ? `${q.errors.length} 个问题阻止绘制` : q.warnings.length ? `${q.warnings.length} 条建议需要留意` : '结构与预算检查通过';
  return `<section class="quality ${cls}"><div class="quality-summary"><span>${icon(q.errors.length ? 'info' : 'check')}</span><div><b>${headline}</b><small>${stats.bubbles || 0} 个气泡 · ${stats.dialogueChars || 0} 字 · ${stats.distinctShotScales || 0} 种景别</small></div></div>${list ? `<ul class="quality-list">${list}</ul>` : '<p class="quality-pass">可以进入绘制。点击问题可定位到对应分镜。</p>'}</section>`;
}

function legacyQualityHTML() {
  const q = state.quality;
  if (!q) return '';
  const cls = q.errors.length ? 'bad' : q.warnings.length ? 'warn' : 'ok';
  const issues = [...q.errors, ...q.warnings].slice(0, 8);
  const list = issues
    .map((item) =>
      `<li class="${q.errors.includes(item) ? 'err' : 'warn'}"><code>${esc(item.code)}</code>${item.panel ? '第 ' + item.panel + ' 格：' : ''}${esc(item.message)}</li>`
    )
    .join('');
  const stats = q.stats || {};
  return `<section class="quality ${cls}">
    <div class="quality-head">
      <b>质量检查</b>
      <span>${q.errors.length} 错误 · ${q.warnings.length} 警告 · ${stats.bubbles || 0} 泡 · ${stats.dialogueChars || 0} 字 · ${stats.distinctShotScales || 0} 种景别</span>
    </div>
    ${list ? `<ul>${list}</ul>` : '<p class="quality-pass">结构与预算通过，可以绘制。</p>'}
  </section>`;
}

function cleanField(v) {
  const s = String(v || '').trim();
  return /^(none|no clothes|n\/a|-)$/i.test(s) ? '' : s;
}

function pageGroups(story) {
  // 四格统一拼在同一页：上下四格整页展示，不再按格独立分页演示。
  const items = (story.panels || []).map((panel, index) => ({ panel, index }));
  return items.length ? [[1, items]] : [];
}

function referenceAssetsForPanel(story, panel) {
  const wanted = new Set((panel.referenceIds || []).map((id) => String(id)));
  const assets = [];
  (story.characters || []).forEach((character) => {
    (character.referenceImages || []).forEach((asset) => {
      if (asset && asset.locked === true && wanted.has(String(asset.id)) && asset.url) {
        assets.push(asset.url);
      }
    });
  });
  return assets;
}

function referenceUrlsForPanel(story, panel, index) {
  const explicit = referenceAssetsForPanel(story, panel);
  if (explicit.length) return explicit;
  if (story.withCards && index > 0 && story.panels[0] && story.panels[0].image) {
    return [story.panels[0].image];
  }
  return [];
}

function pageStatus(items) {
  const done = items.filter(({ panel }) => panel.image && !panel._stale).length;
  const failed = items.filter(({ panel }) => panel._state === 'error').length;
  return failed ? `失败 ${failed} 格` : `${done} / ${items.length} 格完成`;
}

function panelHTML(story, panel, i, opts = {}) {
  const compact = !!opts.compact;
  const scope = opts.scope || (opts.branch ? 'branch' : 'main');
  const num = panel.index || i + 1;
  const drawing = panel._state === 'drawing';
  const err = panel._state === 'error';
  const stale = panel._stale && panel.image;
  let media = '';
  if (panel.image) {
    media = `<img src="${esc(panel.image)}" alt="第 ${num} 格画稿，点击预览" loading="lazy" data-act="preview" data-idx="${i}" data-scope="${scope}" title="点击预览画稿">`;
  } else if (drawing) {
    media = `<div class="panel-skeleton drawing"><div class="skeleton-content">${icon('image')}<span>正在绘制第 ${num} 格</span><small>${story.withCards ? '角色锁与连续性信息已注入提示词' : '正在按当前画面提示词出图'}</small></div></div>`;
  } else if (err) {
    media = `<div class="panel-skeleton error"><div class="skeleton-content">${icon('info')}<span>绘制失败</span><small>${esc(panel._error || '')}</small><button class="mini-btn" data-act="retry" data-idx="${i}" data-scope="${scope}" type="button">重试本格</button></div></div>`;
  } else {
    media = `<div class="panel-skeleton"><div class="skeleton-content">${icon('grid')}<span>待绘制</span><small>确认剧本后生成这一格</small></div></div>`;
  }

  const dialogue = (panel.dialogue || []).filter((d) => String(d.text || '').trim());
  const corner = panel.negativeSpace || 'top-left';
  const bubbles = `<div class="balloon-layer corner-${corner}">` + dialogue.slice(0, 3).map((d) => {
    const type = d.bubble || 'speech';
    const cls = 'bubble' + (type !== 'speech' ? ' ' + type : '');
    const speaker = d.bubble !== 'narration' && d.speaker ? `<span class="sp">${esc(d.speaker)}</span>` : '';
    return `<div class="${cls}">${speaker}${esc(d.text)}</div>`;
  }).join('') + (dialogue.length > 3 ? `<div class="bubble more">还有 ${dialogue.length - 3} 条未显示</div>` : '') + '</div>';
  const sfx = panel.sfx ? `<div class="sfx">${esc(panel.sfx)}</div>` : '';
  const cannotDraw = !state.cfg.imageReady;
  return `<figure class="panel" data-idx="${i}" data-scope="${scope}">
    <div class="panel-media"><span class="panel-index">${String(num).padStart(2, '0')}</span>
      ${panel._anchored ? '<span class="anchor-tag">参考图已使用</span>' : ''}
      ${panel.referencesUsed && panel.referencesUsed.length ? `<span class="anchor-tag">${panel.referencesUsed.length} 张参考</span>` : ''}
      ${stale ? '<span class="stale-tag">待重画</span>' : ''}${media}${bubbles}${sfx}
    </div>
    ${compact ? '' : `<figcaption class="panel-foot"><span class="cam" title="${esc(panel.camera || panel.beat || '')}">${esc(panel.camera || panel.beat || '')}</span><span class="panel-actions">
      ${panel.image ? `<button data-act="preview" data-idx="${i}" data-scope="${scope}" type="button" title="预览画稿">${icon('expand')}预览</button>` : ''}
      <button data-act="redraw" data-idx="${i}" data-scope="${scope}" type="button"${cannotDraw ? ' disabled title="接入模型后可绘制"' : ''}>${icon('refresh')}${panel.image ? '重画' : '绘制'}</button>
      <button data-act="panel-prompt" data-idx="${i}" data-scope="${scope}" type="button" title="查看本格提示词">${icon('code')}</button>
    </span></figcaption>`}
  </figure>`;
}

function compareColumn(story, on) {
  const scope = on ? 'main' : (state.controlStory ? 'control' : 'demo-control');
  return `<div class="compare-col ${on ? 'on' : 'off'}">
    <header><span>${on ? '开启角色设定卡' : '关闭角色设定卡'}</span><span>对白相同 · 只看人物</span></header>
    <div class="panels compare-panels">${story.panels.map((p, i) => panelHTML(story, p, i, { compact: true, scope })).join('')}</div>
  </div>`;
}

function branchesHTML(story) {
  const branches = story.branches || [];
  if (!branches.length) return '';
  const done = !!story._branchDone;
  return `<section class="branches">
    <div class="branch-heading">${icon('branch')}<div><h3>第 4 格停在这里，你想怎么走？</h3><p>分支会带着「角色设定卡 + 滚动剧情摘要」继续写两格，保持人物与剧情连续。</p></div></div>
    <div class="branch-list">
      ${branches.map((b, i) => {
        const noArt = story._demo && !(b.panels && b.panels.length);
        const off = done || noArt;
        const note = noArt ? '（演示数据未预生成，接上模型后由 LLM 现写）' : (b.intent || '');
        return `<button class="branch-card" data-act="branch" data-bi="${i}" type="button" ${off ? 'disabled' : ''}>
          ${esc(b.label)}
          <span class="intent">${esc(note)}</span>
        </button>`;
      }).join('')}
    </div>
  </section>`;
}

function branchResultHTML(story) {
  const b = story._branchDone;
  return `<section class="branch-result">
    <div class="branch-result-head"><span class="dot"></span>你选了：${esc(b.label)}${b.ending ? ' · ' + esc(b.ending) : ''}</div>
    <div class="panels branch-panels">${(b.panels || []).map((p, i) => panelHTML(story, p, i, { branch: true })).join('')}</div>
  </section>`;
}

/* ------------------------------------------------------------------ 侧栏 */

function renderRail(story) {
  const summary = el('summaryBox');
  const list = el('cardList');
  const count = el('cardCount');
  const issueCount = state.quality ? state.quality.errors.length + state.quality.warnings.length : 0;
  el('qualityCount').hidden = !issueCount;
  el('qualityCount').textContent = String(issueCount);
  el('qualityReport').innerHTML = qualityHTML();

  if (!story) {
    summary.textContent = '尚未生成。摘要会逐格累积，续写分支时作为长期上下文。';
    list.innerHTML = '<p class="hint">生成剧本后，角色设定会出现在这里。</p>';
    count.textContent = '0';
    el('metaMode').textContent = '—';
    el('metaStyle').textContent = '—';
    el('metaPanels').textContent = '—';
    return;
  }

  summary.textContent = story.summary || '（暂无摘要）';
  count.textContent = String((story.characters || []).length);
  el('metaStyle').textContent = styleLabel(story.style);
  el('metaPanels').textContent = (story.panels || []).length + ' 格';
  el('metaMode').textContent = story._demo ? '离线演示' : '在线生成';

  const chars = story.characters || [];
  if (!chars.length) {
    list.innerHTML = '<p class="hint">本组实验关闭了设定卡。角色外观将由每格文字独立决定，便于观察跨格一致性的变化。</p>';
    return;
  }
  list.innerHTML = chars.map((c, index) => {
    const palette = (c.palette || '').split(/[,，、]/).map((x) => x.trim()).filter(Boolean);
    const swatches = palette.map((p) => `<i style="background:${colorOf(p)}" title="${esc(p)}"></i>`).join('');
    return `<details class="char-card"${index === 0 ? ' open' : ''}><summary>
      <span class="char-avatar">${esc((c.name || '角').slice(0, 1))}</span><span class="char-summary"><span class="name">${esc(c.name)}</span><small>${esc(c.role || '角色')}</small></span>${icon('chevron')}
      </summary><div class="char-detail"><div class="desc">${esc([c.age, c.hair, c.outfit].map(cleanField).filter(Boolean).join(' · '))}</div>
      <div class="swatches">${swatches}</div><div class="lockline">${esc(c.lock || '')}</div>
      ${(c.referenceImages || []).length ? `<div class="reference-assets">${c.referenceImages.map((asset) => `<span class="reference-asset${asset.locked ? ' locked' : ''}">${asset.url ? `<img src="${esc(asset.url)}" alt="${esc(asset.id || '参考图')}">` : ''}<b>${esc(asset.id || '未命名')}</b></span>`).join('')}</div>` : ''}
      </div></details>`;
  }).join('');
}

const COLOR_MAP = {
  mustard: '#d8a72b', yellow: '#e0b52c', black: '#191712', ink: '#191712', cream: '#f0e4c8',
  ginger: '#d97a33', orange: '#d97a33', brass: '#b08d3f', charcoal: '#4a4a48', steel: '#9aa0a3',
  green: '#4d7a5f', rust: '#a7512c', white: '#f2efe6', bone: '#eae3d2', blue: '#2c5f8a',
  cobalt: '#2b4f9e', grey: '#8d8d88', gray: '#8d8d88', red: '#b03a2e', teal: '#2b6b70',
  magenta: '#b8336a', cyan: '#2e8f9b', purple: '#6b4a8a', brown: '#7a5233', navy: '#2a3550',
};

function colorOf(name) {
  const key = String(name).toLowerCase();
  for (const k of Object.keys(COLOR_MAP)) {
    if (key.includes(k)) return COLOR_MAP[k];
  }
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 360;
  return `hsl(${h} 34% 52%)`;
}

/* ------------------------------------------------------------------ 面板局部刷新 */

function updatePanelMedia(story, idx, opts = {}) {
  const scope = opts.scope || (opts.branch ? 'branch' : 'main');
  const box = scope === 'branch' ? '.branch-panels' : scope === 'control' ? '.compare-col.off' : '.page-panels, .main-panels';
  const figs = document.querySelectorAll(box + ' .panel[data-idx="' + idx + '"]');
  const panel = scope === 'branch'
    ? ((story._branchDone || {}).panels || [])[idx]
    : story.panels[idx];
  if (!panel) return;
  figs.forEach((fig) => {
    const old = fig.querySelector('.panel-media');
    const tmp = document.createElement('div');
    tmp.innerHTML = panelHTML(story, panel, idx, { scope });
    const fresh = tmp.firstElementChild.querySelector('.panel-media');
    if (fresh && old) old.replaceWith(fresh);
  });
}

/* ------------------------------------------------------------------ 剧本编辑 */

function setByPath(obj, path, value) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (cur[key] == null) cur[key] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    cur = cur[key];
  }
  cur[parts[parts.length - 1]] = value;
}

function splitList(s) {
  return String(s || '').split(/[,，、]/).map((x) => x.trim()).filter(Boolean);
}

function onStageInput(e) {
  const field = e.target.closest('[data-edit]');
  if (!field || !state.story) return;
  let value = field.value;
  if (field.dataset.type === 'list') value = splitList(value);
  setByPath(state.story, field.dataset.edit, value);
  state.quality = null;
  state.dirty = true;
  const indicator = el('dirtyIndicator');
  if (indicator) {
    indicator.classList.add('dirty');
    indicator.textContent = '有修改，保存后重算提示词';
  }
  if (field.dataset.edit === 'title') el('topProjectTitle').textContent = value || '未命名创作';
  el('qualityReport').innerHTML = qualityHTML();
  el('qualityCount').hidden = true;
  if (state.controlStory) {
    state.controlStory = null;
    state.compare = false;
    toast('剧本已修改，原对照组失效；需要时重新生成。');
  }
}


function editArea(label, path, value, rows = 2, cls = '') {
  return `<label class="edit-field ${cls}"><span>${label}</span><textarea rows="${rows}" data-edit="${path}">${esc(value)}</textarea></label>`;
}

function bubbleOptions(cur) {
  const types = [
    ['speech', '对白'],
    ['thought', '心理'],
    ['narration', '旁白'],
    ['shout', '呐喊'],
  ];
  return types.map(([v, label]) =>
    `<option value="${v}"${(cur || 'speech') === v ? ' selected' : ''}>${label}</option>`
  ).join('');
}

function scriptEditorHTML(story) {
  const chars = story.characters || [];
  const charBlocks = chars.map((c, ci) => `<details class="char-editor" data-char-editor="${ci}"${ci === 0 ? ' open' : ''}>
    <summary><span class="editor-number">${String(ci + 1).padStart(2, '0')}</span><span class="editor-summary-text"><b>${esc(c.name || '未命名角色')}</b><small>${esc(c.role || '角色设定')}</small></span>${icon('chevron')}</summary>
    <div class="editor-collapse-content"><div class="editor-grid">
      ${editField('姓名', `characters.${ci}.name`, c.name)}${editField('身份', `characters.${ci}.role`, c.role)}
      ${editField('年龄 (en)', `characters.${ci}.age`, c.age)}${editField('道具 (en)', `characters.${ci}.prop`, c.prop)}
      ${editArea('面部 (en)', `characters.${ci}.face`, c.face, 2)}${editArea('发型 (en)', `characters.${ci}.hair`, c.hair, 2)}
      ${editArea('服装 (en)', `characters.${ci}.outfit`, c.outfit, 2)}${editField('色板 (en)', `characters.${ci}.palette`, c.palette)}
    </div></div></details>`).join('');
  const panelBlocks = story.panels.map((p, pi) => `<details class="panel-editor" data-panel-editor="${pi + 1}"${pi === 0 ? ' open' : ''}>
    <summary><span class="editor-number">${String(pi + 1).padStart(2, '0')}</span><span class="editor-summary-text"><b>${esc(p.beat || '未命名分镜')}</b><small>${roleLabel(p.role)} · ${esc(p.shotScale || '')}</small></span><span class="summary-badges"><span class="soft-tag">${(p.dialogue || []).length} 条对白</span></span>${icon('chevron')}</summary>
    <div class="editor-collapse-content"><div class="editor-grid">
      ${editArea('剧情动作', `panels.${pi}.beat`, p.beat, 2, 'wide')}
      ${editSelect('叙事角色', `panels.${pi}.role`, p.role, ROLE_OPTIONS)}${editSelect('景别', `panels.${pi}.shotScale`, p.shotScale, SHOT_OPTIONS)}
      ${editSelect('角度', `panels.${pi}.angle`, p.angle, ANGLE_OPTIONS)}${editSelect('气泡留白角', `panels.${pi}.negativeSpace`, p.negativeSpace, CORNER_OPTIONS)}
      ${editArea('场景 (en)', `panels.${pi}.scene`, p.scene, 2)}${editArea('画面动作 (en)', `panels.${pi}.action`, p.action, 2)}
      ${editField('镜头 (en)', `panels.${pi}.camera`, p.camera)}
      ${editField('出场角色（顿号分隔）', `panels.${pi}.characters`, (p.characters || []).join('、'), { type: 'list' })}
      ${editField('参考图 ID（顿号分隔）', `panels.${pi}.referenceIds`, (p.referenceIds || []).join('、'), { type: 'list' })}
    </div><div class="dialogue-editor"><div class="dialogue-head"><span>对白与气泡</span><button class="mini-btn" data-act="dlg-add" data-pi="${pi}" type="button">${icon('plus')}加一句</button></div>
      ${(p.dialogue || []).map((d, di) => `<div class="dialogue-row"><input data-edit="panels.${pi}.dialogue.${di}.speaker" value="${esc(d.speaker)}" placeholder="角色 / 旁白"><select data-edit="panels.${pi}.dialogue.${di}.bubble">${bubbleOptions(d.bubble)}</select><input class="dlg-text" data-edit="panels.${pi}.dialogue.${di}.text" value="${esc(d.text)}" placeholder="对白内容"><button class="icon-mini" data-act="dlg-del" data-pi="${pi}" data-di="${di}" type="button" title="删除这句">${icon('trash')}</button></div>`).join('') || '<p class="hint">这一格没有对白。</p>'}
    </div></div></details>`).join('');
  return `<section class="script-editor">
    <div class="editor-note">${icon('info')}<span>先改剧本，再出图。对白只影响文字层；角色或画面描述变化会重算提示词，已有画稿将标记为「待重画」。</span></div>
    <section class="editor-section"><div class="editor-section-head"><h3>作品信息</h3></div><div class="editor-section-body"><div class="editor-grid">
      ${editField('作品名', 'title', story.title)}${editField('基调', 'tone', story.tone)}${editArea('一句话梗概', 'logline', story.logline, 2, 'wide')}
    </div></div></section>
    <section class="editor-section"><div class="editor-section-head"><h3>角色设定卡 <span>${chars.length} 位</span></h3><button class="mini-btn" data-act="toggle-editors" data-target="characters" type="button">全部展开 / 收起</button></div><div class="editor-section-body"><div class="char-editor-list">${charBlocks || '<p class="hint">本作没有角色设定卡。</p>'}</div></div></section>
    <section class="editor-section"><div class="editor-section-head"><h3>四格剧本 <span>${story.panels.length} 格</span></h3><button class="mini-btn" data-act="toggle-editors" data-target="panels" type="button">全部展开 / 收起</button></div><div class="editor-section-body"><div class="panel-editor-list">${panelBlocks}</div></div></section>
    <div class="editor-actions"><span class="dirty-indicator${state.dirty ? ' dirty' : ''}" id="dirtyIndicator">${state.dirty ? '有修改，保存后重算提示词' : '剧本与提示词已同步'}</span><div class="editor-actions-btns"><button class="button secondary" data-act="recompute" type="button">保存并重算</button><button class="button primary" data-act="draw-pending" type="button">${icon('image')}确认并绘制</button></div></div>
  </section>`;
}

function legacyScriptEditorHTML(story) {
  const chars = story.characters || [];
  const charBlocks = chars.map((c, ci) => `
    <article class="char-editor">
      <header><span>角色 ${ci + 1}</span><b>${esc(c.name || '未命名')}</b></header>
      <div class="editor-grid">
        ${editField('姓名', `characters.${ci}.name`, c.name)}
        ${editField('身份', `characters.${ci}.role`, c.role)}
        ${editField('年龄 (en)', `characters.${ci}.age`, c.age)}
        ${editArea('面部 (en)', `characters.${ci}.face`, c.face, 2)}
        ${editArea('发型 (en)', `characters.${ci}.hair`, c.hair, 2)}
        ${editArea('服装 (en)', `characters.${ci}.outfit`, c.outfit, 2)}
        ${editField('道具 (en)', `characters.${ci}.prop`, c.prop)}
        ${editField('色板 (en)', `characters.${ci}.palette`, c.palette)}
      </div>
    </article>`).join('');

  const panelBlocks = story.panels.map((p, pi) => `
    <article class="panel-editor">
      <header><span>第 ${pi + 1} 格 · ${roleLabel(p.role)}</span><b>${esc(p.beat || '')}</b></header>
      <div class="editor-grid">
        ${editArea('剧情动作', `panels.${pi}.beat`, p.beat, 2, 'wide')}
        ${editSelect('叙事角色', `panels.${pi}.role`, p.role, ROLE_OPTIONS)}
        ${editSelect('景别', `panels.${pi}.shotScale`, p.shotScale, SHOT_OPTIONS)}
        ${editSelect('角度', `panels.${pi}.angle`, p.angle, ANGLE_OPTIONS)}
        ${editSelect('气泡留白角', `panels.${pi}.negativeSpace`, p.negativeSpace, CORNER_OPTIONS)}
        ${editArea('场景 (en)', `panels.${pi}.scene`, p.scene, 2)}
        ${editArea('画面动作 (en)', `panels.${pi}.action`, p.action, 2)}
        ${editField('镜头 (en)', `panels.${pi}.camera`, p.camera)}
        ${editField('出场角色（顿号分隔）', `panels.${pi}.characters`, (p.characters || []).join('、'), { type: 'list' })}
        ${editField('参考图 ID（顿号分隔）', `panels.${pi}.referenceIds`, (p.referenceIds || []).join('、'), { type: 'list' })}
      </div>
      <div class="dialogue-editor">
        <div class="dialogue-head"><span>对白</span>
          <button class="mini-btn" data-act="dlg-add" data-pi="${pi}" type="button">+ 加一句</button>
        </div>
        ${(p.dialogue || []).map((d, di) => `
          <div class="dialogue-row">
            <input data-edit="panels.${pi}.dialogue.${di}.speaker" value="${esc(d.speaker)}" placeholder="角色 / 旁白">
            <select data-edit="panels.${pi}.dialogue.${di}.bubble">${bubbleOptions(d.bubble)}</select>
            <input class="dlg-text" data-edit="panels.${pi}.dialogue.${di}.text" value="${esc(d.text)}" placeholder="对白内容">
            <button class="icon-mini" data-act="dlg-del" data-pi="${pi}" data-di="${di}" type="button" title="删除这句">×</button>
          </div>`).join('') || '<p class="hint">这一格没有对白。</p>'}
      </div>
    </article>`).join('');

  return `<section class="script-editor">
    <div class="editor-note">先改剧本，再出图：对白只影响文字层；角色与画面描述会重算提示词，已画的格子会标记「待重画」。</div>
    <div class="editor-grid story-meta-editor">
      ${editField('作品名', 'title', story.title)}
      ${editField('基调', 'tone', story.tone)}
      ${editArea('一句话梗概', 'logline', story.logline, 2, 'wide')}
    </div>
    <h3>角色设定卡 <span class="tag">${chars.length}</span></h3>
    <div class="char-editor-list">${charBlocks || '<p class="hint">本作没有角色设定卡。</p>'}</div>
    <h3>四格剧本</h3>
    <div class="panel-editor-list">${panelBlocks}</div>
    <div class="editor-actions">
      <span class="hint">提示词 = 风格锁 + 角色锁 + 镜头 + 场景，由后端统一重编译。</span>
      <div class="editor-actions-btns">
        <button class="line-btn" data-act="recompute" type="button">保存并重算</button>
        <button class="primary-btn" data-act="draw-pending" type="button">确认并绘制</button>
      </div>
    </div>
  </section>`;
}

function editField(label, path, value, opts = {}) {
  return `<label class="edit-field"><span>${label}</span><input data-edit="${path}"${opts.type ? ` data-type="${opts.type}"` : ''} value="${esc(value)}"></label>`;
}

const ROLE_OPTIONS = [
  ['setup', '起 · 建立'],
  ['escalation', '承 · 升级'],
  ['turn', '转 · 反转'],
  ['payoff', '合 · 钩子'],
];
const SHOT_OPTIONS = [
  ['wide', '远景'],
  ['medium', '中景'],
  ['close-up', '特写'],
  ['insert', '插入细节'],
];
const ANGLE_OPTIONS = [
  ['eye', '平视'],
  ['high', '俯视'],
  ['low', '仰视'],
  ['overhead', '顶视'],
];
const CORNER_OPTIONS = [
  ['top-left', '左上'],
  ['top-right', '右上'],
  ['bottom-left', '左下'],
  ['bottom-right', '右下'],
];

function editSelect(label, path, value, options) {
  const opts = options
    .map(([v, label2]) => `<option value="${v}"${v === (value || '') ? ' selected' : ''}>${label2}</option>`)
    .join('');
  return `<label class="edit-field"><span>${label}</span><div class="select-wrap"><select data-edit="${path}">${opts}</select>${icon('chevron')}</div></label>`;
}

function roleLabel(role) {
  const hit = ROLE_OPTIONS.find(([v]) => v === role);
  return hit ? hit[1].split(' · ')[0] : '四格';
}

async function saveRecompute() {
  if (!state.story || state.busy) return;
  state.busy = true;
  showBusy(true, '正在重算摘要、连续性与画面提示词…');
  try {
    const r = await api('/api/recompute', { story: state.story });
    state.story = r.story;
    state.quality = r.quality || null;
    state.dirty = false;
    render();
    toast('剧本已保存，提示词与质量检查已更新');
    saveHistory({ silent: true });
  } catch (e) {
    toast('重算失败：' + e.message, 6000);
  } finally {
    state.busy = false;
    showBusy(false);
  }
}

async function drawPending() {
  const story = state.story;
  if (!story || state.busy) return;
  if (!state.cfg.imageReady) {
    openSettings();
    toast('绘制需要配置图像服务（地址、Key 与图像模型）。');
    return;
  }
  try {
    const r = await api('/api/recompute', { story });
    state.story = r.story;
    state.quality = r.quality || null;
    state.dirty = false;
  } catch (e) {
    toast('重算提示词失败：' + e.message, 6000);
    return;
  }
  if (state.quality && state.quality.errors.length) {
    state.editing = true;
    render();
    setInspector('quality');
    if (window.innerWidth <= 1080) openInspector('quality');
    toast('质量检查未通过：先修正标红项再绘制。', 6000);
    return;
  }
  state.editing = false;
  render();
  const target = state.story;
  const total = target.panels.length;
  const todo = target.panels
    .map((p, i) => i)
    .filter((i) => !target.panels[i].image || target.panels[i]._stale);
  if (!todo.length) {
    toast('所有格子都已有画稿。');
    return;
  }
  state.busy = true;
  showBusy(true, `准备绘制 ${todo.length} 格画稿…`);
  let ok = 0;
  let fail = 0;
  try {
    for (const i of todo) {
      await drawPanel(target, i);
      if (target.panels[i]._state === 'error') fail++; else ok++;
    }
    state.lastBatch = { drawn: todo.length, total };
    const saved = total - todo.length;
    toast(
      fail
        ? `绘制完成：${ok} 格成功，${fail} 格失败；本批 ${todo.length} 格，少画 ${saved} 格。`
        : `绘制完成：本批 ${todo.length} / ${total} 格，节省 ${saved} 次出图调用。`,
      6000
    );
  } finally {
    state.busy = false;
    showBusy(false);
    render();
    saveHistory({ silent: true });
  }
}

async function drawPage(page) {
  const story = state.story;
  if (!story || state.busy) return;
  if (!state.cfg.imageReady) {
    openSettings();
    toast('页面生成需要配置图像服务。');
    return;
  }
  const items = pageGroups(story).find(([value]) => value === page);
  if (!items) return;
  state.busy = true;
  showBusy(true, `正在生成第 ${page} 页…`);
  try {
    for (const item of items[1]) {
      if (!item.panel.image || item.panel._stale || item.panel._state === 'error') {
        await drawPanel(story, item.index);
      }
    }
  } finally {
    state.busy = false;
    showBusy(false);
    render();
    saveHistory({ silent: true });
  }
}

async function makeControl() {
  if (state.busy) return;
  const story = state.story;
  if (!story || story._demo) return;
  if (!state.cfg.imageReady) {
    openSettings();
    toast('对照组要真实出图，先配置图像服务。');
    return;
  }
  const pending = (story.panels || []).filter((p) => !p.image || p._stale);
  if (pending.length) {
    toast('先把主线四格画完，再做同剧本对照。');
    return;
  }
  state.busy = true;
  showBusy(true, '正在构建同剧本对照组…');
  try {
    const r = await api('/api/control', { story });
    state.controlStory = r.story;
    state.compare = true;
    render();
    toast('正在绘制对照组：同一剧本，仅关闭角色设定卡。');
    let ok = 0;
    let fail = 0;
    for (let i = 0; i < state.controlStory.panels.length; i++) {
      await drawControlPanel(i);
      if (state.controlStory.panels[i]._state === 'error') fail++; else ok++;
    }
    toast(
      fail ? `对照组：${ok} 格成功，${fail} 格失败。` : '对照组完成：对白与分镜相同，仅提示词不同。',
      6000
    );
  } catch (e) {
    toast('对照组生成失败：' + e.message, 6000);
  } finally {
    state.busy = false;
    showBusy(false);
    render();
  }
}

async function drawControlPanel(idx) {
  const story = state.controlStory;
  if (!story) return;
  const panel = story.panels[idx];
  if (!panel) return;
  panel._state = 'drawing';
  updatePanelMedia(story, idx, { scope: 'control' });
  try {
    const r = await api('/api/draw', { story, panel });
    panel.image = r.url;
    panel._anchored = !!r.anchored;
    panel.referencesUsed = r.referencesUsed || [];
    panel._notes = r.notes || [];
    panel._stale = false;
    panel._state = 'idle';
  } catch (e) {
    panel._state = 'error';
    panel._error = e.message;
    toast('对照组第 ' + (idx + 1) + ' 格失败：' + e.message, 6000);
  }
  updatePanelMedia(story, idx, { scope: 'control' });
}

/* ------------------------------------------------------------------ 操作 */

function panelTarget(btn) {
  const scope = btn.dataset.scope || 'main';
  const i = Number(btn.dataset.idx);
  if (scope === 'control') {
    const story = state.controlStory;
    return { panel: story && story.panels[i], idx: i, control: true };
  }
  if (scope === 'demo-control') {
    const demo = state.demo[state.caseIndex];
    return { panel: demo && demo.withoutCards && demo.withoutCards.panels[i], idx: i, demoControl: true };
  }
  if (scope === 'branch') {
    const done = state.story._branchDone || {};
    return { panel: (done.panels || [])[i], idx: i, branch: true };
  }
  return { panel: state.story.panels[i], idx: i, branch: false };
}

function onStageClick(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;

  if (act === 'view-canvas') { setView('canvas'); return; }
  if (act === 'view-script') { setView('script'); return; }
  if (act === 'view-compare') { openCompare(); return; }
  if (act === 'first-demo') { loadDemo(0); openCompare(); return; }
  if (act === 'preview') { showPanelPreview(btn); return; }
  if (act === 'quality-jump') {
    const panelNumber = Number(btn.dataset.panel);
    setView('script');
    requestAnimationFrame(() => {
      const editor = document.querySelector(`[data-panel-editor="${panelNumber}"]`);
      if (!editor) return;
      editor.open = true;
      editor.classList.add('flash');
      editor.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => editor.classList.remove('flash'), 1400);
    });
    return;
  }
  if (act === 'toggle-editors') {
    const selector = btn.dataset.target === 'characters' ? '.char-editor' : '.panel-editor';
    const editors = [...el('stage').querySelectorAll(selector)];
    const shouldOpen = editors.some((node) => !node.open);
    editors.forEach((node) => { node.open = shouldOpen; });
    return;
  }

  if (act === 'panel-prompt') {
    const t = panelTarget(btn);
    if (t.panel) showPrompt('第 ' + (t.panel.index || t.idx + 1) + ' 格', t.panel.imagePrompt);
  } else if (act === 'prompt-all') {
    const story = state.story;
    const blocks = story.panels
      .map((p) => '【第 ' + (p.index || '') + ' 格】\n' + (p.imagePrompt || ''));
    const done = story._branchDone;
    if (done) {
      (done.panels || []).forEach((p) =>
        blocks.push('【分支 · 第 ' + (p.index || '') + ' 格】\n' + (p.imagePrompt || ''))
      );
    }
    if (state.controlStory) {
      state.controlStory.panels.forEach((p) =>
        blocks.push('【对照组 · 第 ' + (p.index || '') + ' 格】\n' + (p.imagePrompt || ''))
      );
    }
    const label = '主线' + (done ? ' + 分支' : '') + (state.controlStory ? ' + 对照组' : '');
    showPrompt(label, blocks.join('\n\n'));
  } else if (act === 'export') {
    exportJSON();
  } else if (act === 'save-history') {
    saveHistory();
  } else if (act === 'edit-toggle') {
    state.editing = !state.editing;
    render();
  } else if (act === 'recompute') {
    saveRecompute();
  } else if (act === 'draw-pending') {
    drawPending();
  } else if (act === 'compare') {
    state.compare = !state.compare;
    render();
  } else if (act === 'control') {
    makeControl();
  } else if (act === 'draw-page') {
    drawPage(Number(btn.dataset.page));
  } else if (act === 'next-demo') {
    loadDemo((state.caseIndex + 1) % Math.max(1, state.demo.length));
  } else if (act === 'retry' || act === 'redraw') {
    const t = panelTarget(btn);
    if (!t.panel) return;
    if (state.story._demo && !state.cfg.imageReady) {
      toast('演示作品的图片是预生成的；配置图像服务后才能重画。');
      return;
    }
    if (!state.cfg.imageReady) {
      openSettings();
      return;
    }
    if (t.control) drawControlPanel(t.idx);
    else if (t.branch) drawPanelInBranch(state.story._branchDone, t.idx);
    else drawPanel(state.story, t.idx);
  } else if (act === 'dlg-add') {
    const p = state.story.panels[Number(btn.dataset.pi)];
    if (!p) return;
    (p.dialogue = p.dialogue || []).push({ speaker: '', text: '', bubble: 'speech' });
    state.quality = null;
    render();
  } else if (act === 'dlg-del') {
    const p = state.story.panels[Number(btn.dataset.pi)];
    if (p && p.dialogue) {
      p.dialogue.splice(Number(btn.dataset.di), 1);
      state.quality = null;
      render();
    }
  } else if (act === 'branch') {
    pickBranch(Number(btn.dataset.bi));
  }
}


function showPrompt(title, text) {
  el('promptText').textContent = '// ' + title + '\n\n' + (text || '（空）');
  openModal('promptModal', '#btnCopyPrompt');
}

async function copyPrompt() {
  const text = el('promptText').textContent;
  try {
    await navigator.clipboard.writeText(text);
    toast('提示词已复制');
  } catch (_) {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
    toast('提示词已复制');
  }
}

function showPanelPreview(btn) {
  const target = panelTarget(btn);
  const panel = target.panel;
  if (!panel || !panel.image) return;
  const number = panel.index || target.idx + 1;
  state.preview = panel;
  el('previewTitle').textContent = `第 ${String(number).padStart(2, '0')} 格 · 画稿预览`;
  el('previewMeta').textContent = panel.camera || panel.beat || '';
  el('previewImage').src = panel.image;
  const dialogue = (panel.dialogue || []).map((d) => d.text).filter(Boolean).join(' / ');
  el('previewDialogue').textContent = dialogue || '无对白';
  const download = el('btnDownloadImage');
  download.href = panel.image;
  download.download = `${state.story.title || 'storycanvas'}-panel-${number}.png`;
  openModal('previewModal', '[data-close]');
}

function exportJSON() {
  const data = JSON.stringify(state.story, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (state.story.title || 'storycanvas') + '.json';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('已导出分镜 JSON');
}

/* ------------------------------------------------------------------ 分支 */

async function pickBranch(bi) {
  const story = state.story;
  if (!story || story._branchDone || state.busy) return;
  const branch = story.branches[bi];
  if (!branch) return;

  if (story._demo) {
    // 演示数据里已备好续写结果
    if (!branch.panels || !branch.panels.length) {
      toast('这条分支在演示数据里没有预生成，换另一条看看');
      return;
    }
    state.editing = false;
    story._branchDone = branch;
    render();
    document.querySelector('.branch-result')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  if (!state.cfg.hasTextKey) {
    openSettings();
    toast('续写分支需要配置文本服务。');
    return;
  }
  toast('正在续写这条分支…');
  state.busy = true;
  showBusy(true, '正在续写剧情分支…');
  try {
    const r = await api('/api/branch', { story, branch });
    const panels = (r.panels || []).map((p, i) => Object.assign(p, { _state: 'idle', image: null, _stale: false }));
    state.editing = false;
    story._branchDone = { label: branch.label, ending: r.ending, panels };
    render();
    if (state.cfg.imageReady) {
      for (let i = 0; i < panels.length; i++) {
        await drawPanelInBranch(story._branchDone, i);
      }
    } else {
      toast('分支剧情已生成；配置图像服务后即可绘制分镜。', 5000);
    }
  } catch (e) {
    toast('续写失败：' + e.message, 6000);
  } finally {
    state.busy = false;
    showBusy(false);
    render();
    saveHistory({ silent: true });
  }
}

async function drawPanelInBranch(done, idx) {
  const panel = done.panels[idx];
  if (!panel) return;
  panel._state = 'drawing';
  showBusy(true, `正在绘制分支第 ${idx + 1} 格…`);
  refreshBranchPanel(idx);
  try {
    const body = { story: state.story, panel };
    const refUrls = referenceUrlsForPanel(state.story, panel, state.story.panels.indexOf(panel));
    if (refUrls.length) body.refUrls = refUrls;
    const r = await api('/api/draw', body);
    panel.image = r.url;
    panel._anchored = !!r.anchored;
    panel.referencesUsed = r.referencesUsed || [];
    panel._notes = r.notes || [];
    panel._stale = false;
    panel._state = 'idle';
  } catch (e) {
    panel._state = 'error';
    panel._error = e.message;
  }
  refreshBranchPanel(idx);
  if (!state.busy) {
    showBusy(false);
    saveHistory({ silent: true });
  }
}

function refreshBranchPanel(idx) {
  const box = document.querySelector('.branch-result .branch-panels');
  if (!box) return;
  const fig = box.children[idx];
  if (!fig) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = panelHTML(state.story, state.story._branchDone.panels[idx], idx, { branch: true });
  fig.replaceWith(tmp.firstElementChild);
}

/* ------------------------------------------------------------------ 演示 */

function loadDemo(index, opts = {}) {
  if (!state.demo.length) {
    toast('演示数据缺失：请先运行 tools/build_demo.py');
    return;
  }
  state.caseIndex = index % state.demo.length;
  const c = state.demo[state.caseIndex];
  const story = JSON.parse(JSON.stringify(c.withCards));
  story._demo = true;
  state.story = story;
  state.controlStory = null;
  state.lastBatch = null;
  state.quality = null;
  state.compare = false;
  state.editing = false;
  state.dirty = false;
  el('themeInput').value = story.theme || '';
  updateCharCount();
  state.style = story.style || 'japanese';
  state.withCards = true;
  el('cardToggle').checked = true;
  renderStyleChips();
  render();
  renderDemoLibrary();
  if (!opts.silent) el('stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ------------------------------------------------------------------ 历史作品 */

function renderHistoryLibrary() {
  el('historyCount').textContent = String(state.history.length);
  if (!state.history.length) {
    el('historyList').innerHTML = '<p class="nav-empty">暂无历史。生成的作品会自动保存到这里，可随时载入。</p>';
    return;
  }
  el('historyList').innerHTML = state.history.map((item) => {
    const active = state.story && !state.story._demo && state.story._historyId === item.id;
    const thumb = item.thumb
      ? `<span class="demo-thumb history-thumb"><img src="${esc(item.thumb)}" alt="" loading="lazy"></span>`
      : `<span class="demo-thumb">${esc((item.title || '漫').slice(0, 1))}</span>`;
    const when = (item.savedAt || '').slice(5, 16);
    const branch = item.hasBranch ? ' · 分支' : '';
    return `<div class="history-item${active ? ' active' : ''}">
      <button class="history-open" data-history-id="${esc(item.id)}" type="button" title="${esc(item.title)}">
        ${thumb}
        <div><b>${esc(item.title)}</b><small>${esc(when)} · ${item.imageCount}/${item.panelCount} 格${branch}</small></div>
      </button>
      <button class="history-del" data-history-del="${esc(item.id)}" data-history-title="${esc(item.title)}" type="button" title="删除这条历史" aria-label="删除 ${esc(item.title)}">${icon('trash')}</button>
    </div>`;
  }).join('');
}

async function refreshHistory() {
  try {
    const res = await apiGet('/api/history');
    state.history = res.items || [];
  } catch (_) { /* 拉取失败时保留现有列表 */ }
  renderHistoryLibrary();
}

async function saveHistory(opts = {}) {
  const story = state.story;
  if (!story || story._demo) return;
  try {
    const r = await api('/api/history', { story });
    story._historyId = r.id;
    story.savedAt = r.savedAt;
    await refreshHistory();
    if (!opts.silent) toast('已保存到历史作品');
  } catch (e) {
    if (!opts.silent) toast('保存失败：' + e.message, 5000);
  }
}

async function loadHistory(id) {
  try {
    const r = await apiGet('/api/history/' + encodeURIComponent(id));
    const story = r.story;
    if (!story || !(story.panels || []).length) throw new Error('历史数据为空');
    state.story = story;
    state.controlStory = null;
    state.lastBatch = null;
    state.quality = null;
    state.compare = false;
    state.editing = false;
    state.dirty = false;
    story.panels.forEach((p) => { p._state = 'idle'; });
    el('themeInput').value = story.theme || '';
    updateCharCount();
    state.style = story.style || 'japanese';
    state.withCards = story.withCards !== false;
    el('cardToggle').checked = state.withCards;
    renderStyleChips();
    render();
    renderHistoryLibrary();
    el('stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast('已载入「' + (story.title || '历史作品') + '」');
  } catch (e) {
    toast('载入历史失败：' + e.message, 5000);
  }
}

async function deleteHistory(id, title) {
  if (!window.confirm('删除「' + (title || '该作品') + '」的历史记录？已生成的图片文件不会被删除。')) return;
  try {
    await api('/api/history/delete', { id });
    if (state.story && state.story._historyId === id) delete state.story._historyId;
    await refreshHistory();
    toast('已删除历史记录');
  } catch (e) {
    toast('删除失败：' + e.message, 5000);
  }
}

window.addEventListener('DOMContentLoaded', init);
