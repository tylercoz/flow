import { expect, it } from 'vitest'
import { emptyMessage } from './CodeChart'

it('names the setting that hid the items, then macros, then nothing', () => {
  expect(emptyMessage({ macroRules: 2 }, 0, 5, 5)).toBe('5 items hidden by Hide private')
  expect(emptyMessage({ macroRules: 2 }, 0, 0, 5)).toBe('5 items hidden by the chart settings')
  expect(emptyMessage({ macroRules: 2 }, 0, 0, 0)).toBe('Only macro_rules! here (2): macros are not drawn')
  expect(emptyMessage({}, 1, 0, 0)).toBe('No items in this module (1 skipped, see Problems)')
})
