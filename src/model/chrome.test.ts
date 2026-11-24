import {expect} from "chai";
import browser from "webextension-polyfill";

import {setupModelTestEnv} from "./index.testlib.js";

describe("model (Chrome mode)", () => {
  it("omits Firefox-only browser APIs", async () => {
    await setupModelTestEnv({browser: "chrome"});

    expect((browser.tabs as any).hide).to.be.undefined;
    expect((browser.tabs as any).show).to.be.undefined;
    expect((browser as any).sessions).to.be.undefined;
    expect((browser as any).contextualIdentities).to.be.undefined;
    expect((browser.runtime as any).getBrowserInfo).to.be.undefined;
  });

  it("treats hidden-by-us as false without sessions", async () => {
    const env = await setupModelTestEnv({browser: "chrome"});
    const tab = env.model.tabs.allTabs()[0];

    expect(await env.model.tabs.wasTabHiddenByUs(tab)).to.equal(false);
  });

  it("disables containers without contextualIdentities", async () => {
    const env = await setupModelTestEnv({browser: "chrome"});

    expect(env.model.containers.enabled).to.equal(false);
    expect(env.model.containers.container("firefox-container-1")).to.be
      .undefined;
  });

  it("falls back to built-in new-tab detection", async () => {
    const env = await setupModelTestEnv({browser: "chrome"});

    expect(env.model.browser_settings.isNewTabURL("chrome://newtab/")).to.equal(
      true,
    );
  });

  it("rejects cookieStoreId and discarded tab creation", async () => {
    await setupModelTestEnv({browser: "chrome"});

    let cookie_err: any;
    try {
      await (browser.tabs as any).create({
        cookieStoreId: "firefox-container-1",
      });
    } catch (e) {
      cookie_err = e;
    }
    expect(cookie_err).to.be.instanceOf(Error);
    expect(cookie_err.message).to.match(/cookieStoreId/);

    let discarded_err: any;
    try {
      await (browser.tabs as any).create({discarded: true});
    } catch (e) {
      discarded_err = e;
    }
    expect(discarded_err).to.be.instanceOf(Error);
    expect(discarded_err.message).to.match(/discarded/);
  });
});
