importScripts('src/htmlRenderer.js');

const tabState = new Map();

function getDefaultState() {
  return {
    status: 'idle',
    conversationId: null,
    messageCount: 0,
    lastUpdated: 0,
    done: false,
    error: null,
    messages: [],
    meta: {
      myHandle: null,
      otherHandle: null
    }
  };
}

function getTabState(tabId) {
  if (!tabState.has(tabId)) {
    tabState.set(tabId, getDefaultState());
  }
  return tabState.get(tabId);
}

function sanitizeFilePart(input) {
  return String(input || 'unknown')
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 40) || 'unknown';
}

function buildFolderName(meta) {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const handle = sanitizeFilePart(meta?.otherHandle || meta?.myHandle || 'unknown');
  return `DM_${handle}_${yyyy}-${mm}-${dd}`;
}

function triggerDownload(messages, meta) {
  const renderer = globalThis.XDMExporter?.renderConversationHtml;
  if (typeof renderer !== 'function') {
    throw new Error('Renderer is not available');
  }

  const baseName = buildFolderName(meta);
  const html = renderer(messages, meta || {});
  const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;

  chrome.downloads.download({
    url: dataUrl,
    filename: `${baseName}/index.html`,
    saveAs: false
  });

  return baseName;
}

function forwardToContent(tabId, type, payload = {}) {
  chrome.tabs.sendMessage(tabId, { type, ...payload }, () => {
    void chrome.runtime.lastError;
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const fromTabId = sender.tab?.id;

  if (message?.type === 'PAGE_READY' && typeof fromTabId === 'number') {
    const state = getTabState(fromTabId);
    state.conversationId = message.conversationId || null;
    state.lastUpdated = Date.now();
    sendResponse({ ok: true });
    return;
  }

  if (message?.type === 'STATE_UPDATE' && typeof fromTabId === 'number') {
    const state = getTabState(fromTabId);
    Object.assign(state, message.payload || {});
    state.lastUpdated = Date.now();
    sendResponse({ ok: true });
    return;
  }

  if (message?.type === 'DONE' && typeof fromTabId === 'number') {
    const state = getTabState(fromTabId);
    state.status = 'done';
    state.done = true;
    state.messages = Array.isArray(message.messages) ? message.messages : [];
    state.messageCount = state.messages.length;
    state.meta = message.meta || state.meta;
    state.lastUpdated = Date.now();

    let baseName = '';
    try {
      baseName = triggerDownload(state.messages, state.meta);
    } catch (error) {
      state.error = String(error.message || error);
    }

    if (!state.error && baseName) {
      forwardToContent(fromTabId, 'DOWNLOAD_VIDEOS', { baseName });
    }

    sendResponse({ ok: true, downloaded: !state.error });
    return;
  }

  if (message?.type === 'POPUP_GET_STATE') {
    const tabId = message.tabId;
    if (typeof tabId !== 'number') {
      sendResponse({ ok: false, error: 'Missing tabId' });
      return;
    }
    sendResponse({ ok: true, state: getTabState(tabId) });
    return;
  }

  if (message?.type === 'POPUP_START') {
    const tabId = message.tabId;
    if (typeof tabId !== 'number') {
      sendResponse({ ok: false, error: 'Missing tabId' });
      return;
    }
    const state = getTabState(tabId);
    state.status = 'running';
    state.done = false;
    state.error = null;
    state.messages = [];
    state.messageCount = 0;
    state.lastUpdated = Date.now();
    forwardToContent(tabId, 'START_CAPTURE');
    sendResponse({ ok: true });
    return;
  }

  if (message?.type === 'POPUP_STOP') {
    const tabId = message.tabId;
    if (typeof tabId !== 'number') {
      sendResponse({ ok: false, error: 'Missing tabId' });
      return;
    }
    const state = getTabState(tabId);
    state.status = 'stopped';
    state.lastUpdated = Date.now();
    forwardToContent(tabId, 'STOP_CAPTURE');
    sendResponse({ ok: true });
    return;
  }

  if (message?.type === 'POPUP_EXPORT') {
    const tabId = message.tabId;
    if (typeof tabId !== 'number') {
      sendResponse({ ok: false, error: 'Missing tabId' });
      return;
    }

    const state = getTabState(tabId);
    try {
      const baseName = triggerDownload(state.messages || [], state.meta || {});
      forwardToContent(tabId, 'DOWNLOAD_VIDEOS', { baseName });
      sendResponse({ ok: true });
    } catch (error) {
      state.error = String(error.message || error);
      sendResponse({ ok: false, error: state.error });
    }
    return;
  }

  if (message?.type === 'DOWNLOAD_ASSET') {
    chrome.downloads.download({
      url: message.dataUrl,
      filename: message.filename,
      saveAs: false
    });
    sendResponse({ ok: true });
    return;
  }

  sendResponse({ ok: false, error: 'Unknown message type' });
});
