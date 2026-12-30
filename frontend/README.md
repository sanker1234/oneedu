# OneEdu Frontend

React 19 + Vite 7 + Tailwind CSS 4 frontend for the OneEdu career platform.

## Commands

```bash
npm run dev        # Start the Vite development server
npm run build      # Production build
npm run lint       # ESLint + OneEdu design-system rules
npm test           # Node source-contract tests
npm run test:e2e   # Playwright layout + accessibility checks
```

## Design-system guardrails

UI work should start from the existing system before introducing new styles:

- Use tokens from `tailwind.config.js` and CSS variables in `src/index.css`
  (`canvas`, `panel`, `ink`, `muted`, `forest`, `ember`, `line`, ...).
- Reuse primitives and class helpers from `src/components/ui.jsx` and
  `src/lib/styles.js`.
- `npm run lint` enforces `@shadcn/lint` rules for raw Tailwind colors,
  unknown utility classes and dynamic component class names.
- Do not add one-off hex colors, gradients, glass effects or hand-rolled
  duplicates of shared buttons/cards/badges.
- Use real catalogue/API content only. Do not invent metrics, testimonials,
  learners or course data to fill a layout.
- Respect reduced motion (`useReducedMotion` / existing motion tokens) and keep
  keyboard focus, labels and contrast intact.

## Playwright checks

`npm run test:e2e` starts a Vite server and verifies pages at desktop and mobile
widths for horizontal overflow, console errors and WCAG 2.1 A/AA axe violations.
It also checks the public landing/login pages, skip link and protected-route
redirect without needing a backend.

Authenticated checks for the dashboard, specialization, learning studio and role
roadmap are opt-in and require a running backend plus a read-only session token:

```bash
E2E_TOKEN="<jwt>" npm run test:e2e
```

Use a learner whose saved branch differs from Computer Science & Engineering to
verify the cross-branch sidebar state, and use a read-only session token. Never
commit tokens, credentials or generated Playwright artifacts
(`test-results/`, `playwright-report/`).
