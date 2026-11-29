// Spends the calculation limits of one address in route tests: the largest regular regime
// operation charges its 20 items against the 60 a minute, and one-item operations spend the
// budget of 10 calculations per 10 minutes.

import { MAX_ITEMS } from "@/features/calculations/calculation.request.ts";
import { BUDGET_REQUEST_LIMIT } from "@/shared/http/request.budget.ts";
import { requestApi } from "./api.request.ts";

interface CalculationPosts {
  clientAddress: string;
  postCount: number;
}

const CALCULATIONS_PATH = "/api/calculations";
const POST = "POST";

const LARGEST_OPERATION = {
  taxEventDate: "2026-03-10T10:00:00-03:00",
  uf: "RS",
  municipalityCode: 4314902,
  documentType: 55,
  items: Array.from({ length: MAX_ITEMS }, (_entry, position) => ({
    itemNumber: position + 1,
    ncmCode: "10063021",
    cstCode: "200",
    cClassTrib: "200003",
    baseAmount: "100.00",
  })),
};

const SINGLE_ITEM_OPERATION = { ...LARGEST_OPERATION, items: LARGEST_OPERATION.items.slice(0, 1) };

async function postLargestCalculations(input: CalculationPosts) {
  const { clientAddress, postCount } = input;
  const statuses = await postCalculations({ clientAddress, postCount, body: LARGEST_OPERATION });
  return statuses;
}

async function postBudgetCalculations(clientAddress: string) {
  const statuses = await postCalculations({
    clientAddress,
    postCount: BUDGET_REQUEST_LIMIT,
    body: SINGLE_ITEM_OPERATION,
  });
  return statuses;
}

async function postCalculations(input: CalculationPosts & { body: unknown }) {
  const { clientAddress, postCount, body } = input;
  const statuses: number[] = [];

  for (let postNumber = 0; postNumber < postCount; postNumber += 1) {
    const reply = await requestApi(CALCULATIONS_PATH, {
      method: POST,
      body,
      clientAddress,
    });
    statuses.push(reply.status);
  }

  return statuses;
}

export { LARGEST_OPERATION, postBudgetCalculations, postLargestCalculations };
