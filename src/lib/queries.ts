// Order page size is kept small on purpose: Shopify rejects any single query
// whose calculated cost is above 1000 points (orders x lineItems multiply).
export const PAGE_ORDERS = 10;
export const PAGE_LINES = 25;

const LINE_FIELDS = `
  id
  title
  variantTitle
  quantity
  currentQuantity
  variant { id selectedOptions { name value } }
  customAttributes { key value }
`;

const ORDER_FIELDS = (lines: number) => `
  id
  name
  createdAt
  cancelledAt
  sourceName
  customer { displayName }
  displayFinancialStatus
  displayFulfillmentStatus
  returnStatus
  currencyCode
  subtotalPriceSet { shopMoney { amount } }
  totalPriceSet { shopMoney { amount } }
  totalDiscountsSet { shopMoney { amount } }
  totalRefundedSet { shopMoney { amount } }
  discountCodes
  discountApplications(first: 10) {
    nodes {
      __typename
      value {
        __typename
        ... on MoneyV2 { amount }
        ... on PricingPercentageValue { percentage }
      }
      ... on DiscountCodeApplication { code }
      ... on ManualDiscountApplication { title description }
      ... on AutomaticDiscountApplication { title }
      ... on ScriptDiscountApplication { title }
    }
  }
  fulfillments(first: 5) { status displayStatus deliveredAt }
  lineItems(first: ${lines}) {
    pageInfo { hasNextPage }
    nodes { ${LINE_FIELDS} }
  }
`;

export const ORDERS_PAGE = `
  query OrdersPage($cursor: String, $query: String) {
    orders(first: ${PAGE_ORDERS}, after: $cursor, query: $query, sortKey: CREATED_AT, reverse: true) {
      pageInfo { hasNextPage endCursor }
      nodes { ${ORDER_FIELDS(PAGE_LINES)} }
    }
  }
`;

export const ORDER_BY_ID = `
  query OrderById($id: ID!) {
    order(id: $id) { ${ORDER_FIELDS(100)} }
  }
`;

export const WEBHOOK_CREATE = `
  mutation Sub($topic: WebhookSubscriptionTopic!, $url: URL!) {
    webhookSubscriptionCreate(
      topic: $topic
      webhookSubscription: { callbackUrl: $url, format: JSON }
    ) {
      webhookSubscription { id topic }
      userErrors { field message }
    }
  }
`;
