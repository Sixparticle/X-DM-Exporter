let currentTabId = null;
let pollTimer = null;

const statusText = document.getElementById('statusText');
const countText = document.getElementById('countText');
const diagText = document.getElementById('diagText');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const exportBtn = document.getElementById('exportBtn');

function sendToBackground(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      resolve(response || { ok: false, error: chrome.runtime.lastError?.message || 'No response' });
    });
  });
}

async function loadActiveTabId() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTabId = tabs[0]?.id ?? null;
}

function setButtons(state) {
  const status = state?.status || 'idle';
  const done = Boolean(state?.done);

  startBtn.disabled = status === 'running' || currentTabId === null;
  stopBtn.disabled = status !== 'running';
  exportBtn.disabled = (!done && (state?.messageCount || 0) === 0) || currentTabId === null;
}

function setStatus(state) {
  const count = Number(state?.messageCount || 0);
  const status = state?.status || 'idle';
  const done = Boolean(state?.done);
  const error = state?.error;

  if (error) {
    statusText.textContent = `错误: ${error}`;
  } else if (done) {
    statusText.textContent = `✅ 完成，共 ${count} 条`;
  } else if (status === 'running') {
    statusText.textContent = '正在滚动并抓取...';
  } else if (status === 'stopped') {
    statusText.textContent = '已停止';
  } else {
    statusText.textContent = '空闲中';
  }

  countText.textContent = `已捕获 ${count} 条`;

  const diag = state?.scrollDiag;
  if (!diag) {
    diagText.textContent = 'diag: no data';
  } else {
    const stamp = new Date(diag.at || Date.now()).toLocaleTimeString();
    diagText.textContent = [
      `diag@${stamp}`,
      `phase=${diag.phase || 'unknown'}`,
      `before=${diag.before} after=${diag.after} max=${diag.maxScrollTop}`,
      `height=${diag.scrollHeight} client=${diag.clientHeight}`,
      `stuck=${diag.stuckCount} noRange=${diag.noRangeCount}`
    ].join('\n');
  }

  setButtons(state);
}

async function pollState() {
  if (currentTabId === null) {
    return;
  }
  const resp = await sendToBackground({ type: 'POPUP_GET_STATE', tabId: currentTabId });
  if (resp?.ok) {
    setStatus(resp.state);
  }
}

async function init() {
  await loadActiveTabId();
  await pollState();
  pollTimer = setInterval(pollState, 1000);
}

startBtn.addEventListener('click', async () => {
  if (currentTabId === null) {
    return;
  }
  await sendToBackground({ type: 'POPUP_START', tabId: currentTabId });
  await pollState();
});

stopBtn.addEventListener('click', async () => {
  if (currentTabId === null) {
    return;
  }
  await sendToBackground({ type: 'POPUP_STOP', tabId: currentTabId });
  await pollState();
});

exportBtn.addEventListener('click', async () => {
  if (currentTabId === null) {
    return;
  }
  await sendToBackground({ type: 'POPUP_EXPORT', tabId: currentTabId });
  await pollState();
});

window.addEventListener('beforeunload', () => {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
});

init();
