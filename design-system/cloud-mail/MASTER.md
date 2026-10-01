# Cloud Mail · Global design system

Purpose: a responsive mail workspace and a permission-aware administration console for the existing maillab/cloud-mail Worker. The existing `mail-vue` interface and its source remain untouched.

## Product feel

Glassmorphism with restraint: a pale blue-grey canvas, cool translucent navigation, soft ambient light, fine white borders, and a clear opaque reading surface. Keep long-form email content at full contrast. The UI should feel calm and private, like an organised desktop workspace.

## Tokens

| Token | Value | Use |
|---|---|---|
| `--ink` | `#182433` | Main text and headings |
| `--muted` | `#536477` | Supporting text (minimum 4.5:1 on white) |
| `--primary` | `#315EEB` | Primary action, selected navigation, links |
| `--primary-dark` | `#2348C5` | Hover and focus accents |
| `--mint` | `#DFF5EE` | Quiet status and selected soft surface |
| `--amber` | `#E5A443` | Small unread/activity accent only |
| `--canvas` | `#EEF4F9` | App background |
| `--surface` | `rgba(255,255,255,.82)` | Frosted panels |
| `--paper` | `#FFFFFF` | Email reading and form surfaces |
| `--line` | `#DFE7EF` | Borders and dividers |
| `--success` | `#18794E` | Success states |
| `--danger` | `#B42318` | Destructive actions and errors |

Typography uses a system sans stack with stable Chinese fallbacks: `Inter, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`. Use 14–16px body text, 28–36px page titles, and a 1.55 body line-height. Avoid mono fonts outside technical identifiers.

## Layout and components

- Desktop shell: 248px navigation, flexible mail list (360–440px), and a reader that fills the remaining width.
- Tablet: collapse navigation to an icon rail and allow the reader to take the full remaining pane.
- Mobile (375px onward): one surface at a time, a visible back control, and a fixed bottom navigation only where it improves reach. Never introduce horizontal page scrolling.
- Frosted sidebar: opaque enough to keep all text legible (`backdrop-filter: blur(18px)`, white tint >= 82%, visible border).
- Reading pane and forms: plain white surfaces with comfortable line length; do not blur or reduce email-body contrast.
- Buttons, icon actions, checkboxes and list rows must have visible hover/focus states. Touch targets are at least 44 × 44px.
- Use Lucide SVG icons consistently; never use emoji as interface icons.
- Preserve loading, empty, offline, forbidden and error states. Mark demo data visibly as a demo.
- Motion is limited to 150–220ms opacity/color/shadow transitions. Respect `prefers-reduced-motion`.

## Accessibility and responsive review

Use landmarks, headings in order, associated form labels, keyboard-operable buttons, a visible 2px focus ring, and descriptive labels for icon-only actions. Color is never the only signal. Maintain WCAG AA text contrast (4.5:1 body, 3:1 large text/UI controls). Verify 375, 768, 1024 and 1440px widths, plus keyboard-only operation and reduced-motion settings.

## Avoid

No low-contrast translucent body text, blurred email content, busy ambient gradients behind message bodies, low-density mobile tables, layout-shifting hover transforms, unlabelled icon buttons, fake production data without a demo badge, or external image loading from email bodies by default.

## Cloud Mail behavior constraints

Use the backend's actual mailbox/account identifiers and cursor pagination. Admin visibility comes from `loginUserInfo.permKeys`, never a client-supplied role name. The browser never receives the backend bearer token. Do not submit masked credentials back to settings APIs.
