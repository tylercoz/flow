// Cheap local type knowledge for `x.method()` calls: what the receiver `x` is, read from the same function.
// Syntax only. No inference: a name bound twice with different guesses is unknown.
import type { Node } from 'web-tree-sitter'

/** What a method call's receiver is, as far as the function body says. Absent: unknown. */
export type Recv =
  | { readonly k: 'self' }
  /** A type path. `ctor` set: the value came from `Path::ctor(..)`, so the type is that call's return type. `tried`: it ended in `?`. */
  | { readonly k: 'type'; readonly path: readonly string[]; readonly ctor?: string; readonly tried?: boolean }
  | { readonly k: 'field'; readonly base: Recv; readonly name: string }
  /** `base.name(..)`: the type is what that method returns. */
  | { readonly k: 'call'; readonly base: Recv; readonly name: string; readonly tried?: boolean }
  /** `f(..)`: the type is what that function returns. */
  | { readonly k: 'fcall'; readonly path: readonly string[]; readonly tried?: boolean }
  /** An impl Trait or dyn Trait value: the call is a trait method. */
  | { readonly k: 'dyn' }

/** Names that mean a std or trait method on most types. Without a known receiver they are not linked by name. */
export const COMMON_METHODS: ReadonlySet<string> = new Set(
  `fmt clone clone_from to_owned to_string to_vec to_str to_string_lossy into from try_from try_into as_ref as_mut as_str as_bytes as_slice as_ptr as_mut_slice
  borrow borrow_mut deref deref_mut eq ne cmp partial_cmp lt le gt ge max min hash hasher default drop new build finish
  len is_empty iter iter_mut into_iter next next_back peek nth last first count rev skip take step_by chain zip enumerate map filter fold collect sum product
  flat_map filter_map for_each any all find position cloned copied by_ref take_while skip_while
  push push_str pop insert remove get get_mut get_or_insert_with contains contains_key entry or_insert or_insert_with or_default keys values values_mut
  extend extend_from_slice append clear truncate reserve capacity resize swap sort sort_by sort_by_key dedup retain drain split_off split join concat
  unwrap expect unwrap_or unwrap_or_else unwrap_or_default ok err ok_or ok_or_else map_err and_then or_else is_some is_none is_ok is_err as_deref
  lock read write flush close send recv try_recv poll poll_next poll_ready poll_read poll_write poll_flush poll_shutdown poll_close
  size_hint start_send source description cause provide type_id downcast downcast_ref
  trim starts_with ends_with find replace lines chars bytes parse to_lowercase to_uppercase
  add sub mul div neg not rem index index_mut
  set update with run call visit serialize deserialize write_str write_char write_fmt read_exact read_to_end
  unwrap_err expect_err take_while load store swap_remove wrapping_add checked_add saturating_sub
  fetch_add fetch_sub fetch_or fetch_and compare_exchange as_raw_fd as_fd as_raw_handle as_raw_socket into_inner into_raw get_ref local_addr peer_addr
  shutdown connect accept bind kill wait park unpark park_timeout wake wake_by_ref downgrade upgrade try_send try_lock is_closed
  remaining chunk advance chunks_vectored put put_slice is_write_vectored poll_fill_buf consume`.split(/\s+/).filter(Boolean),
)

/** Std methods that return the T of a Result<T, _> or Option<T>. */
const UNWRAPS = new Set(['unwrap', 'expect', 'unwrap_or_default'])
const WRAPPERS = new Set(['Box', 'Rc', 'Arc']) // auto-deref: `b.m()` finds `m` on the inside type

/** Std and prelude type names: a path that names one of these and no item of the crate is a type from outside. */
export const STD_TYPES: ReadonlySet<string> = new Set(
  `String str Vec Option Result HashMap HashSet BTreeMap BTreeSet VecDeque BinaryHeap Cow Cell RefCell Mutex RwLock Duration Instant PathBuf Path OsString OsStr
  File Formatter Error Ordering PhantomData Pin Poll Layout NonNull Weak u8 u16 u32 u64 u128 usize i8 i16 i32 i64 i128 isize f32 f64 bool char`.split(/\s+/).filter(Boolean),
)

/** `&'a mut Box<Foo<T>>` gives ['Foo']. Slices, arrays and tuples give ['[]'] (outside the crate). `dyn`, `impl` and `fn` types: null. */
export function typePathOf(text: string): string[] | null {
  let t = text.trim()
  for (;;) {
    const m = /^(?:&\s*(?:'\w+\s+)?(?:mut\s+)?|\*(?:const|mut)\s+)/.exec(t)
    if (!m) break
    t = t.slice(m[0].length)
  }
  if (/^(?:dyn|impl|fn|unsafe|extern|for|_)\b/.test(t) || t === '!') return null
  if (t.startsWith('[') || t.startsWith('(')) return ['[]']
  const head = /^([A-Za-z_]\w*(?:\s*::\s*[A-Za-z_]\w*)*)\s*(<)?/.exec(t)
  if (!head) return null
  const path = head[1].split(/\s*::\s*/)
  if (head[2] && WRAPPERS.has(path[path.length - 1])) {
    const inner = t.slice(head[0].length).replace(/>\s*$/, '')
    return typePathOf(inner.split(',')[0]) // the first argument is the inner type
  }
  return path
}

/** What a written type says about a value. */
function typeGuess(text: string): Recv | null {
  const path = typePathOf(text)
  if (path) return { k: 'type', path }
  return /^(?:&\s*(?:'\w+\s+)?(?:mut\s+)?)*(?:Box\s*<\s*)?(?:dyn|impl)\b/.test(text.trim()) ? { k: 'dyn' } : null
}

/** The type a value expression has, when its shape says: `Foo { .. }`, `Foo::new(..)`, `&x`, a string or number literal. */
function initGuess(e: Node, b: Bindings, tried = false): Recv | null {
  switch (e.type) {
    case 'struct_expression': {
      const p = typePathOf(e.childForFieldName('name')?.text ?? '')
      return p ? { k: 'type', path: p } : null
    }
    case 'call_expression': {
      const f = e.childForFieldName('function')
      if (f?.type === 'field_expression') {
        const base = receiverOf(f.childForFieldName('value'), b)
        const name = f.childForFieldName('field')?.text
        // x.unwrap() and x.expect(..) read like x?: the value inside the Result or Option.
        const inner = f.childForFieldName('value')
        if (name && inner && UNWRAPS.has(name) && /^(?:call|await)_expression$/.test(inner.type)) return initGuess(inner, b, true)
        return base && name ? { k: 'call', base, name, ...(tried ? { tried } : {}) } : null
      }
      if (f?.type !== 'scoped_identifier' && f?.type !== 'identifier') return null
      const segs = f.text.split('::').map((s) => s.trim())
      // `Arc::new(x)` holds an x, and method calls on it reach x (auto-deref).
      const arg = e.childForFieldName('arguments')?.namedChildren[0]
      if (segs.length === 2 && WRAPPERS.has(segs[0]) && segs[1] === 'new') return arg ? initGuess(arg, b) : null
      if (segs.length < 2) return { k: 'fcall', path: segs, ...(tried ? { tried } : {}) }
      return { k: 'type', path: segs.slice(0, -1), ctor: segs[segs.length - 1], ...(tried ? { tried } : {}) }
    }
    case 'await_expression': // `f().await` has the type `f` is declared to return (an async fn signature holds the output type)
      return e.namedChildren[0] ? initGuess(e.namedChildren[0], b, tried) : null
    case 'try_expression':
      return e.namedChildren[0] ? initGuess(e.namedChildren[0], b, true) : null
    case 'reference_expression':
    case 'parenthesized_expression': {
      const v = e.childForFieldName('value') ?? e.namedChildren[e.namedChildren.length - 1]
      return v ? initGuess(v, b) : null
    }
    case 'string_literal':
    case 'raw_string_literal':
    case 'integer_literal':
    case 'float_literal':
    case 'boolean_literal':
    case 'char_literal':
      return { k: 'type', path: ['str'] }
    case 'macro_invocation': {
      const m = e.childForFieldName('macro')?.text
      return m === 'vec' || m === 'format' ? { k: 'type', path: ['Vec'] } : null
    }
    default:
      return null
  }
}

/** `mut x` is a `mut_pattern` around the identifier. */
function unmut(pat: Node | null): Node | null {
  return pat?.type === 'mut_pattern' ? (pat.namedChildren.find((c) => c.type === 'identifier') ?? pat) : pat
}

/** Every name bound in one function: its guess, or null when the binding is not a plain typed one. */
export class Bindings {
  // A guess may depend on other names (`let y = x.m()`), so it is a thunk until looked up.
  private readonly byName = new Map<string, (Recv | null | (() => Recv | null))[]>()
  private busy = new Set<string>()

  constructor(fn: Node) {
    for (const p of fn.childForFieldName('parameters')?.namedChildren ?? []) if (p.type === 'parameter') this.param(p)
    const body = fn.childForFieldName('body')
    if (body) this.walk(body)
  }

  private bind(name: string, guess: Recv | null | (() => Recv | null)): void {
    this.byName.set(name, [...(this.byName.get(name) ?? []), guess])
  }

  private param(p: Node): void {
    const pat = unmut(p.childForFieldName('pattern'))
    const t = p.childForFieldName('type')
    if (pat?.type === 'identifier') {
      this.bind(pat.text, t ? typeGuess(t.text) : null)
    } else if (pat) this.unknown(pat)
  }

  private unknown(pattern: Node): void {
    const stack = [pattern]
    for (let n = stack.pop(); n; n = stack.pop()) {
      if (n.type === 'identifier' || n.type === 'shorthand_field_identifier') this.bind(n.text, null)
      stack.push(...n.namedChildren)
    }
  }

  private walk(n: Node): void {
    switch (n.type) {
      case 'let_declaration': {
        const pat = unmut(n.childForFieldName('pattern'))
        const t = n.childForFieldName('type')
        const v = n.childForFieldName('value')
        if (pat?.type === 'identifier') {
          this.bind(pat.text, t ? typeGuess(t.text) : v ? () => initGuess(v, this) : null)
        } else if (pat) this.unknown(pat)
        break
      }
      case 'for_expression':
      case 'let_condition':
      case 'match_arm': {
        const pat = n.childForFieldName('pattern')
        if (pat) this.unknown(pat)
        break
      }
      case 'closure_parameters':
        for (const c of n.namedChildren) {
          if (c.type === 'parameter') this.param(c)
          else this.unknown(c)
        }
        break
    }
    for (const c of n.namedChildren) this.walk(c)
  }

  /** The one guess every binding of `name` agrees on, else null. */
  lookup(name: string): Recv | null {
    const all = this.byName.get(name)
    if (!all || this.busy.has(name)) return null // a name that depends on itself is unknown
    this.busy.add(name)
    try {
      const guesses = all.map((g) => (typeof g === 'function' ? g() : g))
      if (guesses.some((g) => g === null)) return null
      const first = JSON.stringify(guesses[0])
      return guesses.every((g) => JSON.stringify(g) === first) ? guesses[0] : null
    } finally {
      this.busy.delete(name)
    }
  }
}

/** The receiver of `value.method(..)`, or null when the body does not say. */
export function receiverOf(value: Node | null, b: Bindings): Recv | null {
  if (!value) return null
  switch (value.type) {
    case 'self':
      return { k: 'self' }
    case 'identifier':
      return b.lookup(value.text)
    case 'field_expression': {
      const base = receiverOf(value.childForFieldName('value'), b)
      const name = value.childForFieldName('field')?.text
      return base && name ? { k: 'field', base, name } : null
    }
    case 'parenthesized_expression':
    case 'reference_expression':
      return receiverOf(value.childForFieldName('value') ?? value.namedChildren[value.namedChildren.length - 1] ?? null, b)
    case 'unary_expression': // `*self`
      return receiverOf(value.namedChildren[0] ?? null, b)
    default:
      return initGuess(value, b)
  }
}
