// Loaded on a first visit and by New project. It touches most of the language, so it also serves as a smoke test.
export const STARTER = `project "Login service"
description "Edit this text and the chart updates"

type Role enum { admin, member }

user Customer "Customer"
database Users "Users db" note "One row per account"
artifact Session "Session token" : string format "JWT"

configuration AuthSettings format "ini" {
  entry "db.host" : string = "localhost" section "db"
  entry "db.port" : number = "5432" section "db"
}

component Auth "Authentication" {
  in  credentials : string
  in  role : Role optional
  out token : string
  throws InvalidLogin
  logs audit
  config AuthSettings
  assumption "Passwords are hashed before they get here"
  inside {
    box Check "Verify password"
    diamond Valid "Valid?"
    self.credentials -> Check
    self.AuthSettings.db.host -> Check
    Check -> Valid
    Valid -> self.token "yes"
    Valid -> self.InvalidLogin "no"
  }
}

diagram Main {
  Customer -> Auth.credentials "submits"
  Auth.token -> Session
  Auth -> Users
}
`
