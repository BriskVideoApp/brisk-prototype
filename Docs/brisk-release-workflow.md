# Brisk release workflow

Use [BriskVideoApp/brisk-prototype](https://github.com/BriskVideoApp/brisk-prototype) as the source of truth. Tom works in Live and reports the page link or screenshot, the steps to reproduce, and the actual and expected behaviour.

1. Read the deployment currently assigned to [Live](https://my.briskapp.io). Match its deployment ID and source to the released GitHub commit. Start the fix from that exact commit in an isolated checkout.
2. Commit the scoped fix. Deploy that commit to [protected Studio Preview](https://brisk-studio-preview-brisk1.vercel.app) on the existing Vercel `brisk-prototype` project. Use the Preview Supabase project, test data, and Preview settings and credential bindings. Keep Vercel Authentication on. Verify the affected screen and preserve the prior Preview deployment for rollback.
3. Give Tom the review URL, candidate SHA, deployment ID and checks. During review, Preview may be one fix ahead of Live.
4. Wait for Tom to explicitly say to push that candidate live. Build that exact GitHub revision in the existing Vercel `brisk-app` project with Production settings. Keep source-identical build inputs, verify the staged build and then release it. Get separate authorisation for any database update, access change or provider activation needed by the release.
5. Verify the affected live screen and record the released GitHub SHA, Vercel deployment ID and rollback deployment. Rebuild or refresh protected Studio Preview from the released SHA with its Preview settings. Keep review deployments and their evidence.

Production source must be committed and saved to GitHub before deployment. Confirm a GitHub push cannot publish to Live before pushing a non-production revision. Leave the live domain and existing Vercel projects in place. Keep credentials and customer data out of GitHub.

## Baseline recovered from Live

On 1 December 2026, `my.briskapp.io` resolved to [Vercel deployment dpl_HYWvLFcTX3uyw1reYodUnfcMxfr3](https://vercel.com/brisk1/brisk-app/HYWvLFcTX3uyw1reYodUnfcMxfr3). It was deployed from a CLI source archive. Vercel reported no Git SHA for that deployment. The archive's SHA-256 is `529ce8f22d985f0535eca4b915a903a4fd2c54998c36c84fdb2fa0f2c441c6bb`. Its 1,917 files matched the saved deployment source by path and SHA-256. This GitHub checkpoint preserves those files and the repository-only documentation and SQL source needed for development.

The earlier [fc23674 backup](https://github.com/BriskVideoApp/brisk-prototype/commit/fc23674f29c6ea9bfca8c74fd3c8411bdd525846) describes `dpl_FJihGqpcQ4PfMXTjFCHKcwFrxjaM`. Since that backup, Live added Brisk Admin, the Studio dashboard shortcut, and production billing and storage displays. The pending Brief change was outside the recovered source. The two previously released Admin and Studio shortcut SQL files and their tests are included for reproducibility. The one-time baseline sync does not run them against either hosted database.

The GitHub `codex/backend-foundation` ref provides the protected Studio Preview branch identity. The production project is separate. The existing `main` ref remains the production branch setting for the Git-linked `brisk-prototype` project. This baseline uses the existing explicit Preview deployment path for `codex/backend-foundation`, where automatic Git deployment is disabled in `vercel.json`.
