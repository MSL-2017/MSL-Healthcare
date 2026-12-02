import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { get as httpGet } from "node:http";
import { chromium } from "playwright-core";

const base = new URL(process.env.PREVIEW_URL || "http://127.0.0.1:3016");
const canonical = "https://www.mslhealthcare.co.uk";
const preview = base.hostname.endsWith(".vercel.app");
const appDirectory = new URL("../app/", import.meta.url);

async function publicPages(directory = appDirectory, path = "/") {
  const entries = await readdir(directory, { withFileTypes: true });
  const pages = entries.some(entry => entry.name === "page.tsx") ? [path] : [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      pages.push(...await publicPages(new URL(`${entry.name}/`, directory), `${path.replace(/\/$/, "")}/${entry.name}`));
    }
  }
  return pages.sort();
}

async function get(path) {
  const response = await fetch(new URL(path, base), { redirect: "manual" });
  assert.equal(response.status, 200, path);
  return response;
}

function requestAsHost(host) {
  return new Promise((resolve, reject) => {
    httpGet(new URL("/register", base), { headers: { Host: host } }, response => {
      response.resume();
      resolve(response);
    }).on("error", reject);
  });
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});

try {
  const page = await browser.newPage();
  const sitemap = await get("/sitemap.xml");
  assert.match(sitemap.headers.get("content-type"), /xml/i);
  const urls = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.querySelector("parsererror") || doc.documentElement.localName !== "urlset" ||
        doc.documentElement.namespaceURI !== "http://www.sitemaps.org/schemas/sitemap/0.9") {
      throw new Error("Invalid sitemap XML");
    }
    return [...doc.querySelectorAll("url > loc")].map(node => node.textContent);
  }, await sitemap.text());
  const routes = await publicPages();
  assert.deepEqual(urls.sort(), routes.map(path => new URL(path, canonical).href).sort());

  const robots = await get("/robots.txt");
  assert.match(robots.headers.get("content-type"), /text\/plain/i);
  const rules = (await robots.text()).trim().split(/\r?\n/).filter(Boolean);
  assert.deepEqual(rules.sort(), ["User-Agent: *", "Allow: /", "Disallow: /api/", `Sitemap: ${canonical}/sitemap.xml`].sort());

  const titles = new Set();
  const descriptions = new Set();
  for (const path of routes) {
    const expected = new URL(path, canonical).href;
    const response = await get(path);
    const robotsHeader = response.headers.get("x-robots-tag") || "";
    assert.doesNotMatch(robotsHeader, /\bnofollow\b/i, path);
    if (preview) assert.match(robotsHeader, /\bnoindex\b/i, path);
    else assert.doesNotMatch(robotsHeader, /\bnoindex\b/i, path);

    const meta = await page.evaluate(html => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const content = selector => doc.querySelector(selector)?.getAttribute("content");
      return {
        title: doc.title,
        description: content('meta[name="description"]'),
        canonicals: [...doc.querySelectorAll('link[rel="canonical"]')].map(link => link.getAttribute("href")),
        ogUrl: content('meta[property="og:url"]'),
        robots: [...doc.querySelectorAll('meta[name="robots"], meta[name="googlebot"]')].map(tag => tag.content),
        verification: doc.head.querySelector('meta[name="google-site-verification"]')?.content,
        organisation: [...doc.querySelectorAll('script[type="application/ld+json"]')]
          .map(script => JSON.parse(script.textContent)).find(data => data["@type"] === "Organization"),
      };
    }, await response.text());
    assert.match(meta.title, /\| MSL Healthcare$/, path);
    assert.ok(meta.description?.trim(), path);
    assert.ok(!titles.has(meta.title) && !descriptions.has(meta.description), `Duplicate SEO metadata on ${path}`);
    titles.add(meta.title);
    descriptions.add(meta.description);
    assert.equal(meta.canonicals.length, 1, path);
    assert.equal(new URL(meta.canonicals[0]).href, expected, path);
    assert.equal(new URL(meta.ogUrl).href, expected, path);
    assert.doesNotMatch(meta.robots.join(","), /\b(?:noindex|nofollow|none)\b/i, path);

    if (path === "/") {
      assert.equal(meta.organisation?.["@context"], "https://schema.org");
      assert.equal(meta.organisation.url, expected);
      assert.equal(meta.organisation.logo, `${canonical}/msl-healthcare.webp`);
      assert.equal(meta.organisation.telephone, "+44 333 733 2020");
      assert.equal(meta.organisation.email, "info@mslhealthcare.co.uk");
      assert.deepEqual(meta.organisation.address, {
        "@type": "PostalAddress",
        streetAddress: "Hickman Building, Runway East, 2 Whitechapel Road",
        addressLocality: "London",
        postalCode: "E1 1EW",
        addressCountry: "GB",
      });
      if (process.env.SEO_EXPECT_VERIFICATION) {
        assert.equal(meta.verification, process.env.SEO_EXPECT_VERIFICATION);
      }
    }
  }

  if (["127.0.0.1", "localhost"].includes(base.hostname)) {
    const temporary = await requestAsHost("example-project.vercel.app");
    assert.equal(temporary.statusCode, 200);
    assert.equal(temporary.headers["x-robots-tag"], "noindex, follow");
    const primary = await requestAsHost("www.mslhealthcare.co.uk");
    assert.equal(primary.statusCode, 200);
    assert.equal(primary.headers["x-robots-tag"], undefined);
  }
  console.log(`SEO passed for ${routes.length} public pages on ${base.origin}.`);
} finally {
  await browser.close();
}
