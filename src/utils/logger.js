function formatEntry(level, message, meta = {}) {
  const safeMeta = { ...meta };
  delete safeMeta.password;
  delete safeMeta.accountNumber;
  delete safeMeta.token;
  delete safeMeta.jwt;
  return JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    message,
    ...safeMeta,
  });
}

export const logger = {
  info(message, meta) {
    if (process.env.NODE_ENV !== 'test') {
      console.info(formatEntry('INFO', message, meta));
    }
  },
  warn(message, meta) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn(formatEntry('WARN', message, meta));
    }
  },
  error(message, meta) {
    console.error(formatEntry('ERROR', message, meta));
  },
};
