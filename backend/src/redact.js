// redactParams uses zero-based array indexes.
function redact(sql, params, { redactParams = [] } = {}) {
  const secret = /\$2[aby]\$|(?:^|[^\w-])[\w-]{2,}\.[\w-]+\.[\w-]+/;
  return params.map((value, index) =>
    /password_hash/i.test(sql) || redactParams.includes(index) || secret.test(JSON.stringify(value))
      ? '[REDACTED]' : value);
}
module.exports = { redact };
