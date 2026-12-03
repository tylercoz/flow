import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { NODE_SIZE } from './nodeSize'
import { measureMinSize } from './useMinContentSize'

// jsdom has no layout, so a fake element stands in: a style bag plus fixed offset sizes.
const fakeElement = (width: number, height: number) =>
  ({ style: {}, offsetWidth: width, offsetHeight: height }) as unknown as HTMLElement

const dimension = fc.integer({ min: 0, max: 600 })
const size = fc.record({ width: dimension, height: dimension })

describe('measureMinSize preservation (component case)', () => {
  // Property 2: Preservation - Component minimum and style restore
  // **Validates: Requirements 3.2, 3.5**
  it('returns max(NODE_SIZE, measured) per axis for any element size', () => {
    fc.assert(
      fc.property(size, (content) => {
        expect(measureMinSize(fakeElement(content.width, content.height), NODE_SIZE)).toEqual({
          width: Math.max(NODE_SIZE.width, content.width),
          height: Math.max(NODE_SIZE.height, content.height),
        })
      }),
    )
  })

  // **Validates: Requirements 3.2, 3.4**
  it('restores flex, width, height, minWidth and minHeight, whatever they were', () => {
    const styleValue = fc.option(fc.string({ maxLength: 8 }), { nil: '' })
    fc.assert(
      fc.property(size, fc.record({ flex: styleValue, width: styleValue, height: styleValue, minWidth: styleValue, minHeight: styleValue }), (content, before) => {
        const el = fakeElement(content.width, content.height)
        Object.assign(el.style, before)
        measureMinSize(el, NODE_SIZE)
        expect({ ...el.style }).toEqual(before)
      }),
    )
  })
})

describe('measureMinSize bug condition', () => {
  // Property 1: Bug Condition - Non-component resize minimum ignores content
  // **Validates: Requirements 1.1, 1.2, 2.1, 2.2**
  it('returns max(floor, element size) per axis for any floor', () => {
    fc.assert(
      fc.property(size, size, (floor, content) => {
        const result = measureMinSize(fakeElement(content.width, content.height), floor)
        expect(result).toEqual({
          width: Math.max(floor.width, content.width),
          height: Math.max(floor.height, content.height),
        })
      }),
    )
  })
})
