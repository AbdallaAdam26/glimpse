import type { Node } from './enclosing'
import type { Translated } from './moreLanguages'
import { part, valued, type MadeShape as Made } from './shape'

/**
 * Rewrites a function body in the shape of JavaScript's syntax, keeping every position in the
 * real file. Anything without an equal keeps its own name, which readers treat as unfamiliar.
 */

const named = new Set(['Identifier', 'VariableName', 'DefName', 'Definition', 'Name'])
const fields = new Set(['FieldName', 'FieldIdentifier', 'NamespaceIdentifier', 'ClassMemberName', 'MethodName', 'NamespaceName'])
const members = new Set(['SelectorExpr', 'FieldAccess', 'FieldExpression', 'MemberExpression', 'ScopedExpression', 'ScopedIdentifier'])
const indexes = new Set(['IndexExpr', 'ArrayAccess', 'SubscriptExpression'])
const calls = new Set(['CallExpr', 'CallExpression', 'MethodInvocation'])
const functions = new Set(['FunctionLiteral', 'LambdaExpression', 'FunctionExpression', 'ArrowFunction', 'MethodReference'])
const blocks = new Set(['Block', 'CompoundStatement', 'ColonBlock', 'ConstructorBody', 'SwitchBlock', 'SelectBlock'])
const loops = /^(?:For|While|Do|EnhancedFor|Foreach)Statement$|^ForRangeLoop$/

function children(node: Node) {
  const list: Node[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) if (!child.name.endsWith('Comment')) list.push(child)
  return list
}

/** Everything but the punctuation and keywords, which parsers name after themselves. */
function parts(node: Node, text: (node: Node) => string) {
  return children(node).filter(child => /\w/.test(child.name) &&
    (!/^[a-z#]/.test(child.name) || child.name !== text(child) || /^(?:this|super|null|nullptr)$/.test(child.name)))
}

/** Ways to measure, make or convert a value that are part of the language, so they explain nothing by name. */
export const builtIn = /^(?:len|cap|make|new|append|copy|u?int(?:8|16|32|64|ptr)?|float(?:32|64)|string|byte|rune|bool|error|(?:static|reinterpret|const|dynamic)_cast\b.*|isset|empty|count)$/

export type Scope = {
  language: Translated
  /** True when the last thing a Go function answers with is its error. */
  fails?: boolean
  params: string[]
  /** C++ can fill in an object's fields before the body starts. */
  setup?: Node | null
}

export function translate(body: Node, text: (node: Node) => string, { language, fails, params, setup }: Scope): Made {
  const seen = new Set(params)
  /** Names a surrounding `if` has already found to hold an error. */
  const errors: string[] = []
  let choosing = false

  const inner = (node: Node) => parts(node, text)

  function values(node: Node): Made[] {
    return inner(node).map(value)
  }

  function value(node: Node): Made {
    const { name } = node
    if (named.has(name)) return valued('VariableName', node)
    if (fields.has(name)) return part('PropertyName', node)
    if (calls.has(name)) {
      const args = children(node).find(child => /^(?:Arguments|ArgumentList|ArgList)$/.test(child.name))
      const method = node.getChild('MethodName')
      const callee = method
        ? method.prevSibling ? valued('MemberExpression', { from: node.from, to: method.to }, [...(inner(node)[0].name === 'MethodName' ? [] : [value(inner(node)[0])]), part('PropertyName', method)])
          : valued('VariableName', method)
        : node.firstChild ? value(node.firstChild) : valued('VariableName', node)
      return valued('CallExpression', node, args ? [callee, part('ArgList', args, values(args))] : [callee])
    }
    if (members.has(name)) {
      const [owner, ...rest] = children(node).filter(child => /\w/.test(child.name))
      if (!owner) return valued('MemberExpression', node)
      return valued('MemberExpression', node, [value(owner), ...rest.map(child => part('PropertyName', child))])
    }
    if (indexes.has(name)) {
      const [owner, ...rest] = inner(node)
      if (!owner) return valued(name, node)
      return valued('MemberExpression', node, [value(owner), part('[', { from: owner.to, to: owner.to + 1 }), ...rest.map(value)])
    }
    if (functions.has(name)) return valued('ArrowFunction', node, values(node))
    switch (name) {
      case 'ParenthesizedExpr':
      case 'ParenthesizedExp':
      case 'ParenthesizedExpression': return valued('ParenthesizedExpression', node, values(node))
      case 'BinaryExp':
      case 'BinaryExpression': {
        const [left, right] = [node.firstChild, node.lastChild]
        if (!left || !right) break
        // `$found ?? null` is how PHP says "if it's there".
        if (language === 'php' && /^null$/i.test(text(right)) && /\?\?\s*$/.test(text(node).slice(0, right.from - node.from))) return value(left)
        const sign = children(node).find(child => child.name.endsWith('Op'))
        return valued('BinaryExpression', node, [value(left), ...(sign ? [part(sign.name, sign)] : []), value(right)])
      }
      case 'CastExpression': {
        const last = inner(node).at(-1)
        return last ? value(last) : valued(name, node)
      }
      case 'AssignmentExpression': {
        const target = node.firstChild
        return valued(name, node, [...(target ? [value(target)] : []), ...inner(node).slice(1).map(value)])
      }
      case 'UpdateExpression': {
        const sign = node.getChild('UpdateOp') ?? node.getChild('ArithOp')
        const target = inner(node).find(child => child !== sign && child.name !== 'UpdateOp' && child.name !== 'ArithOp')
        return valued(sign && text(sign).endsWith('=') ? 'AssignmentExpression' : 'PostfixExpression', node, target ? [value(target)] : [])
      }
      case 'TypedLiteral':
      case 'InitializerList':
      case 'ArrayInitializer': return valued('ObjectExpression', node, values(node))
      // C reads `*p = 3` as the star of an assignment.
      case 'PointerExpression': {
        const assigned = node.getChild('AssignmentExpression')
        const target = assigned?.firstChild
        if (target) return valued('AssignmentExpression', node, [valued('UnaryExpression', { from: node.from, to: target.to }, [value(target)])])
      }
    }
    return valued(name, node, values(node))
  }

  function test(node: Node) {
    return valued('ParenthesizedExpression', node, [value(node)])
  }

  /** The condition in brackets after a keyword. */
  function bracketed(node: Node | undefined): Made[] {
    if (!node) return []
    const within = inner(node)
    return within.length === 1 && within[0].name !== 'Declaration' ? [valued('ParenthesizedExpression', node, [value(within[0])])] : []
  }

  function block(nodes: Node[], at: { from: number; to: number }): Made {
    const only = nodes.length === 1 && blocks.has(nodes[0].name) ? nodes[0] : undefined
    return part('Block', only ?? at, list(only ? children(only) : nodes))
  }

  function list(nodes: Node[]): Made[] {
    return nodes.flatMap(node => /\w/.test(node.name) && !/^(?:end\w+|;)$/.test(node.name) ? statement(node) : [])
  }

  function within<T>(switched: boolean, run: () => T) {
    const before = choosing
    choosing = switched
    const result = run()
    choosing = before
    return result
  }

  /** `name := value`, or the same thing in another language. */
  function declared(node: Node, names: Node[], given: Node[]): Made {
    const kept = names.filter(name => text(name) !== '_')
    for (const name of kept) seen.add(text(name))
    // `found, ok := list[key]` is one lookup, with a second name for whether it worked.
    if (language === 'go' && kept.length === 2 && given.length === 1 && given[0].name === 'IndexExpr') {
      return part('VariableDeclaration', node, [part('VariableDefinition', kept[0]), part('FoundDefinition', kept[1]), value(given[0])])
    }
    return part('VariableDeclaration', node, [...kept.map(name => part('VariableDefinition', name)), ...given.map(value)])
  }

  function goReturn(node: Node): Made {
    const given = inner(node)
    const last = given.at(-1)
    if (!last) return part('ReturnStatement', node)
    const span = (items: Node[]) => items.length === 1 ? value(items[0]) : valued('SequenceExpression', { from: items[0].from, to: items.at(-1)!.to }, items.map(value))
    if (!fails) return part('ReturnStatement', node, [span(given)])
    const rest = given.slice(0, -1)
    const source = text(last)
    if (source === 'nil') return part('ReturnStatement', node, [rest.length ? span(rest) : valued('NoError', last)])
    const broken = errors.includes(source) || /^(?:errors\.New|fmt\.Errorf)\(/.test(source) || /^(?:\w+\.)?(?:Err[A-Z]\w*|EOF)$/.test(source) || /^&\w*(?:\.\w*)?Error\{/.test(source)
    const blank = rest.every(item => /^(?:nil|false|0|""|``|-1|[\w.]+\{\})$/.test(text(item)))
    return broken && blank ? part('ThrowStatement', node, [value(last)]) : part('ReturnStatement', node, [span(given)])
  }

  function goLoop(node: Node): Made {
    const body = node.getChild('Block')
    const range = node.getChild('RangeClause')
    const inside = body ? [within(false, () => block([body], body))] : []
    if (range) {
      const given = inner(range)
      const over = given.at(-1)
      const names = given.slice(0, -1)
      const item = names[1] && text(names[1]) !== '_' ? names[1] : undefined
      return part('ForStatement', node, [part('ForOfSpec', range, [...(item ? [part('VariableDefinition', item)] : []), ...(over ? [value(over)] : [])]), ...inside])
    }
    const clause = node.getChild('ForClause')
    const given = clause ? checked(children(clause), clause.from) : inner(node).find(child => child !== body)
    return part('WhileStatement', node, [...(given ? [test(given)] : []), ...inside])
  }

  /** The check in `for (start; check; step)`. Some parsers leave the semicolons out, so they're counted in the code. */
  function checked(nodes: Node[], from: number) {
    let at = 0
    let end = from
    for (const node of nodes) {
      if (!/\w/.test(node.name) || node.name === 'for') continue
      at += text({ from: end, to: node.from } as Node).split(';').length - 1
      if (at === 1) return node
      if (text(node).endsWith(';')) at++
      end = node.to
    }
  }

  function cases(node: Node | null | undefined): Made[] {
    const found: Array<{ label: Node; tests: Node[]; body: Node[]; closed?: boolean }> = []
    if (node) for (const child of children(node)) {
      if (child.name === 'SwitchRule') {
        const [label, ...body] = children(child).filter(item => /\w/.test(item.name))
        found.push({ label, tests: inner(label), body, closed: true })
      } else if (/^(?:Case|SwitchLabel)$/.test(child.name)) found.push({ label: child, tests: inner(child), body: [] })
      else if (/^(?:CaseStatement|DefaultStatement)$/.test(child.name)) {
        const given = inner(child)
        const first = language === 'c' ? /^case\b/.test(text(child)) : child.name === 'CaseStatement'
        found.push({ label: child, tests: first ? given.slice(0, 1) : [], body: given.slice(first ? 1 : 0) })
      } else if (/\w/.test(child.name) || child.name === '{') found.at(-1)?.body.push(child)
    }
    return within(true, () => found.map(({ label, tests, body, closed }) => part('SwitchCase', { from: label.from, to: body.at(-1)?.to ?? label.to },
      [...tests.map(value), part('Block', body[0] ? { from: body[0].from, to: body.at(-1)!.to } : label, [...list(body.length === 1 && blocks.has(body[0].name) ? children(body[0]) : body),
        // An arrow after the case never runs on into the next one.
        ...(closed && body[0] ? [part('SwitchBreak', { from: body.at(-1)!.to, to: body.at(-1)!.to })] : [])])])))
  }

  /** An `if`, with any `elseif` folded into the `else` it stands for. */
  function choice(node: Node, tests: Made[], rest: Node[], from = node.from): Made {
    const [then, ...more] = rest
    const other = more.find(child => /^else/.test(child.name))
    const after = other ? more.slice(more.indexOf(other) + 1).filter(child => /\w/.test(child.name) && child.name !== 'endif') : []
    const branch = (item: Node) => blocks.has(item.name) ? block([item], item) : part('Block', item, statement(item))
    const source = tests[0] ? text({ from: tests[0].from, to: tests[0].to } as Node) : ''
    const error = /(\w+)\s*!=\s*nil/.exec(source)?.[1]
    if (error) errors.push(error)
    const yes = then ? [branch(then)] : []
    if (error) errors.pop()
    const no = !other ? [] : other.name === 'elseif'
      ? [part('else', other), choice(node, bracketed(after[0]), after.slice(1), other.from)]
      : after[0]?.name === 'IfStatement' ? [part('else', other), ...nested(after[0])]
        : after[0] ? [part('else', other), branch(after[0])] : []
    return part('IfStatement', { from, to: node.to }, [...tests, ...yes, ...no])
  }

  function nested(node: Node): Made[] {
    const made = statement(node)
    return made.length === 1 ? made : [part('Block', node, made)]
  }

  function attempt(node: Node): Made {
    const kids: Made[] = []
    const all = children(node)
    all.forEach((child, index) => {
      const body = all.slice(index).find(item => blocks.has(item.name))
      if (child.name === 'CatchClause') {
        const inside = children(child).find(item => blocks.has(item.name))
        const kind = child.getChild('CatchFormalParameter')?.getChild('CatchType') ??
          child.getChild('ParameterList')?.getChild('ParameterDeclaration')?.getChild('TypeIdentifier') ??
          child.getChild('ParameterList')?.getChild('ParameterDeclaration')?.getChild('ScopedTypeIdentifier')
        kids.push(part('CatchClause', child, [...(kind ? [part('CatchType', kind)] : []), ...(inside ? [block([inside], inside)] : [])]))
      } else if (child.name === 'catch' && body) {
        const kind = node.getChildren('CatchDeclarator').find(item => item.from >= child.from && item.to <= body.from)
        const type = kind && inner(kind).find(item => item.name !== 'VariableName')
        kids.push(part('CatchClause', { from: child.from, to: body.to }, [...(type ? [part('CatchType', type)] : []), block([body], body)]))
      } else if (child.name === 'FinallyClause' || child.name === 'finally') {
        const inside = child.getChild('Block') ?? body
        kids.push(part('FinallyClause', inside ? { from: child.from, to: inside.to } : child, inside ? [block([inside], inside)] : []))
      } else if (child.name === 'try' && body) kids.push(block([body], body))
    })
    return part(node.name, node, kids)
  }

  function jump(node: Node, kind: 'break' | 'continue'): Made {
    const label = inner(node)[0]
    const switched = choosing && !label && (kind === 'break' || language === 'php')
    return part(switched ? 'SwitchBreak' : kind === 'break' ? 'BreakStatement' : 'ContinueStatement', node, label ? [part('Label', label)] : [])
  }

  function assigned(node: Node, target: Node, given: Node | undefined): Made[] {
    const name = text(target)
    const added = language === 'go' && given && text(given).startsWith('append(' + name + ',') || language === 'php' && /^\$\w+\s*\[\s*\]$/.test(name)
    if (added) return [part('AddStatement', node, [value(language === 'php' ? target.firstChild! : target)])]
    if (language === 'php' && target.name === 'VariableName' && given && !seen.has(name) && /=(?!=)/.test(text({ from: target.to, to: given.from } as Node))) {
      return [declared(node, [target], [given])]
    }
    return [part('ExpressionStatement', node, [valued('AssignmentExpression', node, [value(target), ...(given ? [value(given)] : [])])])]
  }

  function statement(node: Node): Made[] {
    const { name } = node
    const all = children(node)
    if (blocks.has(name)) return list(all)
    if (loops.test(name) && !(name === 'ForStatement' && language === 'go')) return [loop(node)]
    switch (name) {
      case 'IfStatement': {
        const rest = all.filter(child => child.name !== 'if' && child.name !== ';')
        if (language !== 'go') return [choice(node, bracketed(rest[0]), rest.slice(1))]
        const at = rest.findIndex(child => child.name === 'Block')
        const before = at > 1 ? statement(rest[0]) : []
        return [...before, choice(node, rest[at - 1] ? [test(rest[at - 1])] : [], rest.slice(at), before.length ? rest[at - 1].from : node.from)]
      }
      case 'ForStatement': return [goLoop(node)]
      case 'SwitchStatement': {
        const body = all.find(child => blocks.has(child.name))
        const about = all.filter(child => child !== body && /\w/.test(child.name) && child.name !== 'switch')
        const before = language === 'go' && about.length > 1 ? statement(about[0]) : []
        const subject = about.at(-1)
        return [...before, part(name, node, [...(subject ? language === 'go' ? [test(subject)] : bracketed(subject) : []), ...cases(body)])]
      }
      case 'TypeSwitchStatement':
      case 'SelectStatement': return [part(name, node, cases(all.find(child => blocks.has(child.name))))]
      case 'ReturnStatement': return [language === 'go' ? goReturn(node) : part(name, node, values(node))]
      case 'ThrowStatement': return [part(name, node, values(node))]
      case 'BreakStatement': return [jump(node, 'break')]
      case 'ContinueStatement': return [jump(node, 'continue')]
      case 'GotoStatement':
        if (node.getChild('break')) return [jump(node, 'break')]
        if (node.getChild('continue')) return [jump(node, 'continue')]
        return [part(name, node, inner(node).map(child => part('Label', child)))]
      case 'LabeledStatement': {
        const [label, ...rest] = inner(node)
        const inside = list(rest)
        // A name for a loop changes nothing until something jumps to it.
        return rest[0] && loops.test(rest[0].name) ? inside : [part(name, label ?? node, label ? [part('Label', label)] : []), ...inside]
      }
      case 'TryStatement':
      case 'TryWithResourcesStatement': return [attempt(node)]
      case 'SynchronizedStatement': {
        const body = node.getChild('Block')
        return [part(name, node, [...bracketed(node.getChild('ParenthesizedExpression') ?? undefined), ...(body ? [block([body], body)] : [])])]
      }
      case 'VarDecl': {
        const specs = [...node.getChildren('VarSpec'), ...node.getChildren('SpecList').flatMap(item => item.getChildren('VarSpec'))]
        return (specs.length ? specs : [node]).map(spec => {
          const sign = children(spec).find(child => child.name === '=' || child.name === ':=')
          return declared(spec === node ? node : spec, spec.getChildren('DefName'), sign ? inner(spec).filter(child => child.from >= sign.to) : [])
        })
      }
      case 'ConstDecl':
      case 'TypeDecl':
      case 'ClassDeclaration':
      case 'FunctionStaticDeclaration':
      case 'GlobalDeclaration': return [part('TypeAliasDeclaration', node)]
      case 'LocalVariableDeclaration':
        return node.getChildren('VariableDeclarator').map(item => {
          const at = item.getChild('Definition')
          return declared(node, at ? [at] : [], inner(item).filter(child => at && child.from >= at.to && child.name !== 'AssignOp' && child.name !== 'Dimension'))
        })
      case 'Declaration': {
        const made = node.getChildren('InitDeclarator').map(item => {
          const [target, given] = inner(item)
          let at: Node | null = target
          while (at && at.name.endsWith('Declarator')) at = inner(at)[0] ?? null
          return declared(node, at ? [at] : [], given ? [given] : [])
        })
        return made.length ? made : [part('VariableDeclaration', node)]
      }
      case 'Assignment': {
        const sign = all.find(child => child.name === '=' || child.name === 'UpdateOp')
        const targets = inner(node).filter(child => sign && child.to <= sign.from)
        const given = inner(node).filter(child => sign && child.from >= sign.to)
        if (targets.length !== 1 || sign?.name !== '=') return [part('ExpressionStatement', node, [valued('AssignmentExpression', node,
          targets.length ? [valued('VariableName', { from: targets[0].from, to: targets.at(-1)!.to }), ...(given.length === 1 ? [value(given[0])] : [])] : [])])]
        return assigned(node, targets[0], given[0])
      }
      case 'IncDecStatement': return [part('ExpressionStatement', node, [valued('PostfixExpression', node, values(node).slice(0, 1))])]
      case 'DeferStatement':
      case 'GoStatement': return [part(name, node, values(node))]
      case 'ExprStatement':
      case 'ExplicitConstructorInvocation':
      case 'EchoStatement':
      case 'ExpressionStatement': {
        const [first] = inner(node)
        if (name === 'EchoStatement') return [part(name, node, values(node))]
        if (name === 'ExplicitConstructorInvocation') {
          const callee = node.getChild('super') ?? node.getChild('this')
          return [part('ExpressionStatement', node, callee ? [valued('CallExpression', node, [valued('VariableName', callee)])] : [])]
        }
        if (!first) return []
        if (first.name === 'ThrowExpression') return [part('ThrowStatement', node, values(first))]
        if (language === 'go' && first.name === 'CallExpr' && /^panic\(/.test(text(first))) return [part('ThrowStatement', node, [value(first)])]
        if (first.name === 'AssignmentExpression' && language === 'php') {
          const [target, given] = [first.firstChild, first.lastChild]
          if (target && given && target !== given) return assigned(node, target, given)
        }
        return [part('ExpressionStatement', node, [value(first)])]
      }
    }
    return [part(name, node, values(node))]
  }

  function loop(node: Node): Made {
    const { name } = node
    const all = children(node)
    const closing = all.findIndex(child => child.name === ')')
    const inside = (from: number) => all.slice(from).filter(child => /\w/.test(child.name) && !/^end/.test(child.name))
    const body = (nodes: Node[]) => nodes[0] ? [within(false, () => block([nodes[0]], nodes[0]))] : []
    if (name === 'WhileStatement') return part(name, node, [...bracketed(all[1]), ...body(inside(2))])
    if (name === 'DoStatement') return part(name, node, [...bracketed(node.getChild('ParenthesizedExpression') ?? undefined), ...body(inside(1))])
    if (name === 'ForRangeLoop') {
      const given = all.slice(2, closing).filter(child => /\w/.test(child.name))
      const over = given.at(-1)
      let item: Node | undefined = given.at(-2)
      while (item && item.name.endsWith('Declarator')) item = inner(item)[0]
      return part('ForStatement', node, [part('ForOfSpec', { from: given[0]?.from ?? node.from, to: over?.to ?? node.to },
        [...(item?.name === 'Identifier' ? [part('VariableDefinition', item)] : []), ...(over ? [value(over)] : [])]), ...body(inside(closing + 1))])
    }
    const spec = node.getChild('ForSpec')
    if (name === 'EnhancedForStatement' && spec) {
      const item = spec.getChild('Definition')
      const over = inner(spec).at(-1)
      return part('ForStatement', node, [part('ForOfSpec', spec, [...(item ? [part('VariableDefinition', item)] : []), ...(over ? [value(over)] : [])]),
        ...body(inside(all.findIndex(child => child.name === 'ForSpec') + 1))])
    }
    if (name === 'ForeachStatement' && spec) {
      const [over, ...names] = inner(spec)
      const pair = names.find(item => item.name === 'Pair')
      const item = pair ? inner(pair).at(-1) : names.at(-1)
      for (const each of pair ? inner(pair) : names) seen.add(text(each))
      return part('ForStatement', node, [part('ForOfSpec', spec, [...(item?.name === 'VariableName' ? [part('VariableDefinition', item)] : []), ...(over ? [value(over)] : [])]),
        ...body(inside(all.findIndex(child => child.name === 'ForSpec') + 1))])
    }
    const given = spec ? checked(children(spec), spec.from) : checked(all.slice(2, closing), all[1].to)
    return part('WhileStatement', node, [...(given ? [test(given)] : []), ...body(inside((spec ? all.findIndex(child => child.name === 'ForSpec') : closing) + 1))])
  }

  const before = setup ? [part('FieldInitializerList', setup, inner(setup).map(item => part('PropertyName', item.firstChild ?? item)))] : []
  return part('Block', body, [...before, ...list(children(body))])
}
