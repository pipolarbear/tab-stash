// Test-only switch that makes the mock browser behave like Firefox or Chrome.
// Firefox is the default so existing tests are unaffected.

export type MockBrowser = "firefox" | "chrome";

let current: MockBrowser = "firefox";

export function setMockBrowser(browser: MockBrowser): void {
  current = browser;
}

export function mockBrowser(): MockBrowser {
  return current;
}

export function isChrome(): boolean {
  return current === "chrome";
}
