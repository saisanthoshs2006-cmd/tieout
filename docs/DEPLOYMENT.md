# Deployment

`npm run build` writes the static site to `dist/web`. It uses relative paths, so it works from a sub-folder.

## GitHub Pages

1. Push to the `main` branch of a public repository.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. The `CI and deploy` workflow tests the project and publishes it at `https://<user>.github.io/<repo>/`.

If the first run happened before step 2, re-run it from the **Actions** tab.

## Any static host

Build command `npm run build`, output folder `dist/web`. No environment variables or secrets.
