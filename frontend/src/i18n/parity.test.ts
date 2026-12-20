import { describe, expect, it } from 'vitest'
import en from './en.json'
import ur from './ur.json'

function keys(value: unknown, prefix = ''): string[] {
  if (typeof value === 'string') {
    return [prefix]
  }
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key))
}

function strings(value: unknown): string[] {
  return typeof value === 'string' ? [value] : Object.values(value as Record<string, unknown>).flatMap(strings)
}

describe('translations', () => {
  it('English and Urdu define exactly the same keys', () => {
    const english = new Set(keys(en))
    const urdu = new Set(keys(ur))
    expect([...english].filter((key) => !urdu.has(key))).toEqual([])
    expect([...urdu].filter((key) => !english.has(key))).toEqual([])
  })

  it('has no empty strings and keeps {{placeholders}} identical in both languages', () => {
    expect(strings(en).filter((text) => text.trim() === '')).toEqual([])
    expect(strings(ur).filter((text) => text.trim() === '')).toEqual([])
    const placeholders = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join(',')
    const flat = (value: unknown, prefix = ''): Array<[string, string]> =>
      typeof value === 'string'
        ? [[prefix, value]]
        : Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => flat(child, prefix ? `${prefix}.${key}` : key))
    const urdu = new Map(flat(ur))
    const mismatched = flat(en)
      .filter(([key, text]) => placeholders(text) !== placeholders(urdu.get(key) ?? ''))
      .map(([key]) => key)
    expect(mismatched).toEqual([])
  })
})
