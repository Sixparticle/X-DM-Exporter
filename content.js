(function initContentScript(globalScope) {
  const CHAT_RE = /\/i\/chat\/(\d+-\d+)/;

  const state = {
    running: false,
    done: false,
    conversationId: null,
    messages: [],
    error: null,
    scrollDiag: null,
    myHandle: null,
    otherHandle: null
  };

  const videoBlobMap = new Map(); // fileName -> Blob

  const Deduplicator = globalScope.XDMExporter?.Deduplicator;
  const domParser = globalScope.XDMExporter?.domParser;
  const AutoScroller = globalScope.XDMExporter?.AutoScroller;

  const deduplicator = new Deduplicator();
  const scroller = new AutoScroller();

  function isRuntimeAvailable() {
    return typeof chrome !== 'undefined' && !!chrome.runtime && !!chrome.runtime.id;
  }

  function notifyBackground(type, payload) {
    if (!isRuntimeAvailable()) {
      return false;
    }

    try {
      chrome.runtime.sendMessage({ type, ...payload }, () => {
        void chrome.runtime.lastError;
      });
      return true;
    } catch (error) {
      const msg = String(error && error.message ? error.message : error || '');
      if (!msg.includes('Extension context invalidated')) {
        console.warn('[XDM] notifyBackground failed:', error);
      }
      return false;
    }
  }

  function detectConversationId() {
    const match = globalScope.location.pathname.match(CHAT_RE);
    return match ? match[1] : null;
  }

  function extractMyHandle() {
    const candidates = [
      'meta[name="session-user-screen_name"]',
      'meta[name="twitter:site"]'
    ];

    for (const selector of candidates) {
      const node = document.querySelector(selector);
      if (node && node.content) {
        return node.content.replace(/^@/, '').trim();
      }
    }
    return state.myHandle || 'me';
  }

  function extractOtherHandle() {
    const header = document.querySelector('[data-testid="dm-conversation-header"]');
    if (!header) {
      return state.otherHandle || 'other';
    }

    const text = header.innerText || '';
    const match = text.match(/@([A-Za-z0-9_]+)/);
    if (match) {
      return match[1];
    }

    const firstLine = text.split('\n').map((line) => line.trim()).find(Boolean);
    if (firstLine) {
      return firstLine.replace(/^@/, '');
    }

    return state.otherHandle || 'other';
  }

  /**
   * Convert a blob: URL to a base64 data: URL.
   * blob: URLs are ephemeral and expire when the page closes,
   * so we must convert them during scanning while still valid.
   */
  async function blobUrlToDataUrl(blobUrl) {
    try {
      const response = await fetch(blobUrl);
      const blob = await response.blob();
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('FileReader failed'));
        reader.readAsDataURL(blob);
      });
    } catch (err) {
      console.warn('[XDM] blob->dataUrl failed:', blobUrl, err);
      return null;
    }
  }

  /**
   * Resolve all image attachments in a message by converting blob URLs to data URLs.
   */
  async function resolveImageAttachments(msg) {
    if (!msg.imageAttachments || msg.imageAttachments.length === 0) {
      return msg;
    }

    const resolved = [];
    for (const att of msg.imageAttachments) {
      const dataUrl = await blobUrlToDataUrl(att.blobUrl);
      if (dataUrl) {
        resolved.push({
          dataUrl,
          width: att.width,
          height: att.height
        });
      }
    }
    msg.imageAttachments = resolved;
    return msg;
  }

  /**
   * Resolve video attachments: fetch blob and store in videoBlobMap.
   * Videos are exported as separate files alongside the HTML.
   */
  async function resolveVideoAttachments(msg) {
    if (!msg.videoAttachments || msg.videoAttachments.length === 0) {
      return msg;
    }

    const resolved = [];

    for (let i = 0; i < msg.videoAttachments.length; i++) {
      const att = msg.videoAttachments[i];
      try {
        const response = await fetch(att.blobUrl);
        const blob = await response.blob();
        
        let mimeType = blob.type || 'video/mp4';
        let ext = mimeType.split('/')[1] || 'mp4';
        if (ext === 'x-m4v') ext = 'm4v';
        if (ext.length > 5) ext = 'mp4';

        const fileName = `video_${msg.id}_${i}.${ext}`;
        videoBlobMap.set(fileName, blob);

        resolved.push({
          type: 'video-file',
          fileName,
          mimeType,
          width: att.width,
          height: att.height,
          size: blob.size
        });
      } catch (err) {
        console.warn('[XDM] video fetch failed:', att.blobUrl, err);
      }
    }

    msg.videoAttachments = resolved;
    return msg;
  }

  async function scanMessages() {
    if (!domParser) {
      return;
    }

    const nodes = document.querySelectorAll(
      '[data-testid^="message-"]:not([data-testid^="message-text-"])'
    );

    const newlyCaptured = [];

    for (const node of nodes) {
      const msg = domParser.parse(node);
      if (msg && deduplicator.isNew(msg.id)) {
        await resolveImageAttachments(msg);
        await resolveVideoAttachments(msg);
        newlyCaptured.push(msg);
      }
    }

    if (newlyCaptured.length > 0) {
      // We scroll upward to load history, so newly seen messages are generally older.
      state.messages = [...newlyCaptured, ...state.messages];
    }

    notifyBackground('STATE_UPDATE', {
      payload: {
        status: state.running ? 'running' : state.done ? 'done' : 'idle',
        messageCount: state.messages.length,
        done: state.done,
        conversationId: state.conversationId,
        error: state.error,
        scrollDiag: state.scrollDiag,
        meta: {
          myHandle: state.myHandle,
          otherHandle: state.otherHandle
        },
        messages: state.messages
      }
    });
  }

  async function finishCapture(result) {
    if (!state.running) {
      return;
    }

    if (result && result.success === false) {
      state.running = false;
      state.done = false;
      state.error = `Scroll failed: ${result.reason || 'unknown'}`;
      notifyBackground('STATE_UPDATE', {
        payload: {
          status: 'error',
          messageCount: state.messages.length,
          done: false,
          conversationId: state.conversationId,
          error: state.error,
          scrollDiag: {
            at: Date.now(),
            phase: 'done-error',
            ...result
          },
          meta: {
            myHandle: state.myHandle,
            otherHandle: state.otherHandle
          },
          messages: state.messages
        }
      });
      return;
    }

    state.running = false;
    state.done = true;
    await scanMessages();

    notifyBackground('DONE', {
      messages: state.messages,
      meta: {
        myHandle: state.myHandle,
        otherHandle: state.otherHandle
      }
    });
  }

  async function startCapture() {
    state.conversationId = detectConversationId();
    if (!state.conversationId) {
      state.error = 'Not on conversation page';
      notifyBackground('STATE_UPDATE', {
        payload: {
          status: 'error',
          error: state.error,
          messageCount: state.messages.length,
          done: false
        }
      });
      return;
    }

    state.running = true;
    state.done = false;
    state.error = null;
    state.messages = [];
    state.myHandle = extractMyHandle();
    state.otherHandle = extractOtherHandle();
    deduplicator.reset();
    videoBlobMap.clear();

    await scanMessages();

    const started = scroller.start(
      (diag) => {
        state.scrollDiag = {
          at: Date.now(),
          ...diag
        };
        console.debug('[XDM][scroll]', state.scrollDiag);
        scanMessages();
      },
      (result) => {
        finishCapture(result);
      }
    );

    if (!started) {
      state.running = false;
      state.done = false;
      state.error = 'Cannot find dm-message-list container';
      notifyBackground('STATE_UPDATE', {
        payload: {
          status: 'error',
          messageCount: state.messages.length,
          done: false,
          conversationId: state.conversationId,
          error: state.error,
          scrollDiag: state.scrollDiag,
          meta: {
            myHandle: state.myHandle,
            otherHandle: state.otherHandle
          },
          messages: state.messages
        }
      });
      return;
    }
  }

  function stopCapture() {
    state.running = false;
    scroller.stop();

    notifyBackground('STATE_UPDATE', {
      payload: {
        status: 'stopped',
        messageCount: state.messages.length,
        done: false,
        conversationId: state.conversationId,
        error: null,
        scrollDiag: state.scrollDiag,
        meta: {
          myHandle: state.myHandle,
          otherHandle: state.otherHandle
        },
        messages: state.messages
      }
    });
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'START_CAPTURE') {
      startCapture();
      sendResponse({ ok: true });
      return;
    }

    if (message?.type === 'STOP_CAPTURE') {
      stopCapture();
      sendResponse({ ok: true });
      return;
    }

    if (message?.type === 'DOWNLOAD_VIDEOS') {
      downloadAllVideos(message.baseName);
      sendResponse({ ok: true });
      return;
    }

    sendResponse({ ok: false });
  });

  async function blobToDataUrlDirect(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('FileReader failed'));
      reader.readAsDataURL(blob);
    });
  }

  async function downloadAllVideos(baseName) {
    if (!baseName) return;
    for (const [fileName, blob] of videoBlobMap.entries()) {
      try {
        const dataUrl = await blobToDataUrlDirect(blob);
        notifyBackground('DOWNLOAD_ASSET', {
          filename: `${baseName}/videos/${fileName}`,
          dataUrl: dataUrl
        });
        await new Promise(resolve => globalScope.setTimeout(resolve, 50));
      } catch (err) {
        console.warn('[XDM] Download asset failed', fileName, err);
      }
    }
  }

  function syncConversationContext() {
    const conversationId = detectConversationId();
    if (conversationId && conversationId !== state.conversationId) {
      state.conversationId = conversationId;
      notifyBackground('PAGE_READY', { conversationId });
    }
  }

  const observer = new MutationObserver(() => {
    syncConversationContext();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  globalScope.addEventListener('popstate', syncConversationContext);

  const originalPushState = history.pushState;
  history.pushState = function patchedPushState() {
    const result = originalPushState.apply(this, arguments);
    syncConversationContext();
    return result;
  };

  const originalReplaceState = history.replaceState;
  history.replaceState = function patchedReplaceState() {
    const result = originalReplaceState.apply(this, arguments);
    syncConversationContext();
    return result;
  };

  syncConversationContext();
})(typeof globalThis !== 'undefined' ? globalThis : this);
