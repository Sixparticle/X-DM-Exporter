# Manual E2E Checklist

## Session Sizes

- Small conversation: under 50 messages
- Medium conversation: 50 to 500 messages
- Large conversation: over 500 messages

## Steps

1. Load unpacked extension from dist/x-dm-exporter-package.
2. Open https://x.com/i/chat/{conversationId}.
3. Open popup and click Start.
4. Observe status and captured count updates.
5. Wait until done and verify download appears.
6. Open exported HTML and validate AC-01 to AC-06.

## Acceptance Criteria Mapping

- AC-01: Page auto-scrolls upward after Start.
- AC-02: Scroll stops at top and message count is close to visible total.
- AC-03: No duplicate messages in exported HTML.
- AC-04: Other messages on left, self messages on right.
- AC-05: Media links remain clickable in exported HTML.
- AC-06: No sudden jump back to bottom during auto-scroll.
