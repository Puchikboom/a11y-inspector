# A11y Inspector

Original browser-based release quality tool for trusted static website builds. Unlike Sentinel QA's static analysis, this uses Chromium and axe-core at desktop and mobile sizes.

```mermaid
flowchart LR
 A[Built local site] --> B[Loopback HTTP server]
 B --> C[Chromium desktop and mobile]
 C --> D[axe rules and overflow check]
 D --> E[JSON report and CI exit code]
```

## Run

Node 24+ (native TypeScript stripping), Chromium via Playwright.

```bash
npm install
npx playwright install chromium
npm test
node inspector.ts fixtures/clean report.json /
node inspector.ts ./dist site-report.json / /products/
```

Results list violation IDs, impact, selectors, help URLs and manual-review candidates per viewport. Exit codes: 0 no detected violations/overflow; 1 findings; 2 operational/configuration error. The CLI refuses overwriting reports. CI exercises clean and deliberately broken fixtures and a symlink boundary test.

## Scope

Not an accessibility certification. Automated WCAG-tagged axe rules and horizontal overflow detection cover only part of accessibility. Manual keyboard, screen-reader, zoom, interaction and content review remain necessary. Only run on trusted local builds; the loopback server checks real paths, restricts file size and uses a network request filter to reduce external traffic. This is not a sandbox for malicious JavaScript, and pages relying on external resources may render differently. Browser dependencies are installed at CI time and transitive versions are not currently locked. No real client data or credentials.
