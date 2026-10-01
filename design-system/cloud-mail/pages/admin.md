# Admin console page override

Use the global design tokens and interaction rules in `../MASTER.md`.

- Keep the same frosted navigation and type scale as the mail workspace; indicate the admin area with an explicit “管理控制台” label.
- Overview uses four simple KPI cards and a lazily loaded trend chart, with an accessible table summary for the chart data.
- User and all-mail lists use labelled filters, compact but readable rows, selected-state contrast and clearly separated destructive controls.
- Settings show only safe, editable operational toggles. Never display masked secrets as editable text or resend them to the backend. Keep upstream website visual settings out of this custom frontend.
- Render only modules present in the user's authoritative permission keys. A direct URL to an unavailable module shows a permission message and a path back.
- Demo values carry a persistent “演示数据” badge and never imply writes to the real backend.
