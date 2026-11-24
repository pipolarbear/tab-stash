import type {NanoService} from "../util/nanoservice/index.js";
import type {
  ModelCommand,
  ModelResponse,
  ModelResult,
  Progress,
} from "../model/commands.js";

export type ModelCommandHandler = (
  cmd: ModelCommand,
  progress: (p: Progress) => void,
) => Promise<ModelResult>;

/** Wrap a command handler as the background "model" NanoService.
 *
 * The handler is supplied by the caller (see service-model.ts) so this module
 * stays independent of the model implementation and easy to test. */
export function makeModelService(
  handler: ModelCommandHandler,
): NanoService<ModelCommand, ModelResponse> {
  return {
    async onRequest(port, cmd) {
      return await handler(cmd, progress => port.notify({progress}));
    },
  };
}
