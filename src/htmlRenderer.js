(function initHtmlRenderer(globalScope) {
  function escapeHtml(input) {
    return String(input || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderMedia(mediaLinks) {
    if (!Array.isArray(mediaLinks) || mediaLinks.length === 0) {
      return '';
    }

    const links = mediaLinks
      .map((url) => {
        const safeUrl = escapeHtml(url);
        return `<a class="media-link" href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeUrl}</a>`;
      })
      .join('');

    return `<div class="media-card">${links}</div>`;
  }

  function renderImageAttachments(imageAttachments) {
    if (!Array.isArray(imageAttachments) || imageAttachments.length === 0) {
      return '';
    }
    const imgs = imageAttachments
      .map((att) => {
        if (!att.dataUrl) {
          return '';
        }
        return `<img class="chat-img" src="${att.dataUrl}" loading="lazy" />`;
      })
      .join('');
    return `<div class="img-group">${imgs}</div>`;
  }

  function renderVideoAttachments(videoAttachments) {
    if (!Array.isArray(videoAttachments) || videoAttachments.length === 0) {
      return '';
    }
    const items = videoAttachments
      .map((att) => {
        if (!att.fileName) {
          return '';
        }
        if (att.type === 'video-file') {
          return '<video class="chat-video" controls playsinline loop>'
            + `<source src="videos/${escapeHtml(att.fileName)}" type="${escapeHtml(att.mimeType || 'video/mp4')}" />`
            + '</video>';
        }
        return '';
      })
      .join('');
    return `<div class="video-group">${items}</div>`;
  }

  function render(messages, meta) {
    const ordered = Array.isArray(messages) ? [...messages] : [];
    const title = `${meta?.otherHandle || 'Conversation'} vs ${meta?.myHandle || 'Me'}`;

    let lastDay = '';
    const body = ordered
      .map((msg) => {
        const side = msg.sender === 'self' ? 'self' : 'other';
        const dayLabel = String(msg.dayLabel || '').trim();
        const dayDivider = dayLabel && dayLabel !== lastDay
          ? `<div class="day-divider"><span>${escapeHtml(dayLabel)}</span></div>`
          : '';
        if (dayLabel) {
          lastDay = dayLabel;
        }

        return [
          dayDivider,
          `<div class="row ${side}">`,
          `<div class="bubble ${side}">`,
          renderImageAttachments(msg.imageAttachments),
          renderVideoAttachments(msg.videoAttachments),
          msg.text ? `<div class="text">${escapeHtml(msg.text)}</div>` : '',
          renderMedia(msg.mediaLinks),
          `<div class="time">${escapeHtml(msg.timestampDisplay || '')}</div>`,
          '</div>',
          '</div>'
        ].join('');
      })
      .join('');

    return [
      '<!doctype html>',
      '<html lang="en">',
      '<head>',
      '<meta charset="utf-8">',
      `<title>${escapeHtml(title)}</title>`,
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      '<style>',
      'body{font-family:Segoe UI,Tahoma,sans-serif;background:#f3f4f6;margin:0;padding:24px;}',
      '.wrap{max-width:860px;margin:0 auto;background:#fff;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.08);padding:16px;}',
      '.header{font-weight:700;margin-bottom:12px;color:#111827;}',
      '.row{display:flex;margin:8px 0;}',
      '.day-divider{display:flex;justify-content:center;margin:14px 0 10px 0;}',
      '.day-divider span{background:#e5e7eb;color:#374151;border-radius:999px;padding:3px 10px;font-size:12px;}',
      '.row.self{justify-content:flex-end;}',
      '.row.other{justify-content:flex-start;}',
      '.bubble{max-width:72%;padding:10px 12px;border-radius:14px;line-height:1.4;}',
      '.bubble.self{background:#1d9bf0;color:white;}',
      '.bubble.other{background:#e5e7eb;color:#111827;}',
      '.time{font-size:12px;opacity:.75;margin-top:6px;}',
      '.media-card{margin-top:8px;padding-top:6px;border-top:1px solid rgba(0,0,0,.12);display:flex;flex-direction:column;gap:4px;}',
      '.media-link{word-break:break-all;color:inherit;text-decoration:underline;}',
      '.chat-img{max-width:100%;max-height:300px;border-radius:12px;margin-bottom:6px;display:block;object-fit:contain;}',
      '.img-group{display:flex;flex-direction:column;gap:4px;}',
      '.chat-video{max-width:100%;max-height:300px;border-radius:12px;margin-bottom:6px;display:block;}',
      '.video-group{display:flex;flex-direction:column;gap:4px;}',
      '.video-thumb-wrap{position:relative;display:inline-block;}',
      '.chat-video-thumb{max-width:100%;max-height:300px;border-radius:12px;display:block;filter:brightness(0.7);}',
      '.video-overlay{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);color:white;font-size:18px;font-weight:700;text-shadow:0 2px 8px rgba(0,0,0,.5);pointer-events:none;}',
      '</style>',
      '</head>',
      '<body>',
      '<div class="wrap">',
      `<div class="header">${escapeHtml(title)} (${ordered.length})</div>`,
      body,
      '</div>',
      '</body>',
      '</html>'
    ].join('');
  }

  if (!globalScope.XDMExporter) {
    globalScope.XDMExporter = {};
  }
  globalScope.XDMExporter.renderConversationHtml = render;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { render, escapeHtml };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
