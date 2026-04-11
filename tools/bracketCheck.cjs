#!/usr/bin/env node
/*
  Lightweight bracket checker.
  - Tracks (), {}, [] nesting.
  - Ignores brackets inside strings and comments.
  - Handles escapes in strings and template literals.

  Usage:
    node tools/bracketCheck.cjs path/to/file.js
*/

const fs = require('fs')

const filePath = process.argv[2]
if (!filePath) {
  console.error('Usage: node tools/bracketCheck.cjs <file>')
  process.exit(2)
}

const src = fs.readFileSync(filePath, 'utf8')

const stack = []

const OPEN = new Set(['(', '{', '['])
const CLOSE = new Map([
  [')', '('],
  ['}', '{'],
  [']', '['],
])

let line = 1
let col = 0

let inLineComment = false
let inBlockComment = false
let inString = null // '\'', '"', '`'
let escaped = false
let inRegex = false
let regexEscaped = false
let regexInClass = false

let lastSig = ''

const isWs = (c) => c === ' ' || c === '\t' || c === '\r' || c === '\n'
const isRegexAllowedAfter = (c) => {
  // Heuristic: these tokens commonly precede a regex literal.
  return c === '' || '([{:;,=!?&|<>+\-*/%^~'.includes(c)
}

const push = (ch, extra = undefined) => stack.push({ ch, line, col, ...(extra || {}) })

for (let i = 0; i < src.length; i++) {
  const ch = src[i]
  const next = i + 1 < src.length ? src[i + 1] : ''

  if (ch === '\n') {
    line++
    col = 0
    inLineComment = false
    escaped = false
    continue
  }
  col++

  if (inLineComment) continue

  if (inBlockComment) {
    if (ch === '*' && next === '/') {
      inBlockComment = false
      i++
      col++
    }
    continue
  }

  if (inRegex) {
    if (regexEscaped) {
      regexEscaped = false
      continue
    }
    if (ch === '\\') {
      regexEscaped = true
      continue
    }
    if (ch === '[') {
      regexInClass = true
      continue
    }
    if (ch === ']') {
      regexInClass = false
      continue
    }
    if (ch === '/' && !regexInClass) {
      // Consume trailing flags.
      inRegex = false
      while (i + 1 < src.length && /[a-z]/i.test(src[i + 1])) {
        i++
        col++
      }
    }
    continue
  }

  if (inString) {
    if (escaped) {
      escaped = false
      continue
    }
    if (ch === '\\') {
      escaped = true
      continue
    }

    if (inString === '`') {
      // Template literal interpolation: temporarily leave the string for `${ ... }`.
      if (ch === '$' && next === '{') {
        push('{', { templateResume: true })
        inString = null
        i++
        col++
        lastSig = '{'
        continue
      }
    }

    if (ch === inString) {
      inString = null
    }
    continue
  }

  // Comment starts
  if (ch === '/' && next === '/') {
    inLineComment = true
    i++
    col++
    continue
  }
  if (ch === '/' && next === '*') {
    inBlockComment = true
    i++
    col++
    continue
  }

  // Regex literal start (heuristic).
  if (ch === '/' && next && next !== '/' && next !== '*' && isRegexAllowedAfter(lastSig)) {
    inRegex = true
    regexEscaped = false
    regexInClass = false
    continue
  }

  // String starts
  if (ch === '\'' || ch === '"' || ch === '`') {
    inString = ch
    escaped = false
    continue
  }

  if (OPEN.has(ch)) {
    push(ch)
    if (!isWs(ch)) lastSig = ch
    continue
  }

  if (CLOSE.has(ch)) {
    const expected = CLOSE.get(ch)
    const top = stack[stack.length - 1]
    if (!top || top.ch !== expected) {
      const got = top ? top.ch : '∅'
      console.error(`${filePath}:${line}:${col} Unexpected '${ch}' (top is '${got}', expected '${expected}')`)
      process.exit(1)
    }
    const popped = stack.pop()
    if (ch === '}' && popped && popped.templateResume) {
      // Resume raw template literal text after the `${...}` expression.
      inString = '`'
    }
    if (!isWs(ch)) lastSig = ch
    continue
  }

  if (!isWs(ch)) lastSig = ch
}

if (inBlockComment) {
  console.error(`${filePath}:${line}:${col} Unterminated block comment`)
  process.exit(1)
}

if (inString) {
  console.error(`${filePath}:${line}:${col} Unterminated string ${JSON.stringify(inString)}`)
  process.exit(1)
}

if (stack.length) {
  const top = stack[stack.length - 1]
  console.error(`${filePath}:${top.line}:${top.col} Unclosed '${top.ch}' (${stack.length} total)`)
  process.exit(1)
}

console.log('OK')
