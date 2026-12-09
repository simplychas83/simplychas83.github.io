# Chastity Keniston — CS 499 ePortfolio

Read the portfolio at https://simplychas83.github.io/.

The home page presents the professional self-assessment first. Separate views present the original Travlr Getaways application, the three enhancements and their full milestone narratives, the code-review video, outcome evidence, and downloads.

## Artifact versions

- `artifacts/original/travlr` — preserved original CS 465 application.
- `artifacts/software-design/travlr` — role-based authorization, validation, and software structure.
- `artifacts/algorithms/travlr` — preceding work plus trip filtering and a bounded min-heap recommendation feature.
- `artifacts/databases/travlr` — final cumulative application with reservations, capacity, and availability reporting.

Each application folder has its own README and source. `downloads/` provides the original and enhanced source ZIPs, all three submitted narrative Word files, and the professional self-assessment. The final technical archive contains the original and final enhanced code. [Publication status](portfolio-docs/PUBLICATION_STATUS.md) distinguishes preserved milestone-time documentation from final completion status.

## Code review

[Chastity Keniston | CS 499 Travlr Getaways Code Review](https://youtu.be/ArQaaJmO2CA) explains the original application and approved enhancement plan before implementation. The portfolio provides a click-to-load player and direct video link.

## Static site

The root `index.html` and `assets/` contain a prebuilt React/Vite frontend. Hash navigation works with GitHub Pages branch deployment from `main` at `/(root)`. `.nojekyll` identifies the output as a prebuilt static site. No Node server or database runs on GitHub Pages. Application source is supplied for review and local use, not as a hosted booking service.

The submitted source code and Word narratives are preserved. Git normalizes some text-file line endings when committing the source, without changing its code content. The public software-design snapshot omits five generated machine-specific verification logs. The Word downloads and final technical archive retain their submitted bytes.
