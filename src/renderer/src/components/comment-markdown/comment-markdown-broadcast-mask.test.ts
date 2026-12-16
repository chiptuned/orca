import { describe, expect, it } from 'vitest'
import type { Element, Root } from 'hast'
import { DEFAULT_BROADCAST_MODE_SETTINGS } from '../../../../shared/broadcast-mode/broadcast-mode-types'
import { compileBroadcastMatcher } from '../../../../shared/broadcast-mode/broadcast-redactor'
import { maskHastTree, rehypeBroadcastMask } from './comment-markdown-broadcast-mask'

function extractVisibleText(node: Root | Element): string {
  return node.children
    .map((child) => {
      if (child.type === 'text') {
        return child.value
      }
      if (child.type === 'element') {
        return extractVisibleText(child)
      }
      return ''
    })
    .join('')
}

function collectPillCount(node: Root | Element): number {
  let count = 0
  for (const child of node.children) {
    if (child.type !== 'element') {
      continue
    }
    const classes = Array.isArray(child.properties.className) ? child.properties.className : []
    if (classes.includes('orca-broadcast-pill')) {
      count += 1
    }
    count += collectPillCount(child)
  }
  return count
}

describe('comment-markdown-broadcast-mask', () => {
  const matcher = compileBroadcastMatcher({
    ...DEFAULT_BROADCAST_MODE_SETTINGS,
    enabled: true
  })

  it('masks secrets and emails inside prose, inline code, and anchor text while stripping sensitive titles', () => {
    const tree: Root = {
      type: 'root',
      children: [
        {
          type: 'element',
          tagName: 'p',
          properties: {},
          children: [
            { type: 'text', value: 'Contact alice@internal-corp.io using ' },
            {
              type: 'element',
              tagName: 'code',
              properties: {},
              children: [{ type: 'text', value: 'sk-ant-api03-FakeSecretValue99887766' }]
            },
            { type: 'text', value: ' or visit ' },
            {
              type: 'element',
              tagName: 'a',
              properties: {
                href: 'https://example.com/?token=fake_tok_123456',
                title: 'alice@internal-corp.io'
              },
              children: [{ type: 'text', value: 'https://example.com/?token=fake_tok_123456' }]
            }
          ]
        }
      ]
    }

    rehypeBroadcastMask({ findSpans: matcher.findMatches })(tree)

    const rendered = extractVisibleText(tree)
    expect(rendered).not.toContain('alice@internal-corp.io')
    expect(rendered).not.toContain('sk-ant-api03-FakeSecretValue99887766')
    expect(rendered).not.toContain('fake_tok_123456')
    expect(collectPillCount(tree)).toBe(3)

    const paragraph = tree.children[0] as Element
    const link = paragraph.children[3] as Element
    expect(link.properties.title).toBeUndefined()
  })

  it('skips <pre> subtrees when skipPre is true so code block extractors keep raw text', () => {
    const tree: Root = {
      type: 'root',
      children: [
        {
          type: 'element',
          tagName: 'pre',
          properties: {},
          children: [
            {
              type: 'element',
              tagName: 'code',
              properties: { className: ['language-ts'] },
              children: [
                { type: 'text', value: 'const key = "sk-ant-api03-FakeSecretValue998877"' }
              ]
            }
          ]
        }
      ]
    }

    maskHastTree(tree, { findSpans: matcher.findMatches, skipPre: true })
    expect(extractVisibleText(tree)).toContain('sk-ant-api03-FakeSecretValue998877')
    expect(collectPillCount(tree)).toBe(0)
  })

  it('is a no-op when matcher is disabled', () => {
    const disabled = compileBroadcastMatcher(DEFAULT_BROADCAST_MODE_SETTINGS)
    const tree: Root = {
      type: 'root',
      children: [
        {
          type: 'element',
          tagName: 'p',
          properties: {},
          children: [{ type: 'text', value: 'alice@internal-corp.io' }]
        }
      ]
    }

    maskHastTree(tree, { findSpans: disabled.findMatches })
    expect(extractVisibleText(tree)).toBe('alice@internal-corp.io')
    expect(collectPillCount(tree)).toBe(0)
  })
})
