// Ports refer to a DataType by id, so renaming one updates every port that uses it.
export type TypeKind = 'primitive' | 'enum' | 'struct'
export type StructField = { name: string; typeId: string }
// Optional fields are omitted when empty, so older saves round-trip unchanged; a missing kind means 'primitive'.
export type DataType = { id: string; name: string; kind?: TypeKind; values?: string[]; fields?: StructField[] }
export type TypeShape = { kind: TypeKind; values: readonly string[]; fields: readonly StructField[] }
