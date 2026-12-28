# Brain Reference Credits

Methods and verification checklists in selected `brain/` files were adapted as
engineering planning guidance from these open-source references:

- **Repository:** https://github.com/BaratiLab/mechanical-engineering-skills
- **Author:** Barati Farimani Lab (Carnegie Mellon University)
- **License:** MIT License
- **Adapted Skills:**
  - `machine-element-sizing` -> `brain/roles/analyst.md`
    (https://github.com/BaratiLab/mechanical-engineering-skills/tree/main/skills/machine-element-sizing)
  - `quick-fea` -> `brain/roles/analyst.md`
    (https://github.com/BaratiLab/mechanical-engineering-skills/tree/main/skills/quick-fea)
  - `dfm-review` -> `brain/roles/manufacturing.md`
    (https://github.com/BaratiLab/mechanical-engineering-skills/tree/main/skills/dfm-review)
  - `engineering-calc-report` -> `brain/roles/documenter.md`
    (https://github.com/BaratiLab/mechanical-engineering-skills/tree/main/skills/engineering-calc-report)

- **Reference Persona Compared:** https://github.com/K-Dense-AI/scientific-agents (`mechanical-design-engineer/AGENTS.md`) — adapted concepts for FBD + reaction equilibrium checks before FEA, ~10% hand-calc cross-check, WC/RSS tolerance stack awareness, and DFMEA risk prompting in `brain/lead.md`.

**Note:** Quantitative Phase 2 feasibility equations are executed deterministically in TypeScript via `mathjs` (`src/lib/calcEngine.ts`). This app does not bundle or execute upstream Python scripts, `gmsh`, `scikit-fem`, or external CAD/FEA solvers.

## MIT License Notice

Copyright (c) BaratiLab (verify exact year/holder against upstream `LICENSE`)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
