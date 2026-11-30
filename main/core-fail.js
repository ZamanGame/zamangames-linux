// Maps a core install failure (error code or message) to a plain cause for the UI.
// kinds: av (file removed after write), perm (access denied), disk, hash (sha mismatch / bad file),
// offline (no internet or DNS), http (server refused), cancelled, other.
function classifyCoreError(err) {
  const e = String(err || '');
  if (e === 'removed_after_install') return 'av';
  if (/EPERM|EACCES|EBUSY|EROFS/.test(e)) return 'perm';
  if (/ENOSPC/.test(e)) return 'disk';
  if (/sha_mismatch|no_dll_in_zip|bad_dll|^invalid_|too_big|corrupt|bad_zip|invalid_zip/i.test(e)) return 'hash';
  if (/ENOTCONN|EPIPE|ECONNABORTED|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|fetch failed|network|timeout/i.test(e)) return 'offline';
  if (/^http_/.test(e)) return 'http';
  if (e === 'cancelled') return 'cancelled';
  return 'other';
}
module.exports = { classifyCoreError };
