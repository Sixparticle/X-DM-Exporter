(function initDomParser(globalScope) {
  function extractMessageId(node) {
    if (!node || !node.getAttribute) {
      return null;
    }
    const testId = node.getAttribute('data-testid') || '';
    const match = testId.match(/^message-(?:text-)?([\w-]+)$/);
    return match ? match[1] : null;
  }

  function cleanText(raw) {
    return String(raw || '')
      .replace(/(\n\d{1,2}:\d{2})+\s*$/g, '')
      .trim();
  }

  function extractText(bubbleNode) {
    const uuid = extractMessageId(bubbleNode);
    const selector = uuid ? `[data-testid="message-text-${uuid}"]` : null;
    const textNode = selector ? bubbleNode.querySelector(selector) : null;
    const rawText = (textNode || bubbleNode).innerText || '';
    return cleanText(rawText);
  }

  function detectSenderByColor(bubbleNode) {
    try {
      const bubble = bubbleNode.querySelector('[class*="bg-"]') || bubbleNode;
      const bg = globalScope.getComputedStyle(bubble).backgroundColor;
      const nums = (bg.match(/\d+/g) || []).map(Number);
      if (nums.length >= 3) {
        const r = nums[0];
        const b = nums[2];
        return b > r + 30 ? 'self' : 'other';
      }
    } catch (error) {
      return 'other';
    }
    return 'other';
  }

  function detectSender(bubbleNode) {
    const classHost = bubbleNode.closest('[class*="justify-"]') || bubbleNode;
    const className = String(classHost.className || '');

    if (className.includes('justify-end')) {
      return 'self';
    }
    if (className.includes('justify-start')) {
      return 'other';
    }

    try {
      const styleHost = bubbleNode.closest('[style*="justify"]') || bubbleNode;
      const style = globalScope.getComputedStyle(styleHost);
      if (style.justifyContent === 'flex-end') {
        return 'self';
      }
      if (style.justifyContent === 'flex-start') {
        return 'other';
      }
    } catch (error) {
      return detectSenderByColor(bubbleNode);
    }

    return detectSenderByColor(bubbleNode);
  }

  function extractTimestampDisplay(bubbleNode) {
    const timeNode = bubbleNode.querySelector('time');
    if (timeNode) {
      const dateTime = timeNode.getAttribute('datetime');
      if (dateTime) {
        const date = new Date(dateTime);
        if (!Number.isNaN(date.getTime())) {
          const hh = String(date.getHours()).padStart(2, '0');
          const min = String(date.getMinutes()).padStart(2, '0');
          return `${hh}:${min}`;
        }
      }
      if (timeNode.textContent) {
        const raw = timeNode.textContent.trim();
        const m = raw.match(/^(\d{1,2}:\d{2})$/);
        if (m) {
          return m[1];
        }
        return raw;
      }
    }

    const fullText = bubbleNode.innerText || '';
    const matches = fullText.match(/\b\d{1,2}:\d{2}\b/g);
    if (matches && matches.length > 0) {
      return matches[matches.length - 1];
    }

    return '';
  }

  function normalizeDayLabel(raw) {
    const text = String(raw || '').trim();
    if (!text) {
      return '';
    }

    if (/^(today|今天)$/i.test(text)) {
      return 'Today';
    }
    if (/^(yesterday|昨天)$/i.test(text)) {
      return 'Yesterday';
    }

    const cnYmd = text.match(/^(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/);
    if (cnYmd) {
      const yyyy = cnYmd[1];
      const mm = String(cnYmd[2]).padStart(2, '0');
      const dd = String(cnYmd[3]).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }

    const cnMd = text.match(/^(\d{1,2})月\s*(\d{1,2})日/);
    if (cnMd) {
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(cnMd[1]).padStart(2, '0');
      const dd = String(cnMd[2]).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }

    return text;
  }

  function pickDateLabelFromText(text) {
    const oneLine = String(text || '').trim();
    if (!oneLine || oneLine.length > 28 || oneLine.includes('\n')) {
      return '';
    }

    const maybeDate = /today|yesterday|今天|昨天|\d{4}年\d{1,2}月\d{1,2}日|\d{1,2}月\d{1,2}日/i.test(oneLine);
    if (!maybeDate) {
      return '';
    }
    return normalizeDayLabel(oneLine);
  }

  function extractDayLabel(bubbleNode) {
    // Search nearby previous siblings/ancestors for day separator labels.
    let cursor = bubbleNode;
    let steps = 0;

    while (cursor && steps < 120) {
      let prev = cursor.previousElementSibling;
      while (prev && steps < 120) {
        steps += 1;

        const direct = pickDateLabelFromText(prev.innerText);
        if (direct) {
          return direct;
        }

        const nested = prev.querySelectorAll ? prev.querySelectorAll('*') : [];
        for (const node of nested) {
          const label = pickDateLabelFromText(node.innerText);
          if (label) {
            return label;
          }
        }

        prev = prev.previousElementSibling;
      }

      cursor = cursor.parentElement;
    }

    return '';
  }

  function extractMediaLinks(bubbleNode) {
    const links = new Set();

    const mediaAnchors = bubbleNode.querySelectorAll('a[href]');
    for (const anchor of mediaAnchors) {
      const href = anchor.href || '';
      if (!href) {
        continue;
      }

      const isTweet = /\/status\/\d+/.test(href);
      const isMedia = /pbs\.twimg\.com|video\.twimg\.com|ton\.twitter\.com|x\.com\/i\//.test(href);
      if (isTweet || isMedia) {
        links.add(href);
      }
    }

    const imageNodes = bubbleNode.querySelectorAll('img[src]');
    for (const image of imageNodes) {
      const src = image.src || '';
      if (!src) {
        continue;
      }
      const isAvatar = /profile_images|default_profile_images|emoji/.test(src);
      if (!isAvatar && /pbs\.twimg\.com|ton\.twitter\.com/.test(src)) {
        links.add(src);
      }
    }

    const videoNodes = bubbleNode.querySelectorAll('video[src], source[src]');
    for (const video of videoNodes) {
      const src = video.src || '';
      if (!src) {
        continue;
      }
      if (/video\.twimg\.com|pbs\.twimg\.com|ton\.twitter\.com/.test(src)) {
        links.add(src);
      }
    }

    return Array.from(links);
  }

  /**
   * Extract DM image attachments (blob URLs) from the message node.
   * X renders DM images as <img alt="attachment" src="blob:https://x.com/...">.
   */
  function extractImageAttachments(bubbleNode) {
    const attachments = [];
    const imgs = bubbleNode.querySelectorAll('img[alt="attachment"]');
    for (const img of imgs) {
      const src = img.src || '';
      if (src && src.startsWith('blob:')) {
        attachments.push({
          blobUrl: src,
          width: img.naturalWidth || img.width || 0,
          height: img.naturalHeight || img.height || 0
        });
      }
    }
    return attachments;
  }

  /**
   * Extract DM video attachments (blob URLs) from the message node.
   * X renders DM videos as <video src="blob:..." poster="blob:..." autoplay loop>.
   */
  function extractVideoAttachments(bubbleNode) {
    const attachments = [];
    const videos = bubbleNode.querySelectorAll('video[src]');
    for (const video of videos) {
      const src = video.src || '';
      if (src && src.startsWith('blob:')) {
        attachments.push({
          blobUrl: src,
          posterUrl: video.poster || '',
          width: video.videoWidth || video.clientWidth || 0,
          height: video.videoHeight || video.clientHeight || 0,
          videoElement: video
        });
      }
    }
    return attachments;
  }

  function parse(node) {
    if (!node || !node.getAttribute) {
      return null;
    }

    const id = extractMessageId(node);
    if (!id) {
      return null;
    }

    return {
      id,
      text: extractText(node),
      sender: detectSender(node),
      timestamp: Date.now(),
      timestampDisplay: extractTimestampDisplay(node),
      dayLabel: extractDayLabel(node),
      mediaLinks: extractMediaLinks(node),
      imageAttachments: extractImageAttachments(node),
      videoAttachments: extractVideoAttachments(node)
    };
  }

  const api = {
    extractMessageId,
    cleanText,
    detectSender,
    extractMediaLinks,
    extractImageAttachments,
    extractVideoAttachments,
    parse
  };

  if (!globalScope.XDMExporter) {
    globalScope.XDMExporter = {};
  }
  globalScope.XDMExporter.domParser = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
