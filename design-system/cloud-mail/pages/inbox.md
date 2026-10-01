# Inbox page override

Use the global design tokens and interaction rules in `../MASTER.md`.

- Use a three-column desktop workspace: compact frosted navigation, scrollable message list and solid white reader.
- Keep search, account selector, unread filter and refresh controls in a short command row.
- Email rows show sender, subject, a two-line safe preview, account/time, read state and a labelled star action.
- Use subtle selected blue tint and a 3px leading indicator. New unread mail uses a dot and semibold text as well as color.
- The reader shows sender/recipient, timestamp, safe attachment chips, and a sandboxed, sanitized body. Hide remote images until the user explicitly opts in.
- Compose opens a responsive modal or mobile sheet with labelled recipient/subject fields, rich-text controls, attachment-size feedback and a disabled/loading send button. Preserve the draft if sending fails or times out.
- Empty state gives a concise next action. In demo mode show an unmistakable “演示数据” badge.
- Mobile shows either list or reader, never both squeezed into tiny columns.
