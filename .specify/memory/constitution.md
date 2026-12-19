# Dugout Constitution

## Core Principles

### I. Credit the right player
Scoring changes must specify who receives credit, what happens to runners and how the play affects the score. The lineup, live scoring view, log and statistics must agree. A later substitution must preserve earlier credits.

### II. Preserve game history
A saved game must produce the same score, bases, outs and batting order when reopened. Changes to saved data must explain compatibility with existing games. Undo must restore the state described by each scoring spec.

### III. Keep scoring available offline
Once the app has loaded and cached its assets, scoring and reviewing local games must work without connectivity or an account. Any future sharing must be opt-in.

### IV. Test what the scorer does
For a scoring fix, reproduce the failure, add a regression test against the production behavior and verify the corrected result. When the defect crosses screens, include a user interaction test. Duplicating the scoring decision inside a test helper can hide the original defect.

### V. Work on one spec at a time
Keep future features in the roadmap until the active spec is completed or explicitly deferred. Keep routine maintenance separate so changes to scoring behavior are easy to review.

## Delivery

Use the release policy in README.md. Spec numbers identify work independently of app versions. Record user-visible changes in the changelog and explain any saved-game migration.

## Review

Each plan must identify applicable principles and how they will be verified. Before merging, run `npm run check` and the feature's acceptance checks. Record any gaps in the review.

## Governance

Review amendments alongside their rationale and impact on active work. Version the constitution separately from the app. Increment the major for incompatible rules, minor for added principles and patch for clarifications. Reviewers must check compliance or document an agreed exception.

**Version**: 1.0.0 | **Ratified**: 2026-12-18 | **Last Amended**: 2026-12-18
