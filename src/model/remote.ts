import {
  NanoDisconnectedError,
  connect,
  type NanoPort,
} from "../util/nanoservice/index.js";
import type {
  ModelCommand,
  ModelResponse,
  ModelResult,
  Progress,
} from "./commands.js";

/** Client side of the background "model" command service.  UI contexts use
 * this to request mutations instead of touching `browser.*` themselves. */
export class ModelCommandClient {
  /** Optional progress sink for long-running commands. */
  onProgress?: (p: Progress) => void;

  private port: NanoPort<ModelCommand, ModelResponse>;

  constructor(port?: NanoPort<ModelCommand, ModelResponse>) {
    if (port) {
      this.port = port;
      this._wire(port);
    } else {
      this.port = this._connect();
    }
  }

  async command(cmd: ModelCommand): Promise<ModelResult> {
    try {
      return await this._request(cmd);
    } catch (e) {
      if (e instanceof NanoDisconnectedError) {
        // The background worker may have been suspended; reconnect and retry
        // once (commands are idempotent from the UI's point of view).
        this.port = this._connect();
        return await this._request(cmd);
      }
      throw e;
    }
  }

  private _connect(): NanoPort<ModelCommand, ModelResponse> {
    const port = connect<ModelCommand, ModelResponse>("model");
    this._wire(port);
    return port;
  }

  private _wire(port: NanoPort<ModelCommand, ModelResponse>) {
    port.onNotify = msg => {
      if ("progress" in msg) this.onProgress?.(msg.progress);
    };
  }

  private async _request(cmd: ModelCommand): Promise<ModelResult> {
    const res = await this.port.request(cmd);
    if ("progress" in res) {
      throw new Error("Unexpected progress response to a model command");
    }
    return res;
  }
}
