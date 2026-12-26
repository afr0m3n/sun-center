# Deploy Sun Center as a static site

Sun Center runs in the browser. Serve the contents of `dist/` at the root of an HTTPS site. The current build uses root-relative paths, including `/favicon.svg`. If you deploy under a subpath, review the Vite base path and absolute URLs first.

## Build a release

Use a clean checkout of the commit you intend to publish. Node.js 24 and npm are a tested combination. Run these commands from the repository root as an unprivileged user in a disposable workspace.

```sh
git rev-parse HEAD &&
npm ci --ignore-scripts &&
npm test &&
npm run lint &&
npm run build
```

Record the commit with the build artifact. The build runs TypeScript checks before Vite generates the site. Keep the complete output together, including the JavaScript worker used by the annual direct sun map.

For a local check, run the following command and open the URL it prints.

```sh
npm run preview -- --host 127.0.0.1
```

Use a static host for production. Give the build process access only to its workspace and dependency cache. A separate publishing step should receive just the verified site files.

## Publish without breaking open tabs

1. Save a copy of the current release and record its commit. Keep backups outside the public directory.
2. Stage the new files, preserving the directory layout. Check that the host serves JavaScript and CSS with the correct content types. Missing asset requests should return a missing-file response instead of the HTML page.
3. If the host supports atomic releases, switch to the staged release after verification. For an in-place update, upload new assets first, check that they are reachable, then replace `index.html` atomically. Stop if an existing asset would change under the same name.
4. Configure `index.html` to revalidate on each visit. Use long-lived immutable caching only for content-hashed filenames. Retain older hashed assets while browsers may still request them. An open tab can request the worker for the first time long after loading the page.

## Verify the live site

- Open the site over HTTPS in a fresh browser session. Check the page, icon, stylesheet and main script against the release files.
- Select a station, open **Year**, then expand **Annual direct sun map**. Confirm that the worker loads and the calculation finishes. Loading the initial page alone does not exercise this path.
- If the map fails, check the worker request in the browser network panel. A missing file, an HTML fallback or a blocked worker can leave the rest of the dashboard working.

## Roll back

Switch to the previous verified release or restore its entry page and any required assets from the saved copy. Preserve the hashed assets used by both versions until open tabs have refreshed. Repeat the HTTPS and annual map checks, then record the restored commit.
