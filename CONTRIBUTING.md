# Working on Chartview

Open an issue with the version, market, timeframe, minimal steps and expected versus observed behavior. Remove account details and personal watchlists. Discuss proposed changes with the maintainer before submitting a pull request.

## Git in practice

A commit records a snapshot. A branch points to a moving line of work. A tag names one fixed release. The working folder shows just the selected snapshot.

```bat
git log --oneline --decorate
git diff v15 v16 --stat
git diff v16 v16_2 -- indicators.py
git switch -c fix/chart-label
```

Edit a file, inspect your changes and stage only the intended paths. For example, after changing static/app.js run

```bat
python -B -m unittest discover -s tests
git diff
git add static/app.js
git diff --cached
git commit -m "Clarify the chart label"
git push -u origin fix/chart-label
```

Use a branch on your own fork if you lack write access. Open a pull request with a summary, tests and sanitized screenshots for UI changes.

## Revisit a release safely

Use a separate clone so older code cannot modify your working database. Run it with disposable inputs.

```bat
git clone --branch v14 https://github.com/parth4947/chartview-desktop.git ../chartview-review
```

The clone opens at a tag. Run `git switch -c experiment` there to keep edits. To undo a published change on a branch, start from a clean working tree and use `git revert COMMIT_ID` with the ID from git log. This adds an inverse commit and preserves history. It cannot restore local records.

## Maintainer checklist

1. Keep full-history calculations before display slicing. Use real timeframe closes for RSI spread and real daily prices for ADR. Keep RS ranks independent of display filters.
2. Test India and US, cached navigation, focus view and a clean startup. Use synthetic data for regression tests.
3. Review staged files for personal paths, exports, credentials and generated data. Document user-visible changes in CHANGELOG.md.
4. Merge to main. Tag the tested commit once, for example `git tag -a v17 -m "Describe the release"` followed by `git push origin v17`. Never move a published tag.
