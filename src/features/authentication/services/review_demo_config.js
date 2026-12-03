// Public, local-only review identity. No backend account or real credentials.
export const REVIEW_DEMO_ID = 'demo-review-founder'
export const REVIEW_DEMO_CREDENTIALS = Object.freeze({ email: 'review@labx.demo', password: 'Demo1234!' })
export const REVIEW_DEMO_POINTS = Object.freeze([
  { id: 'REVIEW-CREDIT-1', date: '2026-10-05T10:00:00Z', type: 'Demo credit', activity: 'Sample mission rewards', metric: 'demoCredit', amount: 900, status: 'Approved' },
  { id: 'REVIEW-CREDIT-2', date: '2026-10-08T10:00:00Z', type: 'Demo credit', activity: 'Sample milestone rewards', metric: 'demoCredit', amount: 650, status: 'Approved' },
  { id: 'REVIEW-CREDIT-3', date: '2026-10-10T10:00:00Z', type: 'Demo credit', activity: 'Sample community rewards', metric: 'demoCredit', amount: 250, status: 'Approved' },
])
