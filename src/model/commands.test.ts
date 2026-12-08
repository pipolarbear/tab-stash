import {expect} from "chai";

import {makeModelService} from "../background/model-service.js";
import type {NanoPort} from "../util/nanoservice/index.js";
import {itemRef, type ModelCommand, type ModelResponse} from "./commands.js";
import {ModelCommandClient} from "./remote.js";

function fakePort(
  result: ModelResponse | (() => ModelResponse),
): NanoPort<ModelCommand, ModelResponse> {
  return {
    name: "model",
    request: async () => (typeof result === "function" ? result() : result),
    notify: () => {},
    disconnect: () => {},
  } as any;
}

describe("model/commands", () => {
  describe("itemRef", () => {
    it("serializes tabs", () => {
      expect(itemRef({type: "tab", id: 3} as any)).to.deep.equal({
        kind: "tab",
        id: 3,
      });
    });

    it("serializes bookmarks", () => {
      expect(itemRef({type: "bookmark", id: "b1"} as any)).to.deep.equal({
        kind: "bookmark",
        id: "b1",
      });
    });

    it("serializes folders", () => {
      expect(
        itemRef({type: "folder", id: "f1", children: []} as any),
      ).to.deep.equal({kind: "folder", id: "f1"});
    });

    it("serializes tab groups", () => {
      expect(
        itemRef({type: "tab-group", group: {id: 7}, children: []} as any),
      ).to.deep.equal({kind: "tab-group", id: 7});
    });

    it("serializes external URLs", () => {
      expect(
        itemRef({url: "https://example.com", title: "Example"} as any),
      ).to.deep.equal({
        kind: "url",
        url: "https://example.com",
        title: "Example",
      });
    });

    it("serializes new folders recursively", () => {
      expect(
        itemRef({
          title: "F",
          children: [{url: "https://x", title: "X"}],
        } as any),
      ).to.deep.equal({
        kind: "new-folder",
        title: "F",
        children: [{kind: "url", url: "https://x", title: "X"}],
      });
    });
  });

  describe("makeModelService", () => {
    it("forwards commands and returns results", async () => {
      let received: ModelCommand | undefined;
      const svc = makeModelService(async cmd => {
        received = cmd;
        return {restored: [], moved: [], closed: []};
      });
      const notifies: any[] = [];
      const port = {notify: (m: any) => notifies.push(m)} as any;

      const res = await svc.onRequest!(port, {op: "gc"});
      expect(received).to.deep.equal({op: "gc"});
      expect(res).to.deep.equal({restored: [], moved: [], closed: []});
      expect(notifies).to.deep.equal([]);
    });

    it("forwards progress notifications", async () => {
      const svc = makeModelService(async (_cmd, progress) => {
        progress({value: 1, max: 2, label: "working"});
        return {restored: [], moved: [], closed: []};
      });
      const notifies: any[] = [];
      const port = {notify: (m: any) => notifies.push(m)} as any;

      await svc.onRequest!(port, {op: "gc"});
      expect(notifies).to.deep.equal([
        {progress: {value: 1, max: 2, label: "working"}},
      ]);
    });
  });

  describe("ModelCommandClient", () => {
    it("sends commands through the port", async () => {
      const commands: ModelCommand[] = [];
      const port = fakePort({restored: [], moved: [], closed: []});
      (port as any).request = async (cmd: ModelCommand) => {
        commands.push(cmd);
        return {restored: [], moved: [], closed: []};
      };

      const client = new ModelCommandClient(port);
      const res = await client.command({op: "gc"});
      expect(commands).to.deep.equal([{op: "gc"}]);
      expect(res).to.deep.equal({restored: [], moved: [], closed: []});
    });

    it("forwards progress notifications", () => {
      const port = fakePort({restored: [], moved: [], closed: []});
      const client = new ModelCommandClient(port);
      const progress: any[] = [];
      client.onProgress = p => progress.push(p);

      (port as any).onNotify({progress: {value: 1, max: 2}});
      expect(progress).to.deep.equal([{value: 1, max: 2}]);
    });
  });
});
