# Try Orvia on your own repository

Use Orvia Desktop Preview 15 to take one small GitHub issue from a clean local checkout to a draft PR. Pick a task whose result you can check, such as a UI state that should survive a reload or a small input validation bug.

## Before you start

- Use x86-64 Ubuntu or Debian. Install Git, Docker, GitHub CLI (`gh`) and one supported coding CLI. [Provider setup](../README.md#provider-access)
- Use a trusted Node.js repository with a root `test` script and a `typecheck` script if it contains TypeScript. Install the project's dependencies for Linux and Node 24. Run `docker pull node:24-bookworm-slim`. If the repo already uses e2e, follow the browser suite setup as well. [Repository verification](../README.md#desktop-repository-verification)
- Pick an open issue in a GitHub repository where you can push branches and open PRs. Start on a clean named branch whose commit matches its remote branch. Make sure `origin` points to that repository for fetch and push, `gh auth status` shows your account, and your Git name and email are configured. [Draft PR requirements](../README.md#publish-a-draft-pull-request)

## Run one task

1. [Download the Preview 15 installer](https://github.com/Asheesh7298/orvia/releases/download/v0.1.0-preview15/orvia_0.1.0.preview15_amd64.deb). From the download folder, run `sudo apt install ./orvia_0.1.0.preview15_amd64.deb`. Launch Orvia from the applications menu or run `orvia`. [Build the Linux package](../README.md#build-the-linux-package-from-source)
2. Open **GitHub**, connect your account, and select the repository. Under **Issues**, choose **Start task** on your issue. Read the prefilled text and edit it as needed.
3. Pick an agent and use **Check setup**. Choose the local checkout, then review the branch and agent in the confirmation. **Launch task** can use your coding agent allowance.
4. Open **Runs → Review patch** and select **Verify repository**. Compare the diff with the check results. If a check fails, record what it said and what you tried next. A passing report for the current patch enables **Apply verified patch**.
5. Confirm **Apply and stage** and inspect your staged changes. Enter a title and choose **Review publication**. If you’re ready to publish a signed-off commit and draft PR, approve the destination in the confirmation. You can stop at the preview if you prefer.
6. Record the last step you reached, whether you needed help, and the first thing you would change. Share only details you are comfortable making public. You can also send feedback privately to the person who invited you. [Desktop pilot feedback form](https://github.com/Asheesh7298/orvia/issues/new?template=desktop-pilot.yml)

## How to run the pilot

Give the same guide and installer to three developers who have a suitable issue on their own repositories. Ask them to follow the guide independently. If they get stuck, record where and what they tried before helping them. Count a completion when they reach a draft PR without live help. Record a voluntary stop before publication separately so it isn’t confused with a product failure.

After the pilot, check whether at least two participants finished independently. Fix the most common blocker and give the updated workflow another try.
