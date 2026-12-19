# Taste — Command Code

## Workflow

- Wants a plan/design reviewed and explicitly approved before substantial implementation begins; prefers phased deliverables with a gate rather than immediate code generation. Confidence: 0.85
- Works stage-by-stage: expects one stage completed, reported, and then a full stop to await explicit approval before the next stage begins — never auto-advancing. Confidence: 0.85

## Verification

- Do not assume external integrations, credentials, or API access are available — verify them concretely before relying on or recommending them. Confidence: 0.55
- Never claim a stage or migration is complete without having actually run its acceptance tests; completion reports must cite real executed results (test output, verification scripts), not assertions. Confidence: 0.8
