# MSL Healthcare website

The MSL Healthcare recruitment website is built with Next.js App Router, React, TypeScript and Tailwind CSS. The client deployment runs on [Vercel](https://mslhealthcare2017.vercel.app/).

## Install and run

Use Node.js 20.9 or later and npm. Install the locked dependencies and start the development server.

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Search indexing

The canonical origin is `https://www.mslhealthcare.co.uk`. The app serves `/sitemap.xml` and `/robots.txt`. Vercel hostnames send `X-Robots-Tag: noindex, follow` while still allowing crawlers to fetch public pages and read the directive.

After the canonical domain is serving this app, add the `https://www.mslhealthcare.co.uk/` URL-prefix property in Google Search Console. Copy the `content` value from its HTML tag into the production `GOOGLE_SITE_VERIFICATION` environment variable, redeploy, and confirm the tag on the public homepage. Verify the property, then submit `https://www.mslhealthcare.co.uk/sitemap.xml` in Search Console.

## Enquiry delivery

Set `RESEND_API_KEY`, `RESEND_FROM_EMAIL` and `RESEND_TO_EMAIL` as server-side environment variables in Vercel Production. Use a send-enabled API key for the verified sending domain, a sender on that domain, and `info@mslhealthcare.co.uk` as the recipient. For local delivery use a gitignored `.env.local`, following `.env.example`. Pages and mocked tests work without live credentials.

The four forms share `POST /api/enquiries`. It validates form-specific fields, screens a honeypot, applies per-instance request limits and sends text-only submissions through Resend with an idempotency key. A successful API response confirms Resend accepted the request. Verify mailbox delivery with the email's Delivered event in Resend. Use synthetic details when testing.

## Build and test

```sh
npm run lint
npm run build
npm run typecheck
npm run start
```

The browser suites use Playwright Core and a local Chrome installation. Set `CHROME_PATH` if Chrome is outside the default Windows install location. With the production preview running, use these PowerShell commands.

```powershell
$env:PREVIEW_URL = 'http://localhost:3000'
npm run test:site
npm run test:seo
npm run test:cookies
npm run test:enquiries
node qa/homepage.mjs
node qa/partners.mjs
```

## Content and deployment

- Page routes and shared components are in `app/`. Public assets are in `public/`, with sources and usage terms in [IMAGE-CREDITS.md](IMAGE-CREDITS.md).
- Candidate Compliance uses the three published company policy PDFs listed in `app/candidate-compliance/resources.ts`. Their handoff copies are in `docs/policies/`.
- The cookie preference record is first-party and versioned. Update the policy and increment the consent version when storage purposes change.
- Vercel installs the locked dependencies and runs `npm run build` using the Next.js preset. On the existing project, a push to the original connected repository's `main` branch triggers a production build. Once Vercel reports Ready, smoke-test the homepage, Candidate Compliance, Cookie Policy and enquiry routes. The client repository is a source handoff. Publishing to it does not repoint or redeploy the live site.
