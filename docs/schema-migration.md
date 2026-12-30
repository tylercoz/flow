# Changing the saved shape

The workspace is saved as a `WorkspaceSnapshot` (`editor/src/domain/WorkspaceSnapshot.ts`) in `localStorage` and in project files. Old saves must keep loading in `editor/`. This does not apply to `dsl/` for now. Reject only data that is corrupt, not data that is old.

Current version: `SCHEMA_VERSION = 18`. Versions 16 and 17 still load. 15 and lower do not.

## Pick the kind of change

| Change | What to do |
| --- | --- |
| New optional field | Read it with a default: a missing field loads as empty (`[]`, `{}`, `null`, or the type's empty value). No migration step. |
| Renamed or restructured field | Bump `SCHEMA_VERSION` and add a step to `migrateSnapshot`. |
| Dropped support for old versions | Only with the user's say-so. The app then shows "Saved data could not be read" and leaves the old data alone. |

Version 18 is the model: `typeId` became the list `typeIds` (a migration step), and its new optional fields needed none.

## Steps for a version bump

1. Raise `SCHEMA_VERSION` in `editor/src/domain/WorkspaceSnapshot.ts`. Keep `dsl/src/domain/WorkspaceSnapshot.ts` equal, since the DSL app builds snapshots from the same model. The DSL app stores text, not snapshots, so it needs no migration.
2. In `editor/src/persistence/SnapshotMigrator.ts`, add the old version to the accepted list in `migrateSnapshot` and write one function for the step. It mutates the raw parsed object. Leave malformed shapes alone; the parsers in `WorkspaceSerializer.ts` reject them.
3. Read new fields in `WorkspaceSerializer.ts` and `WorkspaceSnapshotMapper.ts` with a default for "absent".
4. Update the tests that name the version:
   - `editor/src/persistence/SnapshotMigrator.test.ts`: add a hand-written old snapshot and expect the new data.
   - `editor/src/persistence/olderSaves.property.test.ts`: extend `toLegacy` so a generated workspace is rewritten into the old shape, and add the version to `fc.constantFrom`.
   - `editor/src/persistence/corruptSnapshots.property.test.ts`: the list of accepted versions.
   - `editor/src/persistence/roundTrip.property.test.ts`, `LocalStorageRepository.test.ts`, `ProjectImporter.test.ts`: the current version number.
   - `editor/src/persistence/ProjectFiles.test.ts`: the "unsupported version" case must still be a version you reject.
5. Update the docs:
   - `docs/clear-saved-data.md`: the current version, which versions load, what changed.
   - `docs/diagrams/snapshot-v18.mmd`: rename to the new version, update the shape, and fix the index in `docs/diagrams/README.md`.
   - The spec's `design.md` and `requirements.md` (they must agree with `tasks.md`).
6. Run `npm run build`, `npm test`, `npm run lint` from `editor/`, and the same three from `dsl/`.

## Check by hand

Save a project in the old build, load it in the new one, and confirm nothing is lost. To reset saved data between tries, use the console commands in `docs/clear-saved-data.md`.
