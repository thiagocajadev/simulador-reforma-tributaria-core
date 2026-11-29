import { describe, expect, it } from "vitest";
import { describeRetryWait } from "./retry.wait.message.ts";

describe("describeRetryWait", () => {
  it("rounds the wait up to whole minutes", () => {
    const retryAfterSeconds = 361;

    const expected =
      "Você atingiu o limite de simulações desta demonstração. Tente de novo em 7 minutos.";
    const actual = describeRetryWait(retryAfterSeconds);

    expect(actual).toBe(expected);
  });

  it("says one minute for the per-minute limit and for a wait under a minute", () => {
    const waits = [60, 5];

    const expected = Array.from(
      { length: waits.length },
      () => "Você atingiu o limite de simulações desta demonstração. Tente de novo em 1 minuto.",
    );
    const actual = waits.map((wait) => describeRetryWait(wait));

    expect(actual).toStrictEqual(expected);
  });

  it("says a few minutes when the API sent no Retry-After", () => {
    const expected =
      "Você atingiu o limite de simulações desta demonstração. Tente de novo em alguns minutos.";
    const actual = describeRetryWait();

    expect(actual).toBe(expected);
  });
});
