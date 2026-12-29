# Product Overview

## Purpose

Flow is a browser-based, local-first app for diagramming software. Every component contains its own diagram of components, to any depth. The user decides what a component represents; no diagramming standard is followed. Data stays in the browser (`localStorage` and project files); there is no backend.

## Target Users

- People who diagram software by hand on the canvas.
- LLMs that author diagrams as text in the DSL app, with a person reading the chart.

## Current focus

Only the DSL app (`dsl/`) is under development. The canvas editor (`editor/src/`) is paused and will be picked up later.

## Key Features

- Canvas editor (`editor/src/`): build nested diagrams by hand.
- DSL app (`dsl/`): write a text language, mostly by LLM, and see the diagram update live. The chart is read-only and laid out automatically.
- Shared model: a component is one kind of Resource beside database, artifact, user and input-object. Many Placements can point at one Resource.

Glossary and requirements: `.kiro/specs/flow/requirements.md`. Specs for later features are listed in `.kiro/specs/README.md`.
