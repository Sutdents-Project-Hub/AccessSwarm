import { parse } from 'acorn'
import type { AssignmentExpression, CallExpression, Node } from 'acorn'
import { budgetKey, locationCallKey, locationSetKey } from './protocol'

const loopKinds = new Set(['WhileStatement', 'DoWhileStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement'])

export function instrumentPreview(code: string, type: 'script' | 'module' | 'handler'): string {
  const prefix = type === 'handler' ? 'function handler(event){\n' : ''
  let tree: Node
  try {
    tree = parse(prefix + code + (prefix ? '\n}' : ''), {
      ecmaVersion: 'latest', sourceType: type === 'module' ? 'module' : 'script',
    })
  } catch {
    // The browser reports syntax errors in the original script.
    return code
  }
  const edits: { index: number; end?: number; text: string }[] = []
  const slice = (node: Node) => code.slice(node.start - prefix.length, node.end - prefix.length).replace(/\s+/g, '')
  const navigationMember = /^(?:(?:window|self|globalThis|document)\.)?location$/
  function intercept(node: Node) {
    if (node.type === 'AssignmentExpression') {
      const assignment = node as AssignmentExpression
      const left = slice(assignment.left)
      const separator = code.slice(assignment.left.end - prefix.length, assignment.right.start - prefix.length)
      const operator = /^\s*=/.exec(separator)
      if (assignment.operator !== '=' || !operator) return
      let call: string
      if (left === 'location') call = 'location,"location",'
      else {
        const property = left.lastIndexOf('.')
        const receiver = left.slice(0, property)
        const field = left.slice(property + 1)
        if (navigationMember.test(left) && property > 0) call = receiver + ',"location",'
        else if (navigationMember.test(receiver) && ['href', 'hash'].includes(field)) call = receiver + ',' + JSON.stringify(field) + ','
        else return
      }
      edits.push(
        { index: node.start - prefix.length, end: assignment.left.end - prefix.length + operator[0].length, text: 'globalThis.' + locationSetKey + '(' + call + '(' },
        { index: node.end - prefix.length, text: ')' + (left === 'location' ? ',value=>{location=value}' : '') + ')' },
      )
    } else if (node.type === 'CallExpression') {
      const call = node as CallExpression
      if (call.optional) return
      const callee = slice(call.callee)
      const dot = callee.lastIndexOf('.')
      const receiver = callee.slice(0, dot)
      const method = callee.slice(dot + 1)
      if (!navigationMember.test(receiver) || !['assign', 'replace', 'reload'].includes(method)) return
      edits.push({ index: call.callee.start - prefix.length, end: call.callee.end - prefix.length,
        text: 'globalThis.' + locationCallKey + '.bind(null,' + receiver + ',' + JSON.stringify(method) + ')' })
    }
  }
  const visit = (node: Node & { body?: Node }) => {
    intercept(node)
    if (loopKinds.has(node.type) && node.body) {
      const body = node.body
      const checkpoint = 'globalThis.' + budgetKey + '();'
      if (body.type === 'BlockStatement') edits.push({ index: body.start - prefix.length + 1, text: checkpoint })
      else edits.push(
        { index: body.start - prefix.length, text: '{' + checkpoint },
        { index: body.end - prefix.length, text: '}' },
      )
    }
    for (const value of Object.values(node)) {
      const children = Array.isArray(value) ? value : [value]
      for (const child of children) {
        if (child && typeof child === 'object' && typeof child.type === 'string') visit(child)
      }
    }
  }
  visit(tree)
  for (const { index, end, text } of edits.sort((left, right) =>
    right.index - left.index || Number(right.end !== undefined) - Number(left.end !== undefined))) {
    code = code.slice(0, index) + text + code.slice(end ?? index)
  }
  return code
}
