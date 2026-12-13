export function reportTemplateStatus(client, server) {
  if (!/^[0-9a-f]{64}$/.test(client || '') || !/^[0-9a-f]{64}$/.test(server?.template_sidik || '') || !server?.template_versi) return 'unavailable';
  return client === server.template_sidik && server.template_versi === 'raport-sts-v3' ? 'synchronized' : 'mismatch';
}
