import type { Element, ElementContent, Root, RootContent } from 'hast'
import type { RedactionSpan } from '../../../../shared/broadcast-mode/broadcast-mode-types'
import { formatRedactionPlaceholder } from '../../../../shared/broadcast-mode/broadcast-redactor'

export type RehypeBroadcastMaskOptions = {
  findSpans: (text: string) => readonly RedactionSpan[]
  skipPre?: boolean
  revision?: number
}

const ALWAYS_SKIPPED_TAGS = new Set(['script', 'style', 'svg', 'math'])

function hasClassName(node: Element, targetClass: string): boolean {
  const className: unknown = node.properties.className
  if (Array.isArray(className)) {
    return className.some((entry) => String(entry) === targetClass)
  }
  if (typeof className === 'string') {
    return className.split(/\s+/).includes(targetClass)
  }
  return false
}

function isMermaidOrCarouselCode(node: Element): boolean {
  if (node.tagName !== 'code') {
    return false
  }
  const className: unknown = node.properties.className
  const classes = Array.isArray(className)
    ? className.map(String)
    : typeof className === 'string'
      ? className.split(/\s+/)
      : []
  return classes.some((token) => token === 'language-mermaid' || token === 'language-orca-carousel')
}

function shouldSkipElement(node: Element, skipPre: boolean): boolean {
  if (ALWAYS_SKIPPED_TAGS.has(node.tagName)) {
    return true
  }
  if (skipPre && node.tagName === 'pre') {
    return true
  }
  if (hasClassName(node, 'orca-broadcast-pill')) {
    return true
  }
  return isMermaidOrCarouselCode(node)
}

function redactTextToHastNodes(
  value: string,
  findSpans: (text: string) => readonly RedactionSpan[]
): ElementContent[] | null {
  if (!value) {
    return null
  }
  const spans = findSpans(value)
  if (spans.length === 0) {
    return null
  }
  const nodes: ElementContent[] = []
  let cursor = 0
  for (const span of spans) {
    if (span.start > cursor) {
      nodes.push({ type: 'text', value: value.slice(cursor, span.start) })
    }
    nodes.push({
      type: 'element',
      tagName: 'span',
      properties: { className: ['orca-broadcast-pill'] },
      children: [{ type: 'text', value: formatRedactionPlaceholder(span, 'bullets') }]
    })
    cursor = span.end
  }
  if (cursor < value.length) {
    nodes.push({ type: 'text', value: value.slice(cursor) })
  }
  return nodes
}

function sanitizeNodeAttributes(
  node: Element,
  findSpans: (text: string) => readonly RedactionSpan[]
): void {
  const title = node.properties.title
  if (typeof title === 'string' && findSpans(title).length > 0) {
    delete node.properties.title
  }
  const alt = node.properties.alt
  if (typeof alt === 'string' && findSpans(alt).length > 0) {
    node.properties.alt = '••••••'
  }
}

export function maskHastTree(parent: Root | Element, options: RehypeBroadcastMaskOptions): void {
  const { findSpans, skipPre = false } = options
  if (parent.type === 'element' && shouldSkipElement(parent, skipPre)) {
    return
  }
  if (parent.type === 'element') {
    sanitizeNodeAttributes(parent, findSpans)
  }
  const nextChildren: (ElementContent | RootContent)[] = []
  let changed = false

  for (const child of parent.children) {
    if (child.type === 'text') {
      const replaced = redactTextToHastNodes(child.value, findSpans)
      if (replaced) {
        nextChildren.push(...replaced)
        changed = true
      } else {
        nextChildren.push(child)
      }
      continue
    }
    if (child.type === 'element') {
      maskHastTree(child, options)
    }
    nextChildren.push(child)
  }

  if (!changed) {
    return
  }
  if (parent.type === 'root') {
    parent.children = nextChildren as RootContent[]
    return
  }
  parent.children = nextChildren as ElementContent[]
}

export function rehypeBroadcastMask(options: RehypeBroadcastMaskOptions) {
  return (tree: Root): void => {
    maskHastTree(tree, options)
  }
}
