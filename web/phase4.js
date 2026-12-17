// Keep comparison responsive on large rewrites. Common leading and trailing lines
// are removed before computing the longest common subsequence.
function lineChanges(before, after, limit = Infinity) {
  const lines = text => text ? text.split(/\r\n?|\n/) : [];
  const oldLines = lines(before), newLines = lines(after);
  let start = 0, a = oldLines.length, b = newLines.length;
  while (start < a && start < b && oldLines[start] === newLines[start]) start++;
  while (a > start && b > start && oldLines[a - 1] === newLines[b - 1]) { a--; b--; }
  const height = a - start, width = b - start;
  const result = [];
  if (!height || !width || height * width > 1_000_000) {
    for (let i = start; i < a && result.length < limit; i++) result.push(['-', i + 1, oldLines[i]]);
    for (let j = start; j < b && result.length < limit; j++) result.push(['+', j + 1, newLines[j]]);
    return limit === Infinity ? result : {rows:result, additions:width, removals:height, coarse:height * width > 1_000_000};
  }
  const stride = width + 1, lengths = new Uint32Array((height + 1) * stride);
  for (let i = height - 1; i >= 0; i--) {
    for (let j = width - 1; j >= 0; j--) {
      const k = i * stride + j;
      lengths[k] = oldLines[start + i] === newLines[start + j]
        ? 1 + lengths[k + stride + 1]
        : Math.max(lengths[k + stride], lengths[k + 1]);
    }
  }
  let i = 0, j = 0, additions = 0, removals = 0;
  while (i < height || j < width) {
    if (i < height && j < width && oldLines[start + i] === newLines[start + j]) { i++; j++; }
    else if (i < height && (j === width || lengths[(i + 1) * stride + j] >= lengths[i * stride + j + 1])) {
      removals++;
      if (result.length < limit) result.push(['-', start + i + 1, oldLines[start + i]]);
      i++;
    } else {
      additions++;
      if (result.length < limit) result.push(['+', start + j + 1, newLines[start + j]]);
      j++;
    }
  }
  return limit === Infinity ? result : {rows:result, additions, removals};
}

function compareDocuments() {
  const dialog = $('dialog#compare'), target = dialog.querySelector('select'), activeTab = T(), text = current();
  const choices = [];
  if (typeof activeTab.baseline === 'string') choices.push(['Last saved version', activeTab.baseline]);
  for (const tab of tabs) if (tab !== activeTab) choices.push([tab.name, tab.value]);
  if (!choices.length) return ask('Compare documents', 'Open a second document or save this one first.', ['OK']);
  target.replaceChildren(...choices.map(([name], i) => new Option(name, i)));
  target.onchange = () => {
    const limit = 2000;
    const {rows, additions, removals, coarse} = lineChanges(choices[+target.value][1], text, limit);
    dialog.querySelector('p').textContent = additions + removals
      ? '+' + additions + ' added, −' + removals + ' removed' + (coarse ? ' · Large change shown as a replacement' : '') + (additions + removals > limit ? ' · Showing the first 2,000 changes' : '')
      : 'No differences.';
    dialog.querySelector('pre').replaceChildren(...rows.map(([kind, line, value]) => {
      const row = document.createElement('div');
      row.className = kind === '+' ? 'added' : 'removed';
      row.textContent = kind + ' ' + line + '  ' + value;
      return row;
    }));
  };
  target.onchange();
  dialog.showModal();
  target.focus();
}

let linkCheckRequest = 0;
async function checkLocalLinks() {
  const dialog = $('dialog#linkCheck'), status = dialog.querySelector('p'), list = dialog.querySelector('ul');
  const request = ++linkCheckRequest, path = T().path, text = current();
  status.textContent = 'Checking…';
  list.replaceChildren();
  dialog.showModal();
  try {
    const template = document.createElement('template');
    template.innerHTML = await Vditor.md2html(text, {cdn:CDN, markdown:{...markdown(), linkBase:''}});
    const root = template.content;
    const anchors = new Set([...root.querySelectorAll('[id]')].map(node => node.id));
    if (opt('github-alerts') === 'true') githubHeadings(root).forEach(([, slug]) => anchors.add(slug));
    const links = [...new Set([...root.querySelectorAll('a[href],img[src]')].map(node =>
      node.getAttribute('href') ?? node.getAttribute('src')))].filter(href =>
      href && !/^(?:[a-z][a-z\d+.-]*:|[/\\])/i.test(href));
    const broken = links.filter(href => {
      if (!href.startsWith('#') || href.length === 1) return false;
      try { return !anchors.has(decodeURIComponent(href.slice(1))); }
      catch { return true; }
    });
    const files = links.filter(href => !/^[#?]/.test(href));
    const checkFiles = path && window.__TAURI__ && files.length;
    if (checkFiles) {
      const result = await native.postMessage({cmd:'checkLinks', path, links:files});
      if (!Array.isArray(result)) throw Error(result?.error || 'Unable to check file links.');
      broken.push(...result);
    }
    if (request !== linkCheckRequest || !dialog.open) return;
    status.textContent = (broken.length ? broken.length + ' missing target(s).' : files.length && !checkFiles ? 'No missing anchors found.' : 'No missing targets found.') +
      (files.length && !checkFiles ? ' Checking file paths requires a saved document in the desktop app.' : '');
    list.replaceChildren(...broken.map(target => Object.assign(document.createElement('li'), {textContent:target})));
  } catch (error) {
    if (request === linkCheckRequest && dialog.open) status.textContent = error.message;
  }
}

const githubAlerts = {NOTE:'Note', TIP:'Tip', IMPORTANT:'Important', WARNING:'Warning', CAUTION:'Caution'};
function githubHeadings(root) {
  const slugs = new Map();
  return [...root.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(heading => {
    const base = heading.textContent.trim().toLowerCase().replace(/[^-\p{L}\p{M}\p{N}_ ]/gu, '').replace(/ /g, '-');
    let slug = base;
    let suffix = slugs.get(base) || 0;
    while (slugs.has(slug)) slug = base + '-' + ++suffix;
    slugs.set(base, suffix);
    if (slug !== base) slugs.set(slug, 0);
    return [heading, slug];
  });
}
const githubTargets = new WeakMap();
function renderGithubPreview(root) {
  const ids = new Set([...document.querySelectorAll('[id]')].map(node => node.id));
  const targets = new Map();
  githubTargets.set(root, targets);
  for (const [heading, slug] of githubHeadings(root)) {
    targets.set(slug, heading);
    if (!slug || ids.has(slug)) continue;
    const anchor = document.createElement('span');
    anchor.id = slug;
    anchor.setAttribute('aria-hidden', 'true');
    heading.prepend(anchor);
    ids.add(slug);
  }
  for (const callout of root.querySelectorAll('.callout[data-subtype]')) {
    const type = callout.dataset.subtype.toUpperCase();
    if (Object.hasOwn(githubAlerts,type)) callout.dataset.githubAlert = type.toLowerCase();
  }
  for (const quote of root.querySelectorAll('blockquote')) {
    const paragraph = quote.firstElementChild, text = paragraph?.firstChild;
    if (paragraph?.tagName !== 'P' || text?.nodeType !== 3) continue;
    const marker = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?=\s|$)\s*/.exec(text.data);
    if (!marker) continue;
    text.data = text.data.slice(marker[0].length);
    if (text.data === '' && text.nextSibling?.nodeName === 'BR') text.nextSibling.remove();
    if (!paragraph.textContent && !paragraph.children.length) paragraph.remove();
    quote.dataset.githubAlert = marker[1].toLowerCase();
    const title = document.createElement('strong');
    title.textContent = githubAlerts[marker[1]];
    quote.prepend(title);
  }
}

// Rewrite conventional inline and reference-definition destinations in open
// documents. Leave escaped, nested and code examples untouched.
function renamedLinks(markdown, documentPath, from, to, windows = false) {
  const parts = path => path.replace(/\\/g, '/').split('/');
  const fromParts = parts(from), toParts = parts(to);
  const directory = parts(documentPath).slice(0, -1);
  const same = (a, b) => windows ? a.toLowerCase() === b.toLowerCase() : a === b;
  if (!same(directory[0], toParts[0])) return markdown;
  const rewrite = destination => {
    const match = /^(<?)([^<>?#]+)([^<>]*)(>?)$/.exec(destination);
    if (!match || Boolean(match[1]) !== Boolean(match[4])) return destination;
    let decoded;
    try { decoded = decodeURIComponent(match[2]); } catch { return destination; }
    if (/^[/\\]|[:\\]/.test(decoded)) return destination;
    const resolved = [...directory];
    for (const part of decoded.split('/')) {
      if (part === '..' && resolved.length > 1) resolved.pop();
      else if (part === '..') return destination;
      else if (part && part !== '.') resolved.push(part);
    }
    if (resolved.length !== fromParts.length || !resolved.every((value, i) => same(value, fromParts[i]))) return destination;
    let common = 0;
    while (common < directory.length && common < toParts.length && same(directory[common], toParts[common])) common++;
    const encode = part => encodeURIComponent(part).replaceAll('(', '%28').replaceAll(')', '%29');
    const relative = [...Array(directory.length - common).fill('..'), ...toParts.slice(common).map(encode)].join('/');
    return match[1] + relative + match[3] + match[4];
  };
  let fence = '', comment = false, raw = '', inlineTicks = 0;
  return markdown.split('\n').map(line => {
    if (raw) {
      if (line.toLowerCase().includes('</' + raw + '>')) raw = '';
      return line;
    }
    if (!fence && !comment && inlineTicks) {
      if (!line.trim()) inlineTicks = 0;
      else {
        if (line.match(/\x60+/g)?.some(run => run.length === inlineTicks)) inlineTicks = 0;
        return line;
      }
    }
    if (!fence && (comment || line.includes('<!--'))) {
      comment = line.lastIndexOf('<!--') > line.lastIndexOf('-->') || (comment && !line.includes('-->'));
      return line;
    }
    const marker = /^(?: {0,3}>[ \t]?)* {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line.replace(/\r$/, ''));
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = '';
      return line;
    }
    if (marker) { fence = marker[1]; return line; }
    if (/^(?: {4}|\t)/.test(line)) return line;
    const block = /<(pre|code|script|style|textarea)(?:\s|>)/i.exec(line);
    if (block) {
      const tag = block[1].toLowerCase();
      if (!line.toLowerCase().includes('</' + tag + '>')) raw = tag;
      return line;
    }
    const ticks = line.match(/\x60+/g);
    if (ticks) {
      for (const run of ticks) {
        if (!inlineTicks) inlineTicks = run.length;
        else if (inlineTicks === run.length) inlineTicks = 0;
      }
      return line;
    }
    return line.replace(/^( {0,3}\[[^\[\]]+\]:[ \t]*)(<[^<>]+>|[^\s<>]+)|(?<!\\)(\[[^\[\]\\]*\]\([ \t]*)(<[^<>]+>|[^\s()<>]+)(?=[ \t]*(?:(?:"[^"]*"|'[^']*'|\([^()]*\))[ \t]*)?\))/g,
      (_, definition, reference, inline, link) => definition ? definition + rewrite(reference) : inline + rewrite(link));
  }).join('\n');
}

function updateOpenReferences(from, to) {
  if (!from || !to || from === to) return;
  commit();
  for (const tab of tabs) {
    if (!tab.path) continue;
    const value = renamedLinks(tab.value, tab.path, from, to, OS === 'win');
    if (value === tab.value) continue;
    if (tab === editorTab && ready) editor.setValue(value);
    changed(value, tab);
    if (tab === T() && mode === 'read') renderView();
  }
}

if (typeof module !== 'undefined') module.exports = {lineChanges,renamedLinks};
