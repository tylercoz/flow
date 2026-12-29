type DomainErrorCode =
  | 'SELF_LINK'
  | 'NOT_IN_DIAGRAM'
  | 'INVALID_PORT'
  | 'TYPE_IN_USE'
  | 'MISSING_RESOURCE'
  | 'INVALID_RESOURCE'
  | 'TYPE_REQUIRED'
  | 'NO_TYPES'
  | 'UNKNOWN_TYPE'
  | 'REFERENCE_CYCLE'
  | 'NOT_A_COMPONENT'
  | 'MISSING_DIAGRAM'
  | 'LAST_DIAGRAM'
  | 'READ_ONLY'
  | 'TYPE_CYCLE'
  | 'INVALID_CONFIG_ENTRY'
  | 'MISSING_TARGET'
  | 'MISSING_ANNOTATION'
  | 'INVALID_MEMBER'
  | 'MEMBER_CYCLE'
  | 'NOT_TRANSFORMABLE'

export class DomainError extends Error {
  readonly code: DomainErrorCode

  constructor(code: DomainErrorCode, message: string) {
    super(message)
    this.name = 'DomainError'
    this.code = code
  }
}
