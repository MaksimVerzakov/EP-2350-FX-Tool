---
name: review-ticket
description: Review the PR for a Linear ticket against its acceptance criteria, with fresh context. Use for "review FX-12", "review the ticket's PR", or when work-ticket asks for a review. Reports findings; does not change code or merge.
---

# Review a ticket's PR

Answer two questions: does the PR do what the ticket asked, and is it safe to merge? Judge the diff, not the author's summary. If you wrote this code earlier in the same conversation, stop and ask for a new session.

**Input:** an FX ticket ID or a PR number in this repo. Tickets from other teams belong to other projects; stop and say so.

## Steps

1. **Read the ticket**: description, acceptance criteria, out of scope, comments.
2. **Read the PR**: `gh pr view <n>`, `gh pr diff <n>`, `gh pr checks <n>`. Find it through the ticket's linked PRs, or `gh pr list --search "<ID>"`.
3. **Check each criterion.** Find the code and the test that prove it. Mark it Met, Not met or Not verified. A claim in the PR description is not proof.
4. **Check the scope.** Flag changes that no criterion asks for, and anything listed as out of scope.
5. **Look for bugs** with `/code-review medium <n>`.
6. **Check the repo rules** that apply:
   - UI: DESIGN.md, and Before/After screenshots in the PR
   - Tests: TESTING.md
   - Worker, API, auth, D1, headers, config parsing, Web Serial: SECURITY.md and the STRIDE section
   - Migrations and secrets are listed as deployment steps
   - The title starts with a conventional commit type and ends with the ticket ID
   - Nothing private from the ticket appears in the PR
7. **Confirm each finding** in the code before reporting it. Drop the ones you cannot support.

## Report

Post one comment on the PR. Later rounds get a new comment that says what was fixed.

```markdown
## Ticket review: FX-12

**Verdict:** Ready to merge | Changes needed

| Acceptance criterion | Result | Evidence |
|---|---|---|

**Blocking**
- `file:line` - problem, and what happens because of it

**Optional**
- ...

**Not verified:** what you could not check, and why
```

Blocking means an unmet criterion, a bug a user would hit, a security problem, a failing check or a broken repo rule. Everything else is optional.

The PR is public. For an exploitable security problem that is already live, put the details in the Linear ticket and only say "see ticket" on the PR.

Then return the verdict and the blocking findings to whoever asked. Do not edit code, approve the PR, merge it or move the ticket.
