# Branch protection

These JSON files describe the intended GitHub rules. Committing them does not enable protection. Check the [live rulesets](https://github.com/dharangutti/dharangutti-profile/settings/rules) before creating or updating rules.

## Enable protection

Use a GitHub CLI login with repository administration access. Run these commands from the repository root. If either ruleset already exists, review it in Settings instead of creating a duplicate.

1. Check for existing rulesets and freeze the backup branches. The case-sensitive pattern allows new `BackUp-*` snapshots and blocks subsequent updates, force pushes and deletion.

   ```sh
   gh api repos/dharangutti/dharangutti-profile/rulesets
   gh api --method POST repos/dharangutti/dharangutti-profile/rulesets --input .github/rulesets/backup-snapshots.json
   ```

2. Confirm **Site tests** and **Pages build check** both passed on the current Site validation PR and the workflow is available on `main` before making the checks mandatory. The separate Pages deployment runs after merge.

   ```sh
   gh api --method POST repos/dharangutti/dharangutti-profile/rulesets --input .github/rulesets/production.json
   ```

3. Verify the effective branch rules. Repeat the second command for each backup branch.

   ```sh
   gh api repos/dharangutti/dharangutti-profile/rules/branches/main
   gh api repos/dharangutti/dharangutti-profile/rules/branches/BackUp-26-Dec-2026
   ```

On `main`, expect a PR requirement, resolved conversations, both up-to-date checks from GitHub Actions, and blocks on force pushes and deletion. No additional reviewer is required. Both rulesets have empty bypass lists. Keep the check names stable when changing the workflow. For a rename, run both names successfully before switching the required check.

The calendar workflow is disabled for inactivity. Convert its direct push into a PR before re-enabling it.

## Recover a file from a snapshot

Start with a clean working tree. Choose the backup and paths to restore. For example, to recover the calendar feed from the December 26 snapshot, run

```sh
git fetch origin
git switch --no-track -c recovery/calendar origin/main
git restore --source=origin/BackUp-26-Dec-2026 -- data/events.json
git diff -- data/events.json
```

Review the diff, commit the selected changes and push the recovery branch. Open a PR against `main` and wait for both checks. This preserves the snapshot and the history of the live branch.
