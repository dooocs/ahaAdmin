import { marked } from 'marked'

const ALLOWED_TAGS = new Set([
  'a', 'abbr', 'b', 'blockquote', 'br', 'code', 'dd', 'del', 'details', 'div',
  'dl', 'dt', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img',
  'kbd', 'li', 'mark', 'ol', 'p', 'pre', 's', 'small', 'span', 'strong',
  'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'u', 'ul',
])

const DROP_WITH_CONTENT_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'applet', 'noscript',
  'template', 'svg', 'math', 'form', 'input', 'textarea', 'select', 'button',
])

const SAFE_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:'])

export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function isSafeUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return false
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) {
    return !trimmed.startsWith('//')
  }
  try {
    const parsed = new URL(trimmed)
    return SAFE_URL_PROTOCOLS.has(parsed.protocol)
  } catch {
    return false
  }
}

function sanitizeNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return doc.createTextNode(node.textContent || '')
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null
  }

  const el = node as Element
  const tag = el.tagName.toLowerCase()

  if (DROP_WITH_CONTENT_TAGS.has(tag)) {
    return null
  }

  if (!ALLOWED_TAGS.has(tag)) {
    // Unwrap disallowed non-executable tags (e.g. <section>, <article>) while sanitizing children.
    const frag = doc.createDocumentFragment()
    for (const child of Array.from(el.childNodes)) {
      const cleanChild = sanitizeNode(child, doc)
      if (cleanChild) frag.appendChild(cleanChild)
    }
    return frag
  }

  const clean = doc.createElement(tag)

  if (tag === 'a') {
    const href = el.getAttribute('href') || ''
    if (isSafeUrl(href)) {
      clean.setAttribute('href', href.trim())
      clean.setAttribute('target', '_blank')
      clean.setAttribute('rel', 'noopener noreferrer')
    }
    const title = el.getAttribute('title')
    if (title) clean.setAttribute('title', title)
  } else if (tag === 'img') {
    const src = el.getAttribute('src') || ''
    if (!isSafeUrl(src)) return null
    clean.setAttribute('src', src.trim())
    const alt = el.getAttribute('alt')
    if (alt !== null) clean.setAttribute('alt', alt)
    const title = el.getAttribute('title')
    if (title) clean.setAttribute('title', title)
    clean.setAttribute('loading', 'lazy')
  } else if (tag === 'th' || tag === 'td') {
    const colspan = el.getAttribute('colspan')
    const rowspan = el.getAttribute('rowspan')
    if (colspan && /^\d+$/.test(colspan)) clean.setAttribute('colspan', colspan)
    if (rowspan && /^\d+$/.test(rowspan)) clean.setAttribute('rowspan', rowspan)
  } else if (tag === 'code' || tag === 'pre') {
    const cls = el.getAttribute('class')
    if (cls && /^language-[a-z0-9_-]+$/i.test(cls.trim())) {
      clean.setAttribute('class', cls.trim())
    }
  }

  for (const child of Array.from(el.childNodes)) {
    const cleanChild = sanitizeNode(child, doc)
    if (cleanChild) clean.appendChild(cleanChild)
  }
  return clean
}

export function sanitizeHtml(dirty: string): string {
  if (!dirty) return ''
  if (typeof DOMParser === 'undefined') {
    return escapeHtml(dirty)
  }
  const parser = new DOMParser()
  const parsed = parser.parseFromString(dirty, 'text/html')
  const outDoc = document.implementation.createHTMLDocument('')
  const container = outDoc.createElement('div')
  for (const child of Array.from(parsed.body.childNodes)) {
    const cleanChild = sanitizeNode(child, outDoc)
    if (cleanChild) container.appendChild(cleanChild)
  }
  return container.innerHTML
}

export function renderSafeMarkdown(text: string, options?: { breaks?: boolean }): string {
  if (!text) return ''
  const rawHtml = marked.parse(text, options) as string
  return sanitizeHtml(rawHtml)
}

export function syntaxHighlightJson(obj: unknown): string {
  const raw = JSON.stringify(obj, null, 2)
  if (raw === undefined) return ''
  const escaped = escapeHtml(raw)
  return escaped.replace(
    /(&quot;(?:\\u[\da-fA-F]{4}|\\[^u]|(?!&quot;)[^\\])*&quot;(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
    (match) => {
      let cls = 'json-number'
      if (match.startsWith('&quot;')) {
        cls = match.endsWith(':') ? 'json-key' : 'json-string'
      } else if (match === 'true' || match === 'false') {
        cls = 'json-boolean'
      } else if (match === 'null') {
        cls = 'json-null'
      }
      return `<span class="${cls}">${match}</span>`
    },
  )
}
