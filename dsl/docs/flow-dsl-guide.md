# Writing Flow DSL

This guide is for a language model that writes Flow DSL text. The text is the only source of a diagram: the chart on the screen is drawn from it and updates as the text changes. Nothing in the chart can be dragged or edited, and positions are chosen automatically, so never describe layout.

Every code block marked `flow valid` compiles with no problems; the tests check it. A block marked `flow invalid` shows a mistake and must produce an error.

## How a text is read

- Whitespace and newlines mean nothing. Put statements on separate lines for readability.
- A name (an identifier) is letters, digits and `_`, and does not start with a digit: `Auth`, `user_db`, `Step2`. It is case-sensitive.
- A string is written in double quotes: `"Hello"`. Inside it, `\"` is a quote, `\\` a backslash and `\n` a new line. A string cannot run over a line; for several lines use triple quotes `"""..."""`.
- `// ...` is a comment to the end of the line, and `/* ... */` a comment over several lines.
- Keywords such as `user`, `in` and `note` start a statement. A keyword may still be used as a name after another keyword (`user log`), but avoid it.
- Declare everything at the top level of the text: resources, types, diagrams. Only a component's `inside { ... }` block nests.

## The model in one paragraph

A **resource** is a thing that exists once: a user, a database, an artifact (a file or document), a component, and so on. A **diagram** shows resources as nodes and **links** between them. A resource is declared once and can be shown in several diagrams. A **component** has input and output **ports** and its own diagram, written in its `inside` block, which shows how it works inside.

**A resource appears on the chart only when a diagram mentions it**, in a link, in `use`, in `frame ... contains` or in `on`. A resource that no diagram mentions is still part of the project but is not drawn.

## Resources

```flow valid
user Customer
database Orders
repository Source remote "https://example.com/repo.git"
artifact Invoice : string format "PDF" example "invoice-2024-001.pdf"
input-object Request : string example "{ \"id\": 1 }"
text Legend "Arrows show data flow"
directory Output path "helix/" contains Invoice
library Core contains Billing
component Billing
configuration Settings format "env" preview {
  entry LOG_LEVEL : string = "info" options ["debug", "info", "warn"]
}
diagram Main {
  Customer -> Orders
  use Source
  use Legend
  use Output
  use Core
  use Settings
  use Request
}
```

Form: `KIND identifier "Display name" attributes...`. The display name is optional and defaults to the identifier. An empty display name `""` is allowed for an artifact or input-object, which then shows its type name.

The ten kinds are `user`, `database`, `repository`, `artifact`, `input-object`, `component`, `text`, `configuration`, `directory` and `library`.

Attributes, after the name (any order):

| Attribute | Kinds | Meaning |
|---|---|---|
| `note "text"` | all | A free note, shown as a small icon on the node. |
| `: TypeName` | `artifact`, `input-object` (required) | The one type of the value. |
| `format "text"` | `artifact`, `configuration` | A file format such as `"PDF"`, `"ini"`, `"env"`. |
| `example "text"` | `artifact`, `input-object` | A sample value. |
| `remote "url"` | `repository` | A web link. |
| `path "text"` | `directory` | A path such as `"helix/"`. |
| `contains A, B` | `directory` (artifacts, directories), `library` (components) | The members, by identifier. |
| `preview` | `configuration` | Show the first entries on the node, not just their count. |

Using an attribute on a kind that does not take it is an error.

## Annotations

An annotation records a decision or an open question. The kinds are `decision`, `issue`, `todo`, `change`, `edge-case` and `assumption`. Add `done` to close it. They go on a resource, or in a diagram on a placed resource with `on`.

```flow valid
user Customer
database Users note "One row per account"
component Auth {
  assumption "Passwords are hashed before they reach Auth"
  todo "Add rate limiting" done
}
user Admin issue "No audit trail yet" decision "Admins use SSO" change "Move admins to the new directory"
diagram Main {
  Customer -> Auth
  Auth -> Users
  on Auth edge-case "Locked accounts get no token"
  use Admin
}
```

## Types

A type name used for a port, an entry, a variable or an artifact is created when it is first used, as a plain type. `number`, `string` and `boolean` always exist. Declare a type only to give it values or fields.

```flow valid
type Email
type Role enum { admin, member, viewer }
type Address struct { street: string, zip: number, country: Country }
type Country enum { NL, US }
artifact Profile : Address
component Signup {
  in email : Email
  in role : Role
  in nickname : string?
  in contact : Email | string
  out ok : boolean
}
diagram Main { use Profile
  use Signup }
```

A type expression is one or more names joined by `|` (a union), optionally followed by `?` (the whole value may be missing). A struct field has one plain type: no `|` and no `?`. A struct may not contain itself, directly or through other structs.

## Components

```flow valid
exception InvalidLogin note "Wrong user name or password"
log audit
env DATABASE_URL
configuration AuthSettings format "ini" {
  entry "db.host" : string = "localhost" section "db" note "Where the database runs"
  entry "db.port" : number = "5432" section "db"
}
component Auth "Authentication" {
  in credentials : string validate "non-empty, at most 255 characters"
  in tags : string multiple optional
  out token : string
  throws InvalidLogin
  logs audit
  env DATABASE_URL
  config AuthSettings
  var attempts : number format "int"
  inside {
    box Check "Verify password"
    self.credentials -> Check
    self.DATABASE_URL -> Check
    self.AuthSettings.db.host -> Check
    Check -> self.token "ok"
    Check -> self.InvalidLogin "bad password"
    Check -> self.attempts
    self.attempts -> Check
  }
}
diagram Main { use Auth }
```

Statements in a component block:

- `in name : Type` and `out name : Type`. The type is optional. After the type an input may have `optional` and `multiple`; an input or output may have `validate "rule"`.
- `throws A, B` lists exceptions, `logs A, B` log channels, `env A, B` environment variables. Each name is created when first used.
- `exception Name note "when it is thrown"` declares an exception with a note. Write the note on the `exception` statement at the top level, once; an exception created only by `throws` has no note. `log` and `env` take no note.
- `config Name` lists a configuration resource. Every entry of it becomes a read-only value inside the component, named `Name.key`.
- `var name : Type format "text"` is a local variable. It can be both read and written.
- `note`, and annotations, as for any resource.
- `inside { ... }` is the component's own diagram. Write at most one.

Names must be unique **within a direction**. An input and an output may share a name (`in data`, `out data`), but two inputs may not.

## Configuration entries

```flow valid
configuration Settings format "toml" {
  entry mode : string = "fast" options ["fast", "safe"] note "Run mode"
  entry "server.port" : number = "8080" section "server"
  entry "api.key" defines API_KEY
}
diagram Main { use Settings }
```

`entry key : Type = "default"` then, in any order, `options ["a", "b"]`, `section "name"`, `note "text"` and `defines ENV_VAR`. The key is a name or, when it holds dots or spaces, a string. The default must be one of the options when there are options. `section` needs the format `ini` or `toml`. Defaults are always strings.

## Diagrams

```flow valid
user A
user B
user C
component Pipe { in x out y }
diagram Overview {
  A -> Pipe.x "start"
  Pipe.y -> B
  use C
}
diagram Detail {
  use Pipe as First
  use Pipe as Second
  First.y -> Second.x
}
```

- `diagram Name { ... }` declares a top-level diagram. The first one is the one shown first. With no diagram at all, the chart is empty.
- `use Resource` shows a resource. `use Resource as Alias` shows it again as a second node; refer to that node by its alias.
- A resource that a link, `frame ... contains` or `on` mentions is shown automatically.
- `box name "Label"` and `diamond name "Label"` add a plain shape (a diamond is usually a decision). The label defaults to the name.
- `frame name "Label" contains a, b` draws a rectangle around nodes of the same diagram. A node is in at most one frame; a frame may be inside another.
- `on node kind "text"` annotates a shown resource.

## Links

`source -> target "optional label"`

An end is a node, or a node and a **handle** after a dot.

| Written | Meaning |
|---|---|
| `A -> B` | Link two nodes. If an end is a component, the link is drawn dashed because it names no port. |
| `Auth.token -> Store` | Start at the component's output, exception or log named `token`. |
| `User -> Auth.credentials` | End at the component's input named `credentials`. |
| `self.credentials -> Check` | Inside a component: start at its own input, variable or configuration entry. |
| `Check -> self.token` | Inside a component: end at its own output, exception, log or variable. |

Direction rules:

- Outside a component, a link **starts** at an output, exception or log and **ends** at an input.
- Inside a component, a link starts at an input, an environment variable, a configuration entry (`self.Config.key`) or a variable, and ends at an output, exception, log or variable.
- `self` only works inside `inside { ... }`.
- A node cannot link to itself. A `text` resource and a frame cannot be linked. Only a component has handles.

Inside a component the chart always shows a node for every input and output. Every other handle (exception, log, environment variable, configuration entry, variable) shows only when a link uses it.

A component cannot contain itself, directly or through other components.

## Tests

A resource or component lists the unit tests that cover it, and a diagram can show what one end-to-end test exercises.

```flow valid
component Parser {
  in text : string
  out ast : string
  tests "src/language/Parser.test.ts" {
    "parses the project header",
    "reports a missing brace" note "The error points at the opening brace",
  }
  tests "src/language/AstPrinter.property.test.ts" { "parses printed text back to the same AST" }
}
user Reader
tests Reader "src/Reader.test.ts" { "reads the chart" }
diagram "Text becomes a chart" e2e file "e2e/chart.spec.ts" {
  Reader -> Parser.text "types text"
  Parser.ast -> Reader "chart appears"
}
```

- `tests "path/to/File.test.ts" { "title", "title" note "what it checks" }` goes in the header or block of any resource of any kind. The path is a string. Each title is a string, written once per block; a comma between titles is optional. `note "text"` after a title says what the test checks; it is optional. Give one block per test file; a second block for the same file is an error.
- `tests Name "path/to/File.test.ts" { "title" }` at the top level adds a block to a resource declared anywhere in the project, so a file of generated tests can list them apart from the declarations. The name must be a declared resource, and the one-block-per-file rule counts both places together.
- `diagram "Name" e2e file "e2e/name.spec.ts" { ... }` is an end-to-end test view. The name may be a quoted string. The body is an ordinary diagram body, so list only the resources the test exercises. The chart shows it in the Tests group of the diagram tabs, not in the main tab strip.
- The links of an e2e diagram keep source order and the chart numbers them 1, 2, 3, so write them from the start of the test to its end.
- `file` is required after `e2e`. `tests`, `e2e` and `file` are words only in these places, so they stay usable as names.

```flow invalid
diagram "Opens the chart" e2e { }
```

An e2e diagram needs `file "e2e/name.spec.ts"`.

```flow invalid
user U tests "a.test.ts" { "same", "same" }
```

A title is written once per block.

## Splitting a project into files

A project may be one text or several files, such as `main.flow`, `auth.flow` and `types.flow`. The files share one set of names: whatever one file declares, every other file may use, and the order of the files does not matter. There is no import statement; a file never names another file. A name is still declared once in the whole project, so two files may not both declare `user Customer`.

`project "Name" description "text"` sets the project name. It is optional, goes at the very start of a file, and appears in at most one file of the project.

A good split for a large project puts shared types and catalogs in one file, each large component in a file of its own, and the top-level diagrams in `main.flow`. The three blocks below are the files of one project:

```flow file
project "Shop"
type Credentials struct { user: string, password: string }
exception InvalidLogin
```

```flow file
component Auth "Authentication" {
  in credentials : Credentials
  out token : string
  throws InvalidLogin
}
```

```flow file
user Customer
diagram Main { Customer -> Auth.credentials "submits" }
```

In the app, each file has a tab above the editor: + adds a file, a double click renames one and × deletes one. Import reads one or more chosen files as a new project, replacing the current files, and Export downloads every file.

## Common mistakes

```flow invalid
user Customer
diagram Main { Customer -> Missing }
```

An unknown name. Declare `Missing` as a resource first, or as a `box`.

```flow invalid
component Auth { in credentials  out token }
user U
diagram Main { Auth.token -> U
  U -> Auth.token }
```

`token` is an output, so nothing can end there. Link `U -> Auth.credentials` instead.

```flow invalid
database Orders
diagram Main { Orders.total -> Orders }
```

A database has no ports; only a component does.

```flow invalid
artifact Report
```

An artifact needs a type: `artifact Report : string`.

```flow invalid
component Auth { inside { box b
  b -> self.credentials }
  in credentials }
```

`credentials` is an input, which can only start a link inside its component: write `self.credentials -> b`.

```flow invalid
user A
user A
```

A resource identifier can be declared once.

```flow invalid
configuration C format "env" { entry a section "s" }
```

A section needs the format `ini` or `toml`.

When the text has an error, the chart keeps showing the last text that had none, and the problems list names each error with its line and column. A text with only syntax errors reports those first; name errors appear once they are fixed.

## Checklist

1. Declare every resource, with a type for each artifact and input-object.
2. Put every resource you want to see into a diagram with a link or `use`.
3. Inside a component, link ports with `self.`, in the right direction.
4. Give links a short label when the flow is not obvious.
5. Record choices and open questions as annotations next to what they concern.
6. Do not write positions, sizes or colors: the chart chooses them.

## A complete example

```flow valid
project "Shop checkout" description "From cart to paid order"

type Money struct { amount: number, currency: string }
type Status enum { pending, paid, failed }

exception PaymentDeclined
log audit
env STRIPE_KEY

user Shopper "Shopper"
database Orders "Orders db" note "Source of truth for order state"
repository Backend remote "https://example.com/shop.git"
artifact Receipt "Receipt" : string format "PDF" example "receipt-1001.pdf"
input-object Cart : Money example "{ \"amount\": 40, \"currency\": \"EUR\" }"
text Hint "Arrows show data flow"
directory Exports path "exports/" contains Receipt

configuration PaymentSettings format "ini" preview {
  entry endpoint : string = "https://pay.example.com" section "api" note "Payment provider"
  entry retries : number = "3" section "api" defines STRIPE_KEY
}

component Payment "Payment service" {
  in cart : Money validate "amount above zero"
  in coupon : string optional
  out status : Status
  throws PaymentDeclined
  logs audit
  env STRIPE_KEY
  config PaymentSettings
  var attempts : number format "int"
  decision "Charge once, retry the provider up to three times"
  inside {
    box Charge "Charge the card"
    diamond Ok "Accepted?"
    frame Provider "Provider call" contains Charge
    self.cart -> Charge
    self.PaymentSettings.endpoint -> Charge
    self.STRIPE_KEY -> Charge
    Charge -> Ok
    Ok -> self.status "yes"
    Ok -> self.PaymentDeclined "no"
    Ok -> self.audit
    Charge -> self.attempts
  }
}

component Checkout "Checkout" {
  in cart : Money
  out receipt : string
  inside {
    use Payment
    self.cart -> Payment.cart
  }
}

diagram Main {
  Shopper -> Checkout.cart "places order"
  Checkout.receipt -> Receipt
  Checkout -> Orders "saves"
  use Cart
  use Hint
  use Exports
  use Backend
  on Orders todo "Add an index on status"
  box Fraud "Fraud check"
  diamond Review "Manual review?"
  frame Store "Storage" contains Orders, Receipt
  Fraud -> Review
}

diagram Overview {
  use Payment as Gateway
  use Payment as Fallback
  Gateway.status -> Fallback.coupon
}
```
