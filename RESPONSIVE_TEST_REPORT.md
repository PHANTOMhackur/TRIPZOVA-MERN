**31 December 2026 update:** [Remediation, nested Edge tests and screenshots](LATEST_REMEDIATION_PROGRESS.md) supersede earlier exact-point-only and overview-only limitations. No live activation.

# Local Edge verification
Run a local client build with TRIPZOVA_DEPLOY_TARGET=local, then node responsive.mjs from client. Loopback preview + demo handler only; external browser requests blocked.
Customer home, Admin, Partner and Driver overviews: 320, 360, 390, 430, 768, 820, 1024, 1280, 1440 and 1920 CSS px at 900px high. 40/40 page widths passed, visible hero/topbar required. At 320px injected a long unbroken reference and amount into hero text or dashboard title. Drawer opening/Escape at 390 and compact toggle at 1280 passed for all three dashboards.
Screenshots in screenshots/ at 390 and 1440. Initial Partner/Driver blank screens traced to missing ArrowUpRight import. Corrected legacy wordmark styling and mobile quick navigation after screenshot review.
Not a full accessibility audit. Nested pages, dialogs, every table, real long financial records, zoom, touch devices and live maps are not certified.
