# Anup Dharangutti — Profile Site

This repository hosts the personal profile site for Anup Dharangutti, Test Automation Specialist with 14+ years of experience in QA, modular system design, and civic-grade engineering.

<a href="https://orcid.org/0009-0002-6995-0496" target="_blank" rel="me noopener noreferrer" aria-label="View ORCID record 0009-0002-6995-0496">
  <img src="https://orcid.org/sites/default/files/images/orcid_16x16.png" width="16" height="16" alt="ORCID iD icon">
  https://orcid.org/0009-0002-6995-0496
</a>

## 🌐 Site URL

The site is hosted at: **https://www.dharangutti.in** (via GitHub Pages)

## 📄 Pages

- **[Home](https://www.dharangutti.in/)** - Main profile page with overview and embedded content
- **[CV](https://www.dharangutti.in/cv.html)** - Professional curriculum vitae
- **[Contact](https://www.dharangutti.in/contact.html)** - Contact information and social links
- **[Engineering Notebook](https://www.dharangutti.in/engineering-notebook.html)** - Modular insights and weekly updates
- **[Sparks](https://www.dharangutti.in/thoughts/)** - Short personal observations and questions
- **[Automation Tips](https://www.dharangutti.in/automation-tips.html)** - Weekly test automation best practices
- **[White Papers](https://www.dharangutti.in/white-papers.html)** - Research papers on engineering topics
- **[Dharangutti Labs](https://www.dharangutti.in/labs/)** - Reproducible computational studies and publication assessments. See the [implementation and verification guide](labs/README.md).
- **[Celestial Calendar](https://www.dharangutti.in/celestial-calendar.html)** - Upcoming celestial events tracker

## Shared navigation

GitHub Pages renders `_includes/header.html` into each page and the generated notebook articles. Edit the links there and the header styles in `styles.css`. New standalone HTML pages need Jekyll front matter with `layout: null`, a link to `/styles.css`, and `{% include header.html %}` before the main content. Use the built site to preview navigation.

## Publishing a Spark

Edit [`_data/thoughts.yml`](_data/thoughts.yml) in GitHub. Copy this block, choose an unused ID and replace the date and text. Indent each line of text by four spaces.

```yaml
- id: t002
  date: "2026-08-14 20:15"
  text: |
    Replace this line with your Spark.
  published: false
```

- Enter the time in India Standard Time using the quoted 24-hour format above. Readers see their local time when JavaScript is available. The original India time is available on hover and without JavaScript.
- Add optional `title`, `category` and `tags` fields as in the sample. The homepage card uses the title, then falls back to the category or “Spark”. Write plain text and leave a blank line between paragraphs. The opening paragraph provides the preview. HTML displays literally.
- Set `published: true` to publish. Commit to a branch, open a pull request against `main`, check the results and merge when ready. One change can include several entries. The date controls ordering. Publishing takes effect on the next build regardless of the date. Matching dates and times sort by ID in ascending order.
- Edit the same block to update it. Keep the ID unchanged so links like `/thoughts/#t002` continue to work. Use lowercase IDs like `t001` and avoid reusing deleted IDs.
- Set `published: false` to unpublish or remove the block to delete it. Keep private drafts offline. The repository, pull requests and Git history are public, even for unpublished entries.

Jekyll updates [Sparks](https://www.dharangutti.in/thoughts/), its [RSS feed](https://www.dharangutti.in/thoughts/feed.xml) and the three latest homepage cards together. The homepage section stays hidden until the first published entry. The sitemap lists the timeline once because each Spark is an anchor on that page.

### Local preview and checks

Use the [existing Pages build](labs/README.md#running-locally) and open `http://127.0.0.1:4173/thoughts/`. To preview a draft, set its flag to true in a local copy, rebuild and restore the flag before committing. Serve only `_site`. After the build, check the YAML and rendered entries using the same Pages image.

```sh
docker run --rm -v "$PWD:/site:ro" -w /site --entrypoint ruby \
  ghcr.io/actions/jekyll-build-pages:v1.0.13 tests/check-thoughts.rb
npm run test:labs -- thoughts.spec.js
```

## Celestial calendar

The weekly GitHub Actions job runs `node generate-events.js` on Node 18 or newer. It reads Fred Espenak’s AstroPixels Sky Event Almanacs in GMT and writes upcoming predictions through the end of the second following year to `data/events.json`. It leaves the previous feed in place if a request fails or an almanac is incomplete. The calendar shows local times and links to NASA visibility maps for eclipses. Times represent predicted instants, with no assumed viewing duration.

## Technology Horizons (unpublished)

GitHub Pages excludes this feature via `_config.yml`. The source and forecast history remain in this public repository. To check publication, serve the Jekyll build output. Serving the repository root directly exposes excluded files.

To restore the feature, remove the Technology Horizons block from `exclude`, add `/technology-horizons.html` back to `_includes/header.html` and `sitemap.xml`, then rebuild and check the page and polls. To also restore the homepage preview, recover its navigation link, section, forecast statistics stylesheet and module, and preview styles from the commit before the feature was unpublished. Votes are local to each browser.

### Maintaining forecasts in `data/forecasts.json`

- To publish a new forecast, append one record with a unique, stable `id`, its original `publishedOn` date, and a `versions` array with its first version. Each version has a `date`, `horizon` (2031, 2041, 2046, or 2051), `category`, and `title`. Published dates use `YYYY-MM-DD` in UTC. Use the same date for `publishedOn` and the first version.
- Write a paragraph in `text`, a non-empty array of bullet strings in `points`, or both. When supplied together, the paragraph appears above the bullets.
- To revise an entry, append a full snapshot to `versions` in date order and keep the original date, ID, and earlier snapshots. To replace a placeholder in place, append the approved wording and omit `placeholder` on that version. The earlier sample remains labeled in the history.
- The latest effective version determines where the forecast appears. Future publication and revision dates take effect on or after the configured UTC date. Poll responses are saved per forecast version in the reader’s browser.

## Adding a White Paper

Include its feasibility assessment in the [Labs registry](_data/labs.json). Follow the [Labs guide](labs/README.md) before listing any executable model.

`white-papers.html` is the source of truth for the archived-paper list shown on the home page. To publish a new paper:

1. Add a `.paper-item` under `#paper-list-zenodo` in `white-papers.html` with `.paper-title`, `.paper-meta` and `.paper-description` elements.
2. Keep the paper’s license and attribution in its metadata. Add its artwork as a uniquely named `cover-…` symbol in `assets/images/paper-covers.svg`. Jekyll includes the symbols inline so mobile browsers can resolve their gradients and patterns. Use `<use href="#cover-…"/>` in the cover.
3. Keep the newest archived paper first. The homepage reads the first four cards automatically.
4. Add the matching `ScholarlyArticle` entry to the JSON-LD block in `white-papers.html`.

### Choosing a PDF source

- **Public site copy** — Only commit PDFs approved for public redistribution. Point `.cover`, `.read` and `.paper-download` at the same file in `/papers/`. These links work without JavaScript or Zenodo. Changing access on Zenodo does not remove a site copy.
- **Public site copy with a preferred Zenodo download** — Add `data-zenodo-download` to the local download link. Set `download` to the exact filename from Zenodo. The library and homepage switch each link to Zenodo only after verifying a unique public PDF with that name. To preserve a specific Zenodo API download URL, set it as the attribute value. The URL must match the verified record and file. Reading always uses the site copy.
- **Zenodo only** — Add `data-zenodo-access="unknown"` to the paper, link the cover and a `.view-record` action to the record, and omit PDF links. Include an empty `.access-label` in the metadata and a `.access-notice` with a message in a `span` and a link to `/contact.html`. Keep the abstract toggle. The shared `#pdf-actions` template supplies PDF links only after verification.

`assets/js/zenodo-access.js` retries transient failures and offers a per-paper retry if verification fails. Cached statistics never authorize a file. Analytics use Zenodo’s reported totals, exclude restricted downloads and do not count local reads or downloads.

The home page loads `assets/js/home-papers.js`, which fetches the library once, counts papers, Zenodo records and distinct topics, and builds the research cards. Use a `.topic` label on each paper and a `data-zenodo-record` on each archived paper. Live engagement data loads on the Research Analytics page. If the list cannot be loaded, it provides a link to the full white-papers page.

### Adding a new version or a second document

Follow the CAMEL entry. Keep one paper, one stable anchor and one `data-zenodo-record` pointing to the latest release. Update the date, DOI badge, title link, Zenodo icon, default BibTeX and structured metadata together. Analytics use the all-versions totals once.

For each document, verify the file against the Zenodo export, add a row to `.paper-documents` and set a short `data-document-label` for the homepage. Pair each abstract with its own heading. Keep previous DOIs, dates and BibTeX citations in `.version-history`, newest first. The latest entry shares the default citation. Update the version count on the toggle and retain the all-versions DOI.

## 🔍 SEO & Discoverability

### Sitemap (sitemap.xml)

The site includes an XML sitemap at `/sitemap.xml` that lists the canonical public pages and directly indexable PDFs with:
- **Canonical URLs**: `https://www.dharangutti.in` from the repository `CNAME`
- **Last Modified**: Included only when the date can be determined accurately from Git history

The sitemap follows the [Sitemap Protocol](https://www.sitemaps.org/protocol.html) standard and helps search engines discover and index all site content.

### Robots.txt

The `/robots.txt` file:
- Allows all search engines to crawl the site
- References the sitemap location
- Follows standard robots.txt conventions

### SEO Metadata

All HTML pages include comprehensive SEO metadata:

#### Meta Tags
- **Title**: Descriptive page titles with site/author name
- **Description**: Clear, compelling descriptions for search results
- **Keywords**: Relevant keywords for search engine indexing
- **Author**: Content attribution

#### Open Graph Tags (Social Media)
- `og:type` - Content type (website, article, or profile)
- `og:url` - Canonical URL
- `og:title` - Social media title
- `og:description` - Social media description
- `og:image` - Preview image (avatar.png)

#### Twitter Card Tags
- `twitter:card` - Card type (summary or summary_large_image)
- `twitter:url` - Canonical URL
- `twitter:title` - Twitter-specific title
- `twitter:description` - Twitter-specific description
- `twitter:image` - Twitter preview image

#### Additional Elements
- **Canonical URLs**: Prevent duplicate content issues
- **Structured Data**: JSON-LD schema on homepage for Person entity
- **Semantic HTML**: Using `<header>`, `<main>`, `<section>`, `<nav>` for better SEO

## 🔄 Maintaining SEO

### Updating the Sitemap

When adding new pages to the site:

1. Edit `sitemap.xml` and add a new `<url>` entry:
```xml
<url>
  <loc>https://www.dharangutti.in/new-page.html</loc>
  <lastmod>YYYY-MM-DD</lastmod>
</url>
```

2. Add `lastmod` only when the date can be determined from Git history or another reliable source
3. Do not add `/index.html` as a separate sitemap route from `/`
4. Omit `changefreq` and `priority` unless there is a specific, meaningful reason to include them

### Updating Page Metadata

When creating new pages, include this metadata template in the `<head>`:

```html
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Page Title — Anup Dharangutti</title>
  <meta name="description" content="Clear, concise description for search results (150-160 characters)." />
  <meta name="keywords" content="keyword1, keyword2, keyword3" />
  <meta name="author" content="Anup Dharangutti" />
  
  <!-- Open Graph / Facebook -->
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://www.dharangutti.in/page.html" />
  <meta property="og:title" content="Page Title — Anup Dharangutti" />
  <meta property="og:description" content="Social media description" />
  <meta property="og:image" content="https://www.dharangutti.in/avatar.png" />
  
  <!-- Twitter -->
  <meta property="twitter:card" content="summary" />
  <meta property="twitter:url" content="https://www.dharangutti.in/page.html" />
  <meta property="twitter:title" content="Page Title — Anup Dharangutti" />
  <meta property="twitter:description" content="Social media description" />
  <meta property="twitter:image" content="https://www.dharangutti.in/avatar.png" />
  
  <link rel="canonical" href="https://www.dharangutti.in/page.html" />
</head>
```

### Automated Sitemap Generation (Future Enhancement)

Consider implementing automated sitemap generation using:

**Option 1: Build-time Generation (Node.js)**
```javascript
// generate-sitemap.js
import { writeFileSync } from 'fs';
import { globSync } from 'glob';

const pages = globSync('*.html').map(file => ({
  loc: file === 'index.html' ? 'https://www.dharangutti.in/' : `https://www.dharangutti.in/${file}`
}));

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(page => `  <url>
    <loc>${page.loc}</loc>
  </url>`).join('\n')}
</urlset>`;

writeFileSync('sitemap.xml', sitemap);
```

**Option 2: GitHub Actions Workflow**
Create `.github/workflows/update-sitemap.yml` to automatically update sitemap on push:

```yaml
name: Update Sitemap
on:
  push:
    branches: [main]
jobs:
  update-sitemap:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Generate sitemap
        run: node generate-sitemap.js
      - name: Commit sitemap
        run: |
          git config user.name github-actions
          git config user.email github-actions@github.com
          git add sitemap.xml
          git commit -m "Update sitemap" || exit 0
          git push
```

## 🏗️ Site Structure

```
dharangutti-profile/
├── index.html                 # Home page
├── cv.html                    # Curriculum vitae
├── contact.html               # Contact page
├── engineering-notebook.html  # Engineering insights
├── automation-tips.html       # Automation tips
├── white-papers.html          # Research papers
├── celestial-calendar.html    # Celestial events
├── _includes/header.html      # Shared header component
├── sitemap.xml               # XML sitemap for search engines
├── robots.txt                # Crawler instructions
├── CNAME                     # Custom domain configuration
├── avatar.png                # Profile image
├── cv.pdf                    # Downloadable CV
├── assets/                   # Stylesheets and resources
├── data/                     # Data files (events, tips, etc.)
├── notebook/                 # Notebook entries
├── papers/                   # White paper PDFs
└── *.js                      # JavaScript utilities
```

## 🚀 Deployment

The site is automatically deployed via **GitHub Pages** when changes are pushed to the main branch.

- Domain: `www.dharangutti.in` (configured via CNAME)
- GitHub Pages serves static files directly
- No build process required for deployment

## 📊 Monitoring SEO Performance

### Testing Tools

1. **Google Search Console**
   - Submit sitemap: https://search.google.com/search-console
   - Monitor indexing status and search performance

2. **Bing Webmaster Tools**
   - Submit sitemap: https://www.bing.com/webmasters
   - Track crawling and indexing

3. **Validation Tools**
   - Sitemap validator: https://www.xml-sitemaps.com/validate-xml-sitemap.html
   - Robots.txt tester: https://support.google.com/webmasters/answer/6062598
   - Open Graph debugger: https://developers.facebook.com/tools/debug/
   - Twitter Card validator: https://cards-dev.twitter.com/validator

### Key Metrics to Monitor

- **Indexed Pages**: Number of pages indexed by search engines
- **Search Impressions**: How often pages appear in search results
- **Click-Through Rate (CTR)**: Percentage of impressions that result in clicks
- **Search Queries**: Keywords people use to find the site
- **Page Load Speed**: Performance metrics (use Google PageSpeed Insights)

## 🛠️ Technologies Used

- **HTML5**: Semantic markup
- **CSS3**: Styling (system fonts, responsive design)
- **JavaScript (ES6+)**: Dynamic content loading
- **JSON-LD**: Structured data for search engines
- **GitHub Pages**: Static site hosting

## 📝 License

All content © Anup Dharangutti. All rights reserved.

## 📧 Contact

- **Email**: dharangutti.a@gmail.com
- **GitHub**: [@dharangutti](https://github.com/dharangutti)
- **LinkedIn**: [Anup Dharangutti](https://www.linkedin.com/in/anup-dharangutti-852a94129/)
- **Website**: [AutomationGlance.com](https://automationglance.com)
