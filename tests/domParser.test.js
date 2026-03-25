const test = require('node:test');
const assert = require('node:assert/strict');

const mockGlobal = {
  getComputedStyle(node) {
    return { justifyContent: node._justify || 'flex-start', backgroundColor: 'rgb(120, 120, 120)' };
  }
};

global.getComputedStyle = mockGlobal.getComputedStyle;

const domParser = require('../src/domParser.js');

function createBubbleNode({
  testId,
  className = '',
  text = '',
  messageText = '',
  timeText = '',
  mediaLinks = []
}) {
  const timeNode = timeText
    ? {
        textContent: timeText,
        getAttribute(attr) {
          return attr === 'datetime' ? '2026-03-24T13:19:00.000Z' : null;
        }
      }
    : null;

  const textNode = {
    innerText: messageText || text
  };

  const anchors = mediaLinks.map((href) => ({ href }));

  return {
    className,
    _justify: className.includes('justify-end') ? 'flex-end' : 'flex-start',
    innerText: text,
    getAttribute(attr) {
      if (attr === 'data-testid') {
        return testId;
      }
      return null;
    },
    closest(selector) {
      if (selector.includes('justify-') && className.includes('justify-')) {
        return { className, _justify: this._justify };
      }
      return null;
    },
    querySelector(selector) {
      if (selector.startsWith('[data-testid="message-text-')) {
        return textNode;
      }
      if (selector === 'time') {
        return timeNode;
      }
      return null;
    },
    querySelectorAll(selector) {
      if (selector === 'a[href]') {
        return anchors;
      }
      return [];
    }
  };
}

test('extractMessageId should read UUID from message-*', () => {
  const node = createBubbleNode({ testId: 'message-abc-123' });
  assert.equal(domParser.extractMessageId(node), 'abc-123');
});

test('cleanText should remove trailing duplicated timestamps', () => {
  assert.equal(domParser.cleanText('hello\n13:19\n13:19'), 'hello');
});

test('detectSender should return self for justify-end and other for justify-start', () => {
  const selfNode = createBubbleNode({ testId: 'message-a', className: 'flex justify-end' });
  const otherNode = createBubbleNode({ testId: 'message-b', className: 'flex justify-start' });

  assert.equal(domParser.detectSender(selfNode), 'self');
  assert.equal(domParser.detectSender(otherNode), 'other');
});

test('parse should create message object with media links', () => {
  const node = createBubbleNode({
    testId: 'message-media-id',
    className: 'flex justify-start',
    text: 'photo\n13:19\n13:19',
    mediaLinks: ['https://pbs.twimg.com/media/abc.jpg']
  });

  const parsed = domParser.parse(node);
  assert.ok(parsed);
  assert.equal(parsed.id, 'media-id');
  assert.equal(parsed.text, 'photo');
  assert.equal(parsed.sender, 'other');
  assert.equal(parsed.mediaLinks.length, 1);
});

test('parse should output time-only timestampDisplay and dayLabel', () => {
  const node = createBubbleNode({
    testId: 'message-time-id',
    className: 'flex justify-start',
    text: 'hello\n13:19\n13:19',
    timeText: '13:19'
  });

  node.previousElementSibling = {
    innerText: 'Today',
    previousElementSibling: null,
    querySelectorAll() {
      return [];
    }
  };

  const parsed = domParser.parse(node);
  assert.ok(parsed);
  assert.match(parsed.timestampDisplay, /^\d{1,2}:\d{2}$/);
  assert.equal(parsed.dayLabel, 'Today');
});
