/**
 * In-memory Server-Sent Events (SSE) hub: userId -> Set<Express.Response>.
 * Supports multiple open browser tabs per user and periodic heartbeats to keep connections alive.
 */
const clients = new Map();
const HEARTBEAT_MS = 25000;

export const addSseClient = (userId, req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  if (!clients.has(userId)) clients.set(userId, new Set());
  clients.get(userId).add(res);

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, timestamp: new Date().toISOString() })}\n\n`);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      /* closed */
    }
  }, HEARTBEAT_MS);

  req.on('close', () => {
    clearInterval(heartbeat);
    const set = clients.get(userId);
    if (set) {
      set.delete(res);
      if (set.size === 0) clients.delete(userId);
    }
  });
};

export const pushToUser = (userId, eventName, payload) => {
  const set = clients.get(userId);
  if (!set || set.size === 0) return 0;

  const chunk = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  let delivered = 0;
  for (const res of set) {
    try {
      res.write(chunk);
      delivered += 1;
    } catch {
      set.delete(res);
    }
  }
  return delivered;
};

export const connectedUsersCount = () => clients.size;
