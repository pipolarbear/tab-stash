# Convenience recipes for Tab Stash.  These delegate to npm so there is a
# single source of truth (package.json) for CI and contributors without just.

set shell := ["bash", "-c"]

# List the available recipes.
default:
    @just --list

# Build both flavors (development).
dev:
    npm run build:dev

# Build both flavors (production).
dist:
    npm run build

# Build the Firefox flavor.
firefox:
    npm run build:firefox

# Build the Chrome flavor.
chrome:
    npm run build:chrome

# Type-check, run unit tests, and validate i18n/manifests.
check:
    npm run check

# Check formatting.
lint:
    npm run lint

# Fix formatting.
fmt:
    npm run lint:fix

# Real-Firefox smoke test (headless WebDriver BiDi).
smoke-firefox: firefox
    npm run test:smoke:firefox

# Real-Chromium smoke test (runs under xvfb-run for a stable display).
smoke-chrome: chrome
    xvfb-run -a npm run test:smoke:chrome

# Run both real-browser smoke tests.
smoke: smoke-firefox smoke-chrome

# Zip the Firefox flavor into releases/.
package-firefox:
    npm run package:firefox

# Zip the Chrome flavor into releases/.
package-chrome:
    npm run package:chrome

# Zip both flavors.
package: package-firefox package-chrome

# Remove build, release, coverage, and local test scratch directories.
clean:
    rm -rf dist dist-chrome releases coverage tmp
