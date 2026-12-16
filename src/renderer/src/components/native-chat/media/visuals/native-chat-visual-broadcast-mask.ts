const QUOTED_JS_STRING_RE = /(['"])((?:\\.|(?!\1)[^\\\r\n])*)\1/g

function redactScriptLiterals(source: string, redact: (text: string) => string): string {
  if (!source) {
    return source
  }
  return source.replace(QUOTED_JS_STRING_RE, (full, quote: string, body: string) => {
    const redacted = redact(body)
    if (redacted === body) {
      return full
    }
    const escaped = redacted.replaceAll(quote, `\\${quote}`)
    return `${quote}${escaped}${quote}`
  })
}

/** Redacts visible text and string literals inside inline HTML visuals without corrupting markup. */
export function redactHtmlVisualForBroadcast(
  html: string,
  redact: (text: string) => string
): string {
  if (!html || typeof DOMParser === 'undefined') {
    return redact(html)
  }
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')

  const walk = (root: Node): void => {
    const children = [...root.childNodes]
    for (const node of children) {
      if (node.nodeType === Node.TEXT_NODE) {
        const parentTag = node.parentElement?.tagName.toLowerCase()
        if (parentTag === 'style') {
          continue
        }
        const value = node.textContent ?? ''
        if (!value) {
          continue
        }
        node.textContent =
          parentTag === 'script' ? redactScriptLiterals(value, redact) : redact(value)
        continue
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        const element = node as Element
        for (const attrName of ['title', 'alt', 'aria-label', 'placeholder'] as const) {
          const attrValue = element.getAttribute(attrName)
          if (attrValue) {
            const nextAttr = redact(attrValue)
            if (nextAttr !== attrValue) {
              element.setAttribute(attrName, nextAttr)
            }
          }
        }
        walk(element)
      }
    }
  }

  if (doc.documentElement) {
    walk(doc.documentElement)
    return `<!DOCTYPE html>\n${doc.documentElement.outerHTML}`
  }
  return redact(html)
}
