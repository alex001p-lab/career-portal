/*
 * Builds the chatbot's RAG knowledge base from the site's own HTML pages.
 *
 *   node scripts/build-knowledge.js      (or: npm run build:kb)
 *
 * Output: chatbot/knowledge.js
 * Run this again whenever you add or edit questions/answers in the HTML.
 * No external dependencies.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'chatbot', 'knowledge.js');

/* Pages where every <li><strong>Question</strong><p>Answer</p></li> is one entry. */
const QA_PAGES = [
  'interview/hr-qa.html',
  'interview/behavioral.html',
  'interview/situational.html',
  'interview/technical-qa.html'
];

/* One entry per company section. */
const COMPANY_PAGES = ['interview/company-sets.html'];

/* One entry per <h3> topic and the questions under it. */
const QUESTION_BANKS = [
  'aptitude/quantitative.html',
  'aptitude/logical.html',
  'aptitude/verbal.html',
  'aptitude/technical-basics.html'
];

/* One entry per card / sub-heading. */
const ARTICLE_PAGES = [
  'knowledge.html',
  'resume/claude-guide.html',
  'presentations/index.html',
  'mock-interviews/index.html',
  'quizzes/index.html'
];

/* Section landing pages: one short "where do I find this" entry each. */
const OVERVIEW_PAGES = [
  'index.html',
  'aptitude/index.html',
  'interview/index.html',
  'resume/index.html',
  'resume/review.html',
  'resume/templates.html',
  'presentations/index.html',
  'mock-interviews/index.html',
  'quizzes/index.html',
  'contact.html'
];

/* ---------- minimal HTML parser (enough for this site's markup) ---------- */

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

function decode(s) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return String.fromCodePoint(n);
    }
    return Object.prototype.hasOwnProperty.call(named, e) ? named[e] : m;
  });
}

function parse(html) {
  const clean = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
  const root = { tag: 'root', attrs: {}, children: [] };
  const stack = [root];
  const re = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+|<)/g;
  let m;
  while ((m = re.exec(clean))) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined) { top.children.push(decode(m[4])); continue; }
    const tag = m[2].toLowerCase();
    if (m[1]) {
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === tag) { stack.length = i; break; }
      }
      continue;
    }
    const attrs = {};
    m[3].replace(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g, (_, k, a, b, c) => {
      attrs[k.toLowerCase()] = decode(a || b || c || '');
    });
    const node = { tag, attrs, children: [] };
    top.children.push(node);
    if (!VOID.has(tag) && !/\/\s*$/.test(m[3])) stack.push(node);
  }
  return root;
}

function findAll(node, test, out = []) {
  for (const c of node.children) {
    if (typeof c === 'string') continue;
    if (test(c)) out.push(c);
    findAll(c, test, out);
  }
  return out;
}
const byTag = (node, ...tags) => findAll(node, (n) => tags.includes(n.tag));
const first = (node, ...tags) => byTag(node, ...tags)[0];
const hasClass = (n, c) => (n.attrs.class || '').split(/\s+/).includes(c);

/* Readable text; list items and paragraphs go on their own lines, external links keep their URL. */
function text(node) {
  if (!node) return '';
  const walk = (n) => {
    if (typeof n === 'string') return n.replace(/\s+/g, ' ');
    let s = n.children.map(walk).join('');
    if (n.tag === 'a' && /^https?:/.test(n.attrs.href || '')) s += ' (' + n.attrs.href + ')';
    if (n.tag === 'iframe' && n.attrs.title) s = '\n' + n.attrs.title + '\n';
    if (n.tag === 'br') return '\n';
    if (n.tag === 'li') return '\n- ' + s;
    if (['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'div', 'article'].includes(n.tag)) return '\n' + s + '\n';
    return s;
  };
  return walk(node).replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
}
const inline = (node) => text(node).replace(/\n/g, ' ').trim();

/* ---------- extractors ---------- */

const entries = [];
function add(type, page, anchor, category, title, body) {
  if (!title || !body) return;
  entries.push({
    id: 'kb' + (entries.length + 1),
    type,
    category,
    title,
    text: body,
    url: page + (anchor ? '#' + anchor : '')
  });
}

function load(page) {
  const file = path.join(ROOT, page);
  if (!fs.existsSync(file)) {
    console.warn('  skipped (not found):', page);
    return null;
  }
  const doc = parse(fs.readFileSync(file, 'utf8'));
  const main = first(doc, 'main') || doc;
  const h1 = first(main, 'h1');
  return { main, name: h1 ? inline(h1) : inline(first(doc, 'title')) };
}

function sections(main) {
  return byTag(main, 'section').filter((s) => !hasClass(s, 'hero'));
}

for (const page of QA_PAGES) {
  const p = load(page);
  if (!p) continue;
  for (const li of byTag(p.main, 'li')) {
    const q = first(li, 'strong');
    const a = first(li, 'p');
    if (q && a) add('qa', page, '', p.name, inline(q), inline(a));
  }
}

for (const page of COMPANY_PAGES) {
  const p = load(page);
  if (!p) continue;
  for (const section of sections(p.main)) {
    const heading = inline(first(section, 'h2'));
    const lines = byTag(section, 'li').map((li) => {
      const q = inline(first(li, 'strong'));
      const a = first(li, 'p');
      return '- ' + q + (a ? '\n  Sample answer / note: ' + inline(a) : '');
    });
    add('company', page, section.attrs.id, 'Company-wise interview questions', heading, lines.join('\n'));
  }
}

for (const page of QUESTION_BANKS) {
  const p = load(page);
  if (!p) continue;
  for (const article of byTag(p.main, 'article')) {
    let topic = null;
    let lines = [];
    const flush = () => {
      /* Cards such as "PDFs / Notes" are empty placeholders: keep only real topics. */
      if (topic && lines.length && !/upload or link|add external/i.test(lines.join(' '))) add('questions', page, '', p.name, p.name + ': ' + topic, lines.join('\n'));
      lines = [];
    };
    for (const node of article.children) {
      if (typeof node === 'string') continue;
      if (node.tag === 'h3') { flush(); topic = inline(node); }
      else if (node.tag === 'ol') {
        let n = parseInt(node.attrs.start || '1', 10);
        for (const li of byTag(node, 'li')) lines.push(n++ + '. ' + inline(li).replace(/^- /, ''));
      } else if (node.tag === 'p') lines.push(inline(node));
    }
    flush();
  }
}

for (const page of ARTICLE_PAGES) {
  const p = load(page);
  if (!p) continue;
  const blocks = sections(p.main);
  const articles = byTag(p.main, 'article');
  if (blocks.length && page !== 'knowledge.html') {
    for (const section of blocks) {
      const heading = inline(first(section, 'h2'));
      const cards = byTag(section, 'article');
      if (page === 'resume/claude-guide.html') {
        for (const card of cards) {
          add('info', page, '', p.name, inline(first(card, 'h3')), text(card));
        }
      } else {
        add('info', page, section.attrs.id, p.name, heading, cards.map(text).join('\n'));
      }
    }
  } else {
    /* knowledge.html: <article><h2/> then repeating <h3/><p/> */
    for (const article of articles) {
      const group = inline(first(article, 'h2'));
      let title = null;
      for (const node of article.children) {
        if (typeof node === 'string') continue;
        if (node.tag === 'h3') title = inline(node);
        else if (node.tag === 'p' && title) add('info', page, '', group || p.name, title, inline(node));
      }
    }
  }
}

for (const page of OVERVIEW_PAGES) {
  const p = load(page);
  if (!p) continue;
  const hero = findAll(p.main, (n) => hasClass(n, 'hero'))[0];
  const intro = hero ? inline(first(hero, 'p')) : '';
  const headings = sections(p.main).map((s) => inline(first(s, 'h2'))).filter(Boolean);
  const links = hero ? byTag(hero, 'a').map(inline) : [];
  const parts = [intro];
  if (links.length) parts.push('Options: ' + links.join(', ') + '.');
  if (headings.length) parts.push('Sections on this page: ' + headings.join(', ') + '.');
  add('page', page, '', 'Site navigation', p.name + ' (page)', parts.filter(Boolean).join('\n'));
}

const banner = '/* AUTO-GENERATED by scripts/build-knowledge.js - do not edit by hand. */\n';
const output = banner +
  '(function (root) {\n' +
  '  var data = ' + JSON.stringify(entries, null, 1) + ';\n' +
  "  if (typeof module !== 'undefined' && module.exports) module.exports = data;\n" +
  '  else root.CAREER_KB = data;\n' +
  "})(typeof self !== 'undefined' ? self : this);\n";

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, output);

const counts = entries.reduce((c, e) => ((c[e.type] = (c[e.type] || 0) + 1), c), {});
console.log('Knowledge base written: ' + entries.length + ' entries', counts);
