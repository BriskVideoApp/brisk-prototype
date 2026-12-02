import { record } from "./ask-brisk-draft";

// Standard short-context USD rates per 1M tokens, in nano-USD per token.
// The reservation includes the published 10% regional-processing premium.
const prices = {
  "gpt-6-luna": { input: 100, write: 125, cached: 10, output: 500 },
  "gpt-6.2-sol": { input: 2000, write: 2500, cached: 100, output: 10000 },
  "gpt-6.2-astra": { input: 8000, write: 10000, cached: 400, output: 40000 },
} as const;
export type AskBriskModel = keyof typeof prices;
export const maxBriefInputTokens = 4096;
export const maxBriefOutputTokens = 1024;
// The supported models can accept a full article up to their published input window.
export const maxArticleDraftInputTokens = 922_000;
const shortContextInputTokens = 272_000;

export function supportedAskBriskModel(model: string): model is AskBriskModel {
  return Object.hasOwn(prices, model);
}

const withRegionalMargin = (cost: number) => Math.ceil(cost * 11 / 10);
function requestPrices(model: AskBriskModel, input: number) {
  const price = prices[model];
  return input <= shortContextInputTokens ? price : {
    input: price.input * 2,
    write: price.write * 2,
    cached: price.cached * 2,
    output: price.output * 1.5,
  };
}

export function maxBriefDraftCost(model: AskBriskModel, countedInput: number, maxOutput = maxBriefOutputTokens) {
  const price = requestPrices(model, countedInput);
  return withRegionalMargin(countedInput * price.write + maxOutput * price.output);
}

function tokens(value: unknown, maximum: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= maximum ? value : null;
}

export function readInputCount(value: unknown, maximum = maxBriefInputTokens) {
  const data = record(value);
  return data?.object === "response.input_tokens" ? tokens(data.input_tokens, maximum) : null;
}

export function estimateBriefDraftCost(model: AskBriskModel, maximumInput: number, result: Record<string, unknown>, maxOutput = maxBriefOutputTokens) {
  if (typeof result.model !== "string" || (result.model !== model && !result.model.startsWith(model + "-"))
    || result.service_tier !== "default") return null;
  const usage = record(result.usage);
  const input = tokens(usage?.input_tokens, maximumInput);
  const output = tokens(usage?.output_tokens, maxOutput);
  if (input === null || output === null || usage?.total_tokens !== input + output) return null;
  const breakdown = record(usage.input_tokens_details);
  const cached = tokens(breakdown?.cached_tokens, input);
  const writes = cached === null ? null : tokens(breakdown?.cache_write_tokens, input - cached);
  const price = requestPrices(model, input);
  const estimatedInput = writes === null || cached === null ? input * price.write
    : (input - cached - writes) * price.input + cached * price.cached + writes * price.write;
  return withRegionalMargin(estimatedInput + output * price.output);
}
