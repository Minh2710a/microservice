const request = async (path, body) => {
  const key = process.env.PAYMENT_INTERNAL_API_KEY;
  if (!key) throw new Error('PAYMENT_INTERNAL_API_KEY is not configured.');
  const base = (process.env.ORDER_SERVICE_URL || 'http://localhost:4005').replace(/\/$/, '');
  const response = await fetch(`${base}/internal/payments${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Payment-Internal-Key': key },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json();
  if (response.status >= 500 || response.status === 401) throw new Error('Order service unavailable.');
  return { statusCode: response.status, body: data };
};

export const handlePaymentResult = (result) => request('/results', result);

export const findOrder = async (method, sessionId) => {
  const result = await request(`/sessions/${encodeURIComponent(method)}/${encodeURIComponent(sessionId)}`);
  if (result.statusCode === 404) return null;
  if (result.statusCode !== 200 || !result.body.order) throw new Error('Order lookup failed.');
  return result.body.order;
};
