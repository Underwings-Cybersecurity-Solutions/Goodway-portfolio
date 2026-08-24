/**
 * Marker-based site regeneration.
 * Rewrites ONLY the content between:
 *   <!-- GW-PRINCIPALS-START --> ... <!-- GW-PRINCIPALS-END -->   (principals.html)
 *   <!-- GW-INDUSTRIES-START --> ... <!-- GW-INDUSTRIES-END -->   (industries.html)
 * Everything else on the page (hero, footer, scripts, meta) is untouched.
 * CLI:  `npm run build-site`
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { db } = require('../db');

const SITE_ROOT = path.resolve(__dirname, '..', process.env.SITE_ROOT || '..');

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function escAttr(s) { return esc(s); }

/* ---------- Brand grid ---------- */
function renderPrincipalsGrid() {
  const rows = db.prepare(`
    SELECT * FROM principals WHERE is_published = 1
    ORDER BY sort_order ASC, name ASC
  `).all();
  if (!rows.length) return '\n      <!-- no principals published -->\n    ';
  return '\n' + rows.map(function (r) {
    let chips = [];
    try { chips = JSON.parse(r.chips_json || '[]'); } catch (e) {}
    const chipMarkup = chips.map(function (c) {
      return '<span class="gw-chip">' + esc(c) + '</span>';
    }).join('');
    const langAttr = r.country_lang ? ' lang="' + escAttr(r.country_lang) + '"' : '';
    return [
      '        <article class="gw-brand-card" data-category="' + escAttr(r.category) +
        '" data-group="' + escAttr(r.category_label) + '">',
      (r.image_path
        ? '          <img class="gw-brand-card__logo" src="' + escAttr(r.image_path) + '" alt="' + escAttr(r.name) + ' logo" loading="lazy" style="max-height:46px;width:auto;margin-bottom:12px;display:block">'
        : ''),
      '          <div class="gw-brand-card__top">',
      '            <div class="gw-brand-card__name">' + esc(r.name) + '</div>',
      '            <span class="gw-brand-card__country"' + langAttr + '>' + esc(r.country) + '</span>',
      '          </div>',
      '          <p class="gw-brand-card__desc">' + r.description + '</p>',
      '          <div class="gw-brand-card__chips">' + chipMarkup + '</div>',
      '          <a class="gw-brand-card__cta" href="' + escAttr(r.division_href) + '">' + esc(r.cta_label || 'See products in division') + '</a>',
      '        </article>'
    ].filter(Boolean).join('\n');
  }).join('\n\n') + '\n\n      ';
}

/* ---------- Sector grid ---------- */
function renderSectorsGrid() {
  const rows = db.prepare(`
    SELECT * FROM sectors WHERE is_published = 1
    ORDER BY sort_order ASC, title ASC
  `).all();
  if (!rows.length) return '\n      <!-- no sectors published -->\n    ';
  return '\n' + rows.map(function (s) {
    const subtitleMarkup = s.subtitle
      ? ' <small class="gw-industry__title-sub">(' + esc(s.subtitle) + ')</small>'
      : '';
    const productsDd = s.products
      ? '          <div><dt>Products supplied</dt><dd>' + s.products + '</dd></div>\n' : '';
    const principalsDd = s.principals_list
      ? '          <div><dt>Key principals</dt><dd>' + s.principals_list + '</dd></div>\n' : '';
    const metaBlock = (productsDd + principalsDd)
      ? '        <dl class="gw-industry__meta">\n' + productsDd + principalsDd + '        </dl>\n'
      : '';
    /* Prefer an uploaded/hero image; fall back to the legacy inline icon SVG. */
    const media = s.image_path
      ? '        <div class="gw-industry__image"><img src="' + escAttr(s.image_path) + '" alt="' + escAttr(s.image_alt || (s.title + ' sector')) + '" loading="lazy" width="480" height="320"></div>'
      : '        <div class="gw-industry__icon" aria-hidden="true">' + s.icon_svg + '</div>';
    return [
      '      <a href="request-a-quote.html?sector=' + escAttr(s.slug) + '" class="gw-industry" data-tier="' + escAttr(s.tier) +
        '" aria-label="' + escAttr(s.title + ' sector — request supply') + '">',
      media,
      '        <span class="gw-industry__tier">' + esc(s.tier_label) + '</span>',
      '        <h3 class="gw-industry__title">' + s.title.replace(/&/g, '&amp;') + subtitleMarkup + '</h3>',
      '        <p class="gw-industry__lede">' + s.lede + '</p>',
      metaBlock + '        <span class="gw-industry__cta">' + esc(s.cta_label) + '</span>',
      '      </a>'
    ].join('\n');
  }).join('\n\n') + '\n    ';
}

/* ---------- Careers openings ---------- */
/* Role icon badged over each job card's photo. Matched on slug first, then on
   department/title keywords, falling back to a generic briefcase. Keep these in
   step with the hand-authored cards in careers.html. */
const JOB_ICON_PATHS = {
  coordinator: '<path d="M9 3h6v3H9z"/><path d="M15 4.5h2.5A1.5 1.5 0 0 1 19 6v13a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V6a1.5 1.5 0 0 1 1.5-1.5H9"/><path d="M8.5 10.5h7M8.5 14h4.5M8.5 17.5h3"/>',
  sales:       '<path d="M4 19V5M4 19h16"/><path d="M7 15.5l3.5-4 3 2.5 4-5"/><path d="M14.5 8.5h3.5V12"/>',
  driver:      '<path d="M3 7h10.5v8.5H3z"/><path d="M13.5 10.5h3l2.5 3v2h-5.5"/><circle cx="7" cy="17.5" r="1.7"/><circle cx="16.2" cy="17.5" r="1.7"/><path d="M8.8 17.5h5.7"/>',
  rfq:         '<path d="M13.5 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8.5z"/><path d="M13.5 3.5v5h5"/><path d="M8.5 13h7M8.5 16.5h4.5"/>',
  procurement: '<path d="M12 3.5l8 4.2v8.6L12 20.5 4 16.3V7.7z"/><path d="M4 7.7l8 4.2 8-4.2"/><path d="M12 11.9v8.6"/>',
  briefcase:   '<path d="M4.5 7.5h15A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V9a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5"/><path d="M3 12.5h18"/>'
};

function jobIcon(j) {
  const hay = [j.slug, j.department, j.title].filter(Boolean).join(' ').toLowerCase();
  let key = 'briefcase';
  if (/rfq|quotation|quote/.test(hay))            key = 'rfq';
  else if (/procure|purchas|warehouse|stock/.test(hay)) key = 'procurement';
  else if (/driver|transport|logistic|fleet/.test(hay)) key = 'driver';
  else if (/coordinat|operation|admin/.test(hay)) key = 'coordinator';
  else if (/sales|marketing|business|account/.test(hay)) key = 'sales';
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
         'stroke-linecap="round" stroke-linejoin="round">' + JOB_ICON_PATHS[key] + '</svg>';
}

function renderCareersList() {
  const rows = db.prepare(`
    SELECT * FROM jobs WHERE is_published = 1
    ORDER BY sort_order ASC, title ASC
  `).all();
  if (!rows.length) {
    return '\n' +
      '        <div class="gw-careers__empty">\n' +
      '          <h3>No current openings</h3>\n' +
      '          <p>We don\'t have a role advertised right now — but we\'re always glad to hear from strong candidates. Send us your CV using the form below and we\'ll keep it on file.</p>\n' +
      '        </div>\n      ';
  }
  const TYPE_LABEL = { 'full-time': 'Full-time', 'part-time': 'Part-time', 'contract': 'Contract', 'internship': 'Internship' };
  return '\n' + rows.map(function (j) {
    const metaBits = [j.department, j.location].filter(Boolean).map(esc).join(' &middot; ');
    const typeLabel = TYPE_LABEL[j.employment_type] || esc(j.employment_type);
    const details = (j.description && j.description.trim())
      ? '          <details class="gw-job__more">\n' +
        '            <summary>Full details</summary>\n' +
        '            <div class="gw-job__desc">' + j.description + '</div>\n' +
        '          </details>\n'
      : '';
    const closesAttr = j.closing_date ? ' data-closes="' + escAttr(j.closing_date) + '"' : '';
    const closesLine = j.closing_date
      ? '            <div class="gw-job__closes">Applications close ' + esc(fmtDate(j.closing_date).full) + '</div>'
      : '';
    return [
      '        <article class="gw-job" id="job-' + escAttr(j.slug) + '"' + closesAttr + '>',
      (j.image_path
        ? '          <div class="gw-job__media">\n' +
          '            <img class="gw-job__img" src="' + escAttr(j.image_path) + '" alt="' + escAttr(j.image_alt || j.title) + '" loading="lazy" decoding="async" width="880" height="586">\n' +
          '            <span class="gw-job__icon" aria-hidden="true">' + jobIcon(j) + '</span>\n' +
          '          </div>'
        : ''),
      '          <div class="gw-job__head">',
      '            <h3 class="gw-job__title">' + esc(j.title) + '</h3>',
      '            <span class="gw-job__type">' + typeLabel + '</span>',
      '          </div>',
      /* meta + closing date share one row so cards with and without a closing
         date keep the same vertical rhythm across the grid — see careers.html */
      (metaBits || closesLine
        ? '          <div class="gw-job__facts">\n' +
          (metaBits ? '            <div class="gw-job__meta">' + metaBits + '</div>\n' : '') +
          (closesLine ? closesLine + '\n' : '') +
          '          </div>'
        : ''),
      '          <p class="gw-job__summary">' + esc(j.summary) + '</p>',
      details +
      '          <div class="gw-job__actions">' +
        '<button type="button" class="gw-job__apply" data-job-slug="' + escAttr(j.slug) + '" data-job-title="' + escAttr(j.title) + '">Apply for this role</button>' +
        '<a class="gw-job__wa" href="https://wa.me/971564423539?text=' + encodeURIComponent('Hi, I would like to apply for the ' + j.title + ' position at Good Way General Trading.') + '" target="_blank" rel="noopener" aria-label="Apply for ' + escAttr(j.title) + ' via WhatsApp">' +
          '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm0 18.02c-1.53 0-3.03-.41-4.34-1.19l-.31-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 01-1.26-4.03c0-4.54 3.7-8.23 8.24-8.23s8.23 3.69 8.23 8.23-3.69 8.13-8.23 8.13zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.12-.14.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.07.14-1.18-.06-.11-.22-.17-.47-.29z"></path></svg>' +
          '<span>Apply via WhatsApp</span>' +
        '</a>' +
      '</div>',
      '        </article>'
    ].filter(Boolean).join('\n');
  }).join('\n\n') + '\n      ';
}

function replaceBetween(html, startMarker, endMarker, content) {
  const startIdx = html.indexOf(startMarker);
  const endIdx   = html.indexOf(endMarker);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error('Markers not found: ' + startMarker + ' / ' + endMarker);
  }
  return html.slice(0, startIdx + startMarker.length) + content + html.slice(endIdx);
}

function writePrincipals() {
  const file = path.join(SITE_ROOT, 'principals.html');
  let html = fs.readFileSync(file, 'utf8');
  html = replaceBetween(html, '<!-- GW-PRINCIPALS-START -->', '<!-- GW-PRINCIPALS-END -->', renderPrincipalsGrid());
  fs.writeFileSync(file, html);
}

function writeSectors() {
  const file = path.join(SITE_ROOT, 'industries.html');
  let html = fs.readFileSync(file, 'utf8');
  html = replaceBetween(html, '<!-- GW-INDUSTRIES-START -->', '<!-- GW-INDUSTRIES-END -->', renderSectorsGrid());
  fs.writeFileSync(file, html);
}

/* careers.html is optional — only rewrite it if the page + markers exist.
   Returns true if written, false if the page/markers weren't found. */
function writeCareers() {
  const file = path.join(SITE_ROOT, 'careers.html');
  if (!fs.existsSync(file)) return false;
  let html = fs.readFileSync(file, 'utf8');
  if (html.indexOf('<!-- GW-CAREERS-START -->') === -1) return false;
  html = replaceBetween(html, '<!-- GW-CAREERS-START -->', '<!-- GW-CAREERS-END -->', renderCareersList());
  fs.writeFileSync(file, html);
  return true;
}

/* ---------- Blog / Journal ---------- */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return { day: String(iso || ''), rest: '', full: String(iso || '') };
  const day = String(parseInt(m[3], 10));
  const mon = MONTHS[parseInt(m[2], 10) - 1] || '';
  return { day: day, rest: mon + ' ' + m[1], full: day + ' ' + mon + ' ' + m[1] };
}
function readTime(body) {
  const words = String(body || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).length;
  return Math.max(1, Math.round(words / 200)) + ' min read';
}

function publishedPosts() {
  return db.prepare('SELECT * FROM posts WHERE is_published = 1 ORDER BY published_date DESC, id DESC').all();
}

/* The managed items injected between the GW-JOURNAL markers on journal.html. */
function renderJournalList() {
  const rows = publishedPosts();
  if (!rows.length) return '\n          ';
  return '\n' + rows.map(function (p) {
    const d = fmtDate(p.published_date);
    return [
      '          <a href="journal/' + escAttr(p.slug) + '.html" class="gw-journal-item">',
      '            <div class="gw-journal-item__date"><strong>' + esc(d.day) + '</strong><span>' + esc(d.rest) + '</span></div>',
      '            <div class="gw-journal-item__body">',
      '              <h3>' + esc(p.title) + '</h3>',
      '              <div class="gw-journal-item__meta">' + esc(p.category) + ' &middot; ' + esc(readTime(p.body)) + '</div>',
      '              <p class="gw-journal-item__excerpt">' + esc(p.excerpt) + '</p>',
      '            </div>',
      '          </a>'
    ].join('\n');
  }).join('\n\n') + '\n\n          ';
}

/* The site-wide footer, read from index.html (single source of truth) and
   re-pathed with ../ for pages inside the journal/ subfolder. Keeps every
   generated post page's footer identical to the rest of the site. */
function subFooter() {
  try {
    const idx = fs.readFileSync(path.join(SITE_ROOT, 'index.html'), 'utf8');
    const m = idx.match(/<footer class="footer-section">[\s\S]*?<\/footer>/);
    if (!m) return '';
    return m[0].replace(/(href|src)="(?!https?:|mailto:|tel:|#|\.\.\/|\/)([^"]+)"/g, '$1="../$2"');
  } catch (e) { return ''; }
}

/* A complete journal/<slug>.html article page, generated from a post row. */
function renderPostPage(p) {
  const d = fmtDate(p.published_date);
  const rt = readTime(p.body);
  const desc = escAttr(p.meta_description || p.excerpt || '');
  const title = esc(p.title);
  const cover = p.image_path
    ? '          <img class="gw-article__cover" src="../' + escAttr(p.image_path) + '" alt="' + title + '" loading="lazy" style="width:100%;border-radius:14px;margin:0 0 1.6rem;display:block">\n'
    : '';
  const ctaButton = (p.cta_href && p.cta_label)
    ? '            <a href="../' + escAttr(p.cta_href) + '" class="main-button-white w-inline-block gw-article-cta__primary"><div class="p1-default semibold-white">' + esc(p.cta_label) + '</div></a>\n'
    : '';
  const nav = [
    '  <div data-animation="over-right" data-collapse="medium" data-duration="400" role="banner" class="navbar w-nav">',
    '    <div class="container"><div class="navbar-wrap">',
    '      <a href="../index.html" class="logo-brand w-nav-brand"><img src="../images/goodway-logo.png" width="180" alt="Good Way General Trading"></a>',
    '      <nav role="navigation" aria-label="Primary" class="nav-menu w-nav-menu"><div class="nav-menu-item">',
    '        <a href="../about.html" class="nav-link w-nav-link">About Us</a>',
    '        <a href="../services.html" class="nav-link w-nav-link">What We Do</a>',
    '        <a href="../principals.html" class="nav-link w-nav-link">Principals</a>',
    '        <a href="../industries.html" class="nav-link w-nav-link">Industries</a>',
    '        <a href="../journal.html" aria-current="page" class="nav-link w-nav-link w--current">Journal</a>',
    '        <a href="../careers.html" class="nav-link w-nav-link">Careers</a>',
    '      </div><div class="button-menu"><a href="../contact.html" class="button-outline w-inline-block"><div class="p1-default">Contact Us</div></a></div></nav>',
    '      <div class="menu-button w-nav-button"><div class="menu-icon-line"><div class="menu-line-top"></div><div class="menu-line-middle"></div><div class="menu-line-bottom"></div></div></div>',
    '    </div></div>',
    '  </div>'
  ].join('\n');
  const footer = subFooter();
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <title>' + title + ' | Goodway Journal</title>',
    '  <meta name="description" content="' + desc + '">',
    '  <meta property="og:title" content="' + title + ' | Goodway Journal">',
    '  <meta property="og:description" content="' + desc + '">',
    '  <meta property="og:type" content="article">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    '  <link rel="canonical" href="https://goodway.ae/journal/' + escAttr(p.slug) + '">',
    '  <meta property="og:image" content="https://goodway.ae/images/goodway-logo.png">',
    '  <link href="../css/normalize.min.css" rel="stylesheet" type="text/css">',
    '  <link href="../css/webflow.min.css" rel="stylesheet" type="text/css">',
    '  <link href="../css/green-crescent-consultant.webflow.min.css" rel="stylesheet" type="text/css">',
    '  <link href="../css/goodway-brand.min.css" rel="stylesheet" type="text/css"><link href="../css/goodway-enhance.min.css" rel="stylesheet">',
    '  <link href="https://fonts.googleapis.com" rel="preconnect"><link href="https://fonts.gstatic.com" rel="preconnect" crossorigin="anonymous">',
    '  <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Plus+Jakarta+Sans:wght@300;400;500;600;700&display=swap" rel="stylesheet" fetchpriority="high">',
    '  <link href="../images/goodway-logo.png" rel="shortcut icon" type="image/x-icon"><link href="../images/goodway-logo.png" rel="apple-touch-icon"><link href="../site.webmanifest" rel="manifest"><meta name="theme-color" content="#0e1a2b"><meta name="robots" content="index,follow"><meta name="twitter:card" content="summary_large_image">',
    '  <script type="application/ld+json">',
    '  {"@context":"https://schema.org","@type":"Article","headline":' + JSON.stringify(p.title) + ',"author":{"@type":"Organization","name":"Good Way General Trading"},"publisher":{"@type":"Organization","name":"Good Way General Trading","logo":{"@type":"ImageObject","url":"https://goodway.ae/images/goodway-logo.png"}},"datePublished":' + JSON.stringify(p.published_date) + ',"mainEntityOfPage":"https://goodway.ae/journal/' + p.slug + '.html"}',
    '  </script>',
    '</head>',
    '<body>',
    '  <a class="gw-skip-link" href="#main">Skip to main content</a>',
    nav,
    '',
    '  <main id="main">',
    '    <section class="gw-industries-hero gw-u-hero-tight">',
    '      <div class="container">',
    '        <div class="gw-industries-hero__eyebrow">// ' + esc(p.category) + ' &middot; ' + esc(d.full) + ' &middot; ' + esc(rt) + '</div>',
    '        <h1 class="gw-industries-hero__title">' + title + '</h1>',
    '        <p class="gw-industries-hero__lede">' + esc(p.lede || p.excerpt) + '</p>',
    '      </div>',
    '    </section>',
    '',
    '    <section class="services-section gw-band--linen-soft">',
    '      <div class="container">',
    '        <article class="gw-article">',
    cover + '          ' + (p.body || '') ,
    '          <p class="gw-article-cta">',
    ctaButton + '            <a href="../journal.html" class="gw-article-cta__back">&larr; More journal posts</a>',
    '          </p>',
    '        </article>',
    '      </div>',
    '    </section>',
    '  </main>',
    '',
    footer,
    '  <script src="../js/goodway-enhance.js" defer></script>',
    '</body>',
    '</html>',
    ''
  ].join('\n');
}

const JOURNAL_DIR = path.join(SITE_ROOT, 'journal');

/** Write journal/<slug>.html for every published post. Returns the count. */
function writePostPages() {
  if (!fs.existsSync(JOURNAL_DIR)) fs.mkdirSync(JOURNAL_DIR, { recursive: true });
  const rows = publishedPosts();
  rows.forEach(function (p) {
    fs.writeFileSync(path.join(JOURNAL_DIR, p.slug + '.html'), renderPostPage(p));
  });
  return rows.length;
}

/** Remove a generated post page (called on delete/unpublish). */
function removePostPage(slug) {
  if (!slug) return;
  try { fs.unlinkSync(path.join(JOURNAL_DIR, path.basename(slug) + '.html')); } catch (e) {}
}

/** journal.html list + all post pages. Skips if journal.html/markers are absent. */
function writeJournal() {
  const file = path.join(SITE_ROOT, 'journal.html');
  if (!fs.existsSync(file)) return false;
  let html = fs.readFileSync(file, 'utf8');
  if (html.indexOf('<!-- GW-JOURNAL-START -->') === -1) return false;
  html = replaceBetween(html, '<!-- GW-JOURNAL-START -->', '<!-- GW-JOURNAL-END -->', renderJournalList());
  fs.writeFileSync(file, html);
  writePostPages();
  return true;
}

function rebuildAll() {
  const principalsWritten = db.prepare('SELECT COUNT(*) AS n FROM principals WHERE is_published = 1').get().n;
  const sectorsWritten    = db.prepare('SELECT COUNT(*) AS n FROM sectors    WHERE is_published = 1').get().n;
  const jobsWritten       = db.prepare('SELECT COUNT(*) AS n FROM jobs       WHERE is_published = 1').get().n;
  const postsWritten      = db.prepare('SELECT COUNT(*) AS n FROM posts      WHERE is_published = 1').get().n;
  writePrincipals();
  writeSectors();
  const careersWritten = writeCareers();
  const journalWritten = writeJournal();
  return { principalsWritten, sectorsWritten, jobsWritten, careersWritten, postsWritten, journalWritten };
}

if (require.main === module) {
  const r = rebuildAll();
  console.log('Rebuilt: ' + r.principalsWritten + ' principals, ' + r.sectorsWritten + ' sectors' +
              (r.careersWritten ? ', ' + r.jobsWritten + ' jobs' : ' (careers.html not found — skipped)') + '.');
}

module.exports = { rebuildAll, writePrincipals, writeSectors, writeCareers, writeJournal, removePostPage };
