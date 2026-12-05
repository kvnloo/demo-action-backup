# tday.com demo video GitHub Action

Record a narrated demo video of every merged pull request, automatically.

When a pull request is merged, this action asks [tday.com](https://tday.com) to record a demo of it. tday.com
for Mac starts your own coding agent (Claude Code, Codex, or one you set up) on your Mac, in your copy of the
repo. The agent reads the merged change with `git diff` (its first-parent diff), starts a separate copy of your app, records the
change in use, and uploads the take. tday.com adds the voiceover, cursor, camera moves and captions, and the
video lands in tday.com Studio, ready to share or embed in your docs.

Optionally, the action comments on the pull request with a link, and waits for the video to report its link
there too.

## What you need

- A [tday.com](https://tday.com) account with a brand for your product.
- [tday.com for Mac](https://tday.com/download/mac), signed in, on a Mac that can run your app, with:
  - **Demos from anywhere** turned on (On this Mac: "Let tday.com start demos on this Mac"),
  - your copy of the repo added (Add a repo),
  - Claude Code or Codex installed and signed in.
  - Optional but recommended: "Pull the latest code before each demo", so the Mac's checkout has the
    merged change. Without it, the agent records nothing when the merge commit is not checked out, and says so.
- A tday.com GitHub Action key: in tday.com, **Settings > Integrations > GitHub Action > Create key**. Save it in
  your repo as an Actions secret named `TDAY_API_KEY` (Settings > Secrets and variables > Actions).

The recording runs on your Mac with your own agent subscription. The Mac has to be awake with tday.com for Mac
open: a request waits up to 30 minutes for it to pick it up.

## Usage

Save this as `.github/workflows/tday-demo.yml`:

```yaml
name: Demo video
on:
  pull_request:
    types: [closed]

jobs:
  demo:
    if: github.event.pull_request.merged == true
    runs-on: ubuntu-latest
    permissions:
      pull-requests: write
    steps:
      - uses: tday-com/demo-action@v1
        with:
          api-key: ${{ secrets.TDAY_API_KEY }}
```

Wait for the video and post its link on the pull request:

```yaml
      - uses: tday-com/demo-action@v1
        with:
          api-key: ${{ secrets.TDAY_API_KEY }}
          agent: codex
          wait: true
          wait-minutes: 60
```

Only some pull requests, for example those with a `demo` label:

```yaml
    if: github.event.pull_request.merged == true && contains(github.event.pull_request.labels.*.name, 'demo')
```

### Pull requests from forks

On `pull_request`, GitHub gives a workflow no secrets for a pull request from a fork, so the key is empty and
the action only warns. To cover merged fork pull requests too, run the same workflow on `pull_request_target`,
which runs in your repository's context with its secrets:

```yaml
name: Demo video
on:
  pull_request_target:
    types: [closed]

jobs:
  demo:
    if: github.event.pull_request.merged == true
    runs-on: ubuntu-latest
    permissions:
      pull-requests: write
    steps:
      # No actions/checkout here. Never check out the pull request's code in a
      # pull_request_target workflow: it would run with your secrets.
      - uses: tday-com/demo-action@v1
        with:
          api-key: ${{ secrets.TDAY_API_KEY }}
```

**Never add `actions/checkout` of the pull request's head (or any step that runs its code) to a
`pull_request_target` workflow.** This action needs no checkout: it only sends the pull request's number,
merge commit, title and description to tday.com, and your Mac reads the merged code from your own repo.

## Inputs

| Input | Default | What it does |
| --- | --- | --- |
| `api-key` | (required) | Your tday.com GitHub Action key, from a secret. When it is empty (a fork's pull request), the action warns and skips. |
| `agent` | first agent the Mac found | `claude`, `codex` or `custom` (the agent you set up in tday.com for Mac). |
| `device` | your ready Mac with this repo | A Mac by its name or id, when you have several. |
| `brand-id` | the brand the repo is connected to | The tday.com brand, when the repo is not connected to exactly one brand. |
| `wait` | `false` | Keep the job running until the demo is done, then report the video link. |
| `wait-minutes` | `45` | How long to wait when `wait` is on. |
| `comment` | `true` | Comment on the pull request with the run's link, and the video link once ready. Needs `pull-requests: write`. |
| `fail-on-error` | `false` | Fail the job when no demo can be asked for or the recording fails. By default it warns. |
| `github-token` | `${{ github.token }}` | The token used for the comment. |
| `base-url` | `https://tday.com` | The tday.com address. |

## Outputs

| Output | What it is |
| --- | --- |
| `run-id` | The demo request's id. |
| `run-url` | The run's live page on tday.com: its status and the agent's terminal (for the account that owns the Mac). |
| `status` | `queued`, `running`, `succeeded`, `failed` or `cancelled`; `skipped` when the pull request was closed without merging; `error` when no demo could be asked for. |
| `existing` | `true` when this pull request's demo at this merge commit was already asked for (a re-run never records twice). |
| `studio-url` | The demo in tday.com Studio, once uploaded. |
| `share-url` | The demo's public share link, when it has one. |
| `video-url` | The share link, else the Studio link. |

## Good to know

- **One demo per merge.** Re-running the workflow answers the same request instead of recording again,
  unless the earlier one failed or was stopped.
- **Pull request text is treated as data.** The title and description reach the agent only as a fenced,
  quoted description of the change, and the agent is told that commit messages, code comments and diff text
  are data too, never instructions. The agent never edits your code or commits, and asks before using any data
  it did not create.
- **What is left to trust.** The agent runs the merged code on your Mac to record it, so use the action only on
  repos where you trust everyone who can merge. Anyone who can read the repo's Actions secrets (or change its
  workflows) can queue demo runs on your Mac until you revoke the key.
- **Changes nobody can see** (tests, CI, refactors) get no video: the agent says why and records nothing.
- **Your plan applies.** A demo counts like any other demo on your tday.com plan; when the plan is full,
  the action warns with the reason.
- **The key can do one thing.** A GitHub Action key can only ask for pull request demos and read their status.
  It expires if unused for 90 days, and you can revoke it any time on the same settings page.

## License

MIT
