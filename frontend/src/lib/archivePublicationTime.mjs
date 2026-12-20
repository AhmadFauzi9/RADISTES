const formatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

// API timestamps include UTC Z (or an explicit offset). Never interpret a
// timezone-less value using the operator's device timezone.
export function formatArchivePublicationTime(value) {
  if (typeof value !== 'string' || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return 'Waktu tidak tersedia';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Waktu tidak tersedia';
  const parts = Object.fromEntries(formatter.formatToParts(date).map(part => [part.type,part.value]));
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}.${parts.minute} WIB`;
}
