# vod-forge
Programmatic video editor built with Remotion &amp; TypeScript. Automatically removes silences, extracts highlights, applies dynamic camera zooms, auto-ducking audio, and word-level captions from raw gameplay or multi-track recordings.

## AI-assisted development (Superpowers)

This repository uses [Superpowers](https://github.com/obra/superpowers), an agentic
skills framework that drives a brainstorm → plan → test-first → review workflow.
It is declared for the OpenCode runtime in [`opencode.json`](opencode.json) and is
tooling only: it adds no application dependencies.

- The config pins plugin `v7.0.2`. OpenCode installs it automatically and registers
  its skills for sessions started in this repository.
- Skills trigger on their own (for example `brainstorming`, `writing-plans`,
  `test-driven-development`, `systematic-debugging` and
  `verification-before-completion`); an agent can also list them with its skill tool.
- To update, bump the tag in `opencode.json`.
- Other harnesses (Claude Code, Codex, Cursor, …) install Superpowers separately;
  see the [upstream installation guide](https://github.com/obra/superpowers#installation).
