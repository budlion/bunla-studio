// Interpret a single HTTP byte range. Unknown units and multi-range requests
// may be ignored, but unsatisfiable byte ranges must produce a 416.
export function selectBytes(request, length, etag) {
  const bytes = request.headers.get("Range")
  const match = /^bytes=(\d*)-(\d*)$/i.exec(bytes || "")
  const cond = request.headers.get("If-Range")
  if (!match || (!match[1] && !match[2]) || (cond && cond !== etag) || request.method !== "GET")
    return { start: 0, end: length-1, status: 200 }
  const start = match[1] ? Number(match[1]) : Math.max(0, length - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(length-1, Number(match[2])) : length-1
  if (start > end || start >= length)
    return { status: 416 }
  return { start, end, status: 206 }
}

export function invalidRange(length) {
  return new Response(null, { status: 416, headers: { "Content-Range": "bytes */"+length, "Accept-Ranges": "bytes" } })
}
