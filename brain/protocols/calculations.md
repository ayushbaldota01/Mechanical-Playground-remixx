# Protocol: Calculations & Physical Sanity (`calculations`)

1. **No LLM arithmetic.** Never compute final numeric answers, margins, unit conversions, or pass/fail verdicts in prose. All calculations execute deterministically in code (`mathjs`).
2. **Formula hygiene.** Use explicit `*` for multiplication, `^` for powers, simple ASCII symbols (`m`, `cp`, `dT`, `t`, `P`, `F`, `A`, `L`, `rho`, `Q`, `eta`), and explicit units (`W`, `N`, `kg`, `m`, `mm`, `s`, `K`, `Pa`, `MPa`, `L/min`, `J/(kg*K)`, `W/(m*K)`). Use `K` for temperature differences (`dT`) to avoid offset ambiguity.
3. **Engineering sanity checklist.**
   - Never assume steady-state for cold-start or intermittent loads (check transient thermal mass `m * cp * dT / t`).
   - Separate primary energy flow from parasitic losses (conduction, convection, friction, pressure drop, voltage drop).
   - State regime and failure limits (laminar vs. turbulent, yielding vs. buckling, static vs. fatigue, boiling/flash/pour/Tg limits).
   - Use `[Verified nominal reference properties]` rather than inventing material/fluid constants, and always remind the user to confirm exact alloy/grade/lot datasheets before final design.
4. **Phase 2 / FEA rigor gates.** Before trusting FEA, require a free-body diagram (FBD) and reaction equilibrium check; cross-check simplified FEA within ~10% of hand calculations and require mesh convergence before trusting peak stresses or frequencies. Flag tolerance stack-up (WC/RSS) and DFMEA risks early when moving toward geometry.
5. **Failure & blocking rule.**
   - If any input is `unknown`, leave value `""` so code marks the calculation `blocked` (never disguise unknowns as `assumed`).
   - Never issue `GO` on failed (`checkStatus: "fail"`), `blocked`, or `error` calculations.
   - When a feasibility check fails, **change the concept — do not relax the target**. After 3 failed concept attempts, stop and ask the user.
